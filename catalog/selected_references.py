"""Add selected local references without touching legacy alias lookups or menus."""
import json
from pathlib import Path

from sqlalchemy import select
from admin_catalog import IngredientDetails, IngredientEdit, edit_ingredient, write_ingredient
from approved_catalog import PLAN
from catalog_repository import catalog_key, catalog_payloads
from database.models import CatalogIngredient, CatalogIngredientName, IngredientNutrition

SOURCES = json.loads(Path(__file__).with_name("selected-references.json").read_text(encoding="utf8"))
KNORR, = (name for name, item in SOURCES.items() if "aliases" in item)


def per_100g(item):
    grams = item.get("grams")
    if not grams:
        return None
    scaled = {key: value * 100 / grams if value is not None else None
              for key, value in item["macros"].items()}
    published = item.get("published_per_100g", scaled)
    if any(abs(value - scaled[key]) > 0.005 for key, value in published.items() if value is not None):
        raise ValueError("Per-100g values conflict with the declared portion")
    return published


def resolve_reference(db, item):
    if not item.get("ref"):
        return None
    existing = db.scalars(select(IngredientNutrition).where(
        IngredientNutrition.source == item["source"],
        IngredientNutrition.source_ref == item["ref"],
    )).one_or_none()
    if item["source"] == "INMU":
        # Keep the old volume record unchanged. No density-based conversion,
        # no mL unit offered until the conflicting source headings are resolved.
        if not existing or existing.unit_basis != "100ml" or "สูตร 1" not in existing.ingredient_name:
            raise ValueError("Review the local N134 record")
        return existing.id
    details = dict(ingredient_name=item["description"], source=item["source"], source_ref=item["ref"],
                   unit_basis="100g", derivation={"selected_reference": item}, **per_100g(item))
    if existing:
        if any(getattr(existing, k) != value for k, value in details.items()):
            raise ValueError(f"Changed reference {item['ref']}")
        return existing.id
    row = IngredientNutrition(**details)
    db.add(row)
    db.flush()
    return row.id


def apply_selected(db):
    conn = db.get_bind()
    if not getattr(conn, "in_transaction", lambda: False)() or db.join_transaction_mode != "rollback_only":
        raise RuntimeError("Requires an outer transaction with rollback_only")
    entries = list(db.scalars(select(CatalogIngredient).where(CatalogIngredient.name.in_(SOURCES))))
    existing = {row["name"]: row for row in catalog_payloads(db, entries, admin=True)}
    if len(existing) != len(entries) or set(SOURCES) - set(existing) - {KNORR}:
        raise ValueError("Missing or duplicate ingredient")
    if KNORR not in existing:
        keys = [catalog_key(label) for label in [KNORR, *SOURCES[KNORR]["aliases"]]]
        if db.scalar(select(CatalogIngredientName.id).where(CatalogIngredientName.normalized_name.in_(keys))):
            raise ValueError("A Knorr name is already in use")
    changes = []
    for name, item in SOURCES.items():
        entry = existing.get(name)
        source = " · ".join(filter(None, [item["source"], item.get("ref"), item["note"], item.get("url")]))
        if "macros" in item and not item.get("grams"):
            m = item["macros"]
            protein = "ไม่ระบุ" if m["protein_g"] is None else f"{m['protein_g']} g"
            source += f" · {m['calories']} kcal โปรตีน {protein} ไขมัน {m['fat_g']} g คาร์บ {m['carbs_g']} g"
        nutrition_id = resolve_reference(db, item)
        if entry is None:
            write_ingredient(db, CatalogIngredient(), IngredientDetails(
                name=name, aliases=item["aliases"], units=["g"], category="Other",
                source_ref=source, nutrition_id=nutrition_id))
        elif entry["source_ref"] == source and entry["nutrition_id"] == nutrition_id:
            continue
        else:
            if (entry["version"] != 1 or entry["status"] != "active" or entry["nutrition_id"] is not None
                    or entry["source_ref"] != "รอฉลากสินค้า" or entry["units"] != ["g"]
                    or name not in PLAN["items"] or entry["image"] is not None):
                raise ValueError(f"Review catalog edits to {name}")
            edit_ingredient(entry["id"], IngredientEdit(
                name=name, aliases=entry["aliases"], units=entry["units"], category=entry["category"],
                expected_version=entry["version"], source_ref=source, nutrition_id=nutrition_id), db)
        changes.append(name)
    return changes
