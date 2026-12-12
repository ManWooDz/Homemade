"""Stage 3. Link the nine reviewed seed menus in one caller-owned transaction."""
from types import SimpleNamespace

from sqlalchemy import select

from admin_catalog import IngredientEdit, Review, edit_ingredient, review_ingredients
from approved_catalog import PLAN
from catalog_repository import catalog_payloads, menu_links
from database.models import BaseRecipe, CatalogIngredient, IngredientNutrition
from selected_references import KNORR, SOURCES, per_100g

BROTH = "น้ำซุปกระดูกหมูทงคตสึ"
DRESSING = "น้ำสลัดบัลซามิก"
SOY = "ซีอิ๊วขาว"
DENSITY = 1.190  # g/mL, INMU N134 only
DRY = "เส้นจันท์แห้ง"
SHOYU = "โชยุ (ถั่วเหลืองและข้าวสาลี)"
MENUS = {title: dict(rows) for title, rows in PLAN["menus"].items()}
MENUS["Padthai with shrimps"].update({"tamarind paste": KNORR, "rice noodles": DRY})
MENUS["Chashu Ramen"]["soy sauce"] = SHOYU
NOTES = {
    SOY: "เทียบจาก 10 กรัม ที่ความหนาแน่น 1.190 กรัม/มล.",
    BROTH: "ประมาณจากน้ำซุป 3 ควอร์ต แบ่ง 7 ที่",
    DRESSING: "ประมาณ 14.5 กรัมต่อช้อนโต๊ะ รวมโปรตีนที่ประเมินจากส่วนผสม",
    DRY: "ประเมินโดยถือว่าชั่งเส้นแห้งก่อนแช่",
    KNORR: "มีแป้งสาลี อาจมีเซเลอรีและซัลไฟต์",
}
VEGETABLES = {"กะหล่ำปลีม่วง": ("D262", "2346408"), "ต้นหอม": ("D30", "170005")}


def estimates():
    # FDC SR Legacy. Proxies for mass and missing protein only.
    # description: (FDC id, recipe measures, g/measure, protein g/100g)
    weights = {
        "olive oil, cup": (171413, .75, 216, 0),
        "balsamic vinegar, cup": (172241, .25, 255, .49),
        "honey, tbsp": (169640, 2, 21, .3),
        "prepared mustard for Dijon, tsp": (172234, 3, 5, 3.74),
        "table salt for fine sea salt, tsp": (173468, .5, 6, 0),
        "black pepper, tsp": (170931, .5, 2.3, 10.4),
        "garlic, clove": (169230, 1, 3, 6.36),
    }
    grams = sum(n * g for _, n, g, _ in weights.values())
    protein = sum(n * g * p / 100 for _, n, g, p in weights.values())
    return {
        BROTH: dict(ref="Serious Eats tonkotsu / 7", grams=3 * 4 * 240 / 7,
                    assumptions={"US_quarts": 3, "portions": 7, "range": [6, 8],
                                 "stock_g_per_cup": 240, "stock_FDC": [172883, 172884]},
                    macros=SOURCES[BROTH]["macros"],
                    note="ประมาณจาก 3 ควอร์ต 12 ถ้วย ถ้วยละ 240 กรัม แบ่ง 7 จาก 6–8 ที่ ได้ 411.4 กรัมต่อที่"),
        DRESSING: dict(ref="Barefeet balsamic / 20", grams=grams / 20,
                       assumptions={"tbsp": 20, "FDC_measures_g_protein_per_100g":
                                    {k: list(v) for k, v in weights.items()}},
                       macros={**SOURCES[DRESSING]["macros"], "protein_g": protein / 20},
                       note="ประมาณจากส่วนผสม 289.9 กรัม ได้ 20 ช้อนโต๊ะ โปรตีนประเมินจากส่วนผสม USDA"),
    }


def reference_changes(db, entries, linked):
    for name, estimate in estimates().items():
        source = SOURCES[name]
        details = dict(source="Recipe estimate", source_ref=estimate["ref"], unit_basis="100g",
                       ingredient_name=f"{name} (ประมาณจาก {source['source']})",
                       derivation={"energy_kcal": "estimated_serving_mass", "recipe": source["url"],
                                   "published_macros": source["macros"], "estimate": estimate},
                       **per_100g(estimate))
        row = db.scalars(select(IngredientNutrition).where(
            IngredientNutrition.source == details["source"],
            IngredientNutrition.source_ref == details["source_ref"])).one_or_none()
        if row is None and not linked:
            row = IngredientNutrition(**details)
            db.add(row)
            db.flush()
        if not row or any(getattr(row, key) != value for key, value in details.items()):
            raise ValueError(f"Check estimate for {name}")
        yield name, None, row.id, ["g"], f"{source['source']} · {estimate['note']} · {source['url']}"

    for name, (original, ref) in VEGETABLES.items():
        row = db.scalars(select(IngredientNutrition).where(
            IngredientNutrition.source == "USDA", IngredientNutrition.source_ref == ref,
            IngredientNutrition.unit_basis == "100g")).one()
        if None in (row.calories, row.protein_g, row.carbs_g, row.fat_g):
            raise ValueError(f"Incomplete reference for {name}")
        yield name, original, row.id, ["g"], f"USDA {ref} / 100 g · INMU {original} มีข้อมูลไม่ครบ"

    soy = entries[SOY]["nutrition"]
    if (soy["source"], soy["source_ref"], soy["basis"]) != ("INMU", "N134", "100ml"):
        raise ValueError("Check N134 volume basis")
    yield SOY, "N134", soy["id"], ["ml"], "INMU N134 · สูตร 1 ต่อ 100 มล. ตามชื่ออาหาร ความหนาแน่น 1.190 กรัม/มล. คาร์บที่ใช้ได้ 3.86 กรัม ไม่ระบุคาร์บทั้งหมด"


def link_menus(db):
    conn = db.get_bind()
    if not getattr(conn, "in_transaction", lambda: False)() or db.join_transaction_mode != "rollback_only":
        raise RuntimeError("Requires an outer transaction with rollback_only")
    recipes = list(db.scalars(select(BaseRecipe).where(BaseRecipe.status == "published").order_by(BaseRecipe.id)))
    revisions = {recipe.revision for recipe in recipes}
    if (len(recipes) != 9 or {r.name for r in recipes} != set(MENUS)
            or revisions not in ({1}, {2}) or any(r.servings != 1 for r in recipes)):
        raise ValueError("Unexpected menu set or revision")
    linked = revisions == {2}
    rows = list(db.scalars(select(CatalogIngredient)))
    entries = {e["name"]: e for e in catalog_payloads(db, rows, admin=True)}
    if len(entries) != len(rows):
        raise ValueError("Duplicate catalog names")
    shoyu = entries[SHOYU if linked else "โชยุ"]
    if (shoyu["nutrition"]["source_ref"] != "174277" or shoyu["version"] != (2 if linked else 1)
            or shoyu["status"] != "active" or (linked and "โชยุ" not in shoyu["aliases"])):
        raise ValueError("Check the soy and wheat shoyu reference")
    if not linked:
        edit_ingredient(shoyu["id"], IngredientEdit(
            name=SHOYU, category=shoyu["category"], image=shoyu["image"], aliases=[*shoyu["aliases"], "โชยุ"],
            units=shoyu["units"], source_ref=shoyu["source_ref"], nutrition_id=shoyu["nutrition_id"],
            expected_version=1), db)
    for name, previous, nutrition_id, units, source in reference_changes(db, entries, linked):
        entry = entries[name]
        version = 1 if name in VEGETABLES else 2
        if linked:
            if (entry["nutrition_id"], entry["units"], entry["source_ref"], entry["version"]) != (
                    nutrition_id, units, source, version + 1):
                raise ValueError(f"Changed reference for {name}")
            continue
        if (entry["version"] != version or entry["units"] != ["g"] or
                (entry["nutrition"] or {}).get("source_ref") != previous):
            raise ValueError(f"Check pending reference for {name}")
        edit_ingredient(entry["id"], IngredientEdit(
            name=name, category=entry["category"], image=entry["image"], aliases=entry["aliases"],
            units=units, source_ref=source, nutrition_id=nutrition_id, expected_version=version), db)
    entries = {e["name"]: e for e in catalog_payloads(db, rows, admin=True)}
    changed = []
    for recipe in recipes:
        choices = MENUS[recipe.name]
        links = menu_links(db, recipe.id)
        if [r.original_name for r in links] != list(choices) or len(recipe.ingredient_quantities) != len(links):
            raise ValueError(f"Unexpected order in {recipe.name}")
        items = []
        for pos, row in enumerate(links):
            name = choices[row.original_name]
            entry = entries[name]
            qty = recipe.ingredient_quantities[pos]
            grams = qty["quantity_g"]
            if (qty["name"] != row.original_name or row.position != pos or entry["status"] != "active"
                    or not entry["nutrition"] or entry["nutrition"]["calories"] is None):
                raise ValueError(f"Check {recipe.name} / {name}")
            if name == SOY and grams != 10:
                raise ValueError("Check original soy sauce weight")
            amount, unit = (round(grams / DENSITY, 2), "ml") if name == SOY else (grams, "g")
            if unit not in entry["units"] or entry["nutrition"]["basis"] != "100" + unit:
                raise ValueError(f"Check units for {name}")
            note = NOTES.get(name)
            expected = (name, entry["id"], amount, unit, note) if linked else (row.original_name, None, grams, "g", None)
            if (recipe.ingredients[pos], row.catalog_ingredient_id, row.amount, row.unit, row.note) != expected:
                raise ValueError(f"Review changed row {row.id}")
            items.append(dict(row_id=row.id, catalog_ingredient_id=entry["id"], amount=amount, unit=unit, note=note))
        if not linked:
            # A data migration has no signed-in reviewer. Preserve timestamps and revision snapshots.
            review_ingredients(recipe.id, Review(expected_revision=1, items=items), SimpleNamespace(id=None), db)
            changed.append(recipe.id)
    return changed
