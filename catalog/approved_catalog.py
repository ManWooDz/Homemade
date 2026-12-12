"""Apply the reviewed catalog to an existing transaction. No recipe/user writes.

Run through a maintenance session with an outer transaction and a verified
backup. The caller supplies reference records from its local evidence archive.
"""
import json
from pathlib import Path

from sqlalchemy import select
from admin_catalog import IngredientDetails, write_ingredient
from catalog_repository import catalog_key, catalog_payloads
from database.models import CatalogIngredient, IngredientNutrition

PLAN = json.loads(Path(__file__).with_name("approved-2026-12-12.json").read_text(encoding="utf8"))


def populate(db, supplement):
    connection = db.get_bind()
    if getattr(connection, "in_transaction", lambda: False)() is not True or db.join_transaction_mode != "rollback_only":
        raise RuntimeError("An explicit external transaction with rollback_only is required")
    items = PLAN["items"]
    required = {(v["source"], v["ref"]) for v in items.values() if v["ref"]}
    owners = {}
    for name, details in items.items():
        for label in [name, *details["aliases"]]:
            if owners.setdefault(catalog_key(label), name) != name:
                raise ValueError(f"Conflicting alias {label}")
    existing = list(db.scalars(select(CatalogIngredient)))
    by_name = {entry.name: entry for entry in existing}
    if existing and (len(existing) != len(items) or by_name.keys() != items.keys()):
        raise ValueError("Unexpected catalog state. Review before importing.")
    refs = {}
    for row in db.scalars(select(IngredientNutrition)):
        pair = (row.source, row.source_ref)
        if pair in required:
            if pair in refs or row.unit_basis != "100g" or "proxy" in (row.derivation or {}):
                raise ValueError(f"Conflicting or unsuitable reference {pair}")
            refs[pair] = row
    for data in supplement:
        pair = (data["source"], data["source_ref"])
        if pair not in required or data["unit_basis"] != "100g" or "proxy" in data["derivation"]:
            raise ValueError(f"Unexpected new reference {pair}")
        if pair in refs:
            if any(getattr(refs[pair], field) != value for field, value in data.items()):
                raise ValueError(f"Reference changed {pair}")
        elif not existing:
            refs[pair] = IngredientNutrition(**data)
            db.add(refs[pair])
    if required != refs.keys():
        raise ValueError(f"Missing sources {required - refs.keys()}")
    db.flush()
    if existing:
        actual = {row["name"]: row for row in catalog_payloads(db, existing, admin=True)}
    result = {}
    for name, details in items.items():
        row = refs.get((details.get("source"), details["ref"]))
        source = (f"{row.source} {row.source_ref} / 100 g" if row else
                  {"generic": "รอระบุชนิด", "weight basis": "รอยืนยันสภาพตอนชั่ง", "label": "รอฉลากสินค้า"}[details["pending"]])
        payload = IngredientDetails(name=name, aliases=details["aliases"], units=["g"],
                                    category=details["category"], source_ref=source, nutrition_id=row.id if row else None)
        if existing:
            entry = actual[name]
            if entry["status"] != "active" or any(
                sorted(entry[key]) != sorted(value) if key == "aliases" else entry[key] != value
                for key, value in payload.model_dump().items()
            ):
                raise ValueError(f"Existing item changed: {name}")
        else:
            entry = write_ingredient(db, CatalogIngredient(), payload)
        result[name] = entry["id"]
    return result
