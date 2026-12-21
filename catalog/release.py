"""Install the pinned Homemade catalog in a migrated PostgreSQL database.

No schema changes, user creation, account import, full database dump or AI calls.
Run as a standalone command, with CATALOG_DATABASE_URL set by the operator.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

from sqlalchemy import create_engine, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "backend"))
from database.models import (
    BaseRecipe, BaseRecipeRevision, CatalogIngredient, CatalogIngredientName,
    IngredientNutrition, IngredientNutritionAlias, RecipeIngredientImage,
)
from database.seed_postgres import MOCK_RECIPES, _insert_recipe
from catalog_repository import public_recipes, read_recipe_records, recipe_snapshot
from approved_catalog import populate
from selected_references import apply_selected
from link_menus import link_menus
from admin_catalog import IngredientDetails, create_ingredient

VERSION = "2026-12-20.4"
COUNTS = dict(catalog=299, referenced=269, labels=473, menus=9, links=67)
REVISION = "fd824c6f719a"
LOCK = HERE / "release-lock.json"
DEFAULT_FILE = HERE / "private" / f"nutrition-{VERSION}.json"
FIELDS = ("ingredient_name", "source", "source_ref", "unit_basis", "calories", "protein_g",
          "carbs_g", "fat_g", "portion_grams", "derivation")
SEEDS = {r["seed_key"]: r for r in MOCK_RECIPES}


class ReleaseError(Exception):
    pass


def check(ok, message):
    if not ok:
        raise ReleaseError(message)


def encode(data):
    return json.dumps(data, sort_keys=True, allow_nan=False, ensure_ascii=False,
                      separators=(",", ":")).encode("utf-8")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_references(db):
    # Use names, never source database IDs, for all cross-database relationships.
    rows = list(db.scalars(select(IngredientNutrition)))
    names = {r.id: r.ingredient_name for r in rows}
    refs = {r.ingredient_name: {k: getattr(r, k) for k in FIELDS} for r in rows}
    aliases = {r.alias: names[r.ingredient_nutrition_id]
               for r in db.scalars(select(IngredientNutritionAlias))}
    images = {r.name: r.image for r in db.scalars(select(RecipeIngredientImage))}
    return dict(nutrition=refs, aliases=aliases, images=images)


def published(db):
    return read_recipe_records(db, select(BaseRecipe).where(BaseRecipe.status == "published"))


def package(db, records=None):
    # Keep the original stored pre-link nutrition for the revision 1 snapshots.
    legacy = {r.seed_key: r.nutrition for r, _ in (published(db) if records is None else records)}
    check(legacy.keys() == SEEDS.keys(), "Unexpected seed recipes")
    return dict(version=VERSION, legacy=legacy, **read_references(db))


def state(db, expected_counts=COUNTS, *, records=None):
    """Portable fingerprints of managed records and the live nutrition calculations."""
    refs = {r.id: r.ingredient_name for r in db.scalars(select(IngredientNutrition))}
    entries = list(db.scalars(select(CatalogIngredient)))
    names = {r.id: r.name for r in entries}
    catalog = {r.name: [r.category, r.image, r.units, r.status, r.version, r.source_ref,
                        refs[r.nutrition_id] if r.nutrition_id else None] for r in entries}
    labels = sorted((names[r.ingredient_id], r.name, r.normalized_name)
                    for r in db.scalars(select(CatalogIngredientName)))
    records = published(db) if records is None else records
    menus, links, totals = {}, {}, {}
    for (recipe, rows), public in zip(records, public_recipes(db, records), strict=True):
        key = recipe.seed_key
        check(key in SEEDS and recipe.revision == 2 and recipe.servings == 1,
              "Unexpected published menu or revision")
        current = db.get(BaseRecipeRevision, (recipe.id, 2))
        check(db.get(BaseRecipeRevision, (recipe.id, 1)) is not None and current is not None,
              "Missing revision history")
        check(current.data == recipe_snapshot(recipe, rows), f"Published snapshot differs for {key}")
        menus[key] = {k: getattr(recipe, k) for k in (*SEEDS[key], "servings_basis",
                                                      "servings_evidence", "source_ref")}
        links[key] = [[r.position, r.original_name, names[r.catalog_ingredient_id],
                       r.amount, r.unit, r.note] for r in rows]
        totals[key] = [public["nutrition_calculation_status"], public["nutrition"]]
        check(public["nutrition"] and public["nutrition"]["calories"] is not None,
              f"Missing nutrition for {key}")
    counts = dict(catalog=len(entries), referenced=sum(r.nutrition_id is not None for r in entries),
                  labels=len(labels), menus=len(records), links=sum(map(len, links.values())))
    check(counts == expected_counts, f"Unexpected managed rows {counts}")
    return dict(counts=counts, totals=totals, **{
        group: digest(encode(value)) for group, value in
        (("catalog", catalog), ("labels", labels), ("menus", menus), ("links", links))})


def validate(db, lock, *, records=None):
    check(digest(encode(package(db, records))) == lock["sha256"], "Nutrition, aliases, images or legacy data differ")
    actual = state(db, records=records)
    for key, expected in lock["state"].items():
        check(actual[key] == expected, f"Verification failed for {key}")
    return actual["counts"]


def plan(db, bundle, lock):
    existing = read_references(db)
    expected_names = {(r["source"], r["source_ref"]): name for name, r in bundle["nutrition"].items()}
    for name, item in existing["nutrition"].items():
        check(expected_names.get((item["source"], item["source_ref"])) == name,
              "Unexpected nutrition source or duplicate reference")
    additions = {}
    for group, found in existing.items():
        conflicts = [key for key, value in found.items()
                     if key not in bundle[group] or encode(value) != encode(bundle[group][key])]
        check(not conflicts, f"{len(conflicts)} unexpected or changed {group} rows. No overwrite.")
        additions[group] = len(bundle[group]) - len(found)
    present = db.scalar(select(CatalogIngredient.id).limit(1))
    if present is not None:
        validate(db, lock)
        return {"action": "unchanged", "insert": {}}
    check(not published(db), "Published recipes already exist without this catalog")
    check(db.scalar(select(BaseRecipe.id).where(BaseRecipe.seed_key.in_(SEEDS)).limit(1)) is None,
          "A seed key is in use by an unpublished recipe")
    return {"action": "install", "insert": {**additions, "catalog": COUNTS["catalog"],
                                            "menus": COUNTS["menus"], "links": COUNTS["links"]},
            "before": digest(encode(existing))}


def add_ingredients(db, manifest="additions-2026-12-16.json", expected_count=47):
    """Resolve additions by source code inside the caller's outer transaction."""
    items = json.loads((HERE / manifest).read_text("utf8"))
    check(len(items) == len({x["name"] for x in items}) == expected_count,
          "Unexpected ingredient list")
    created = {}
    for item in items:
        source, ref = item["source"], item["ref"]
        row = db.scalars(select(IngredientNutrition).filter_by(source=source, source_ref=ref)).one()
        basis = item.get("basis", "100g")
        check(basis in ("100g", "100ml"), f"Unsupported unit basis {basis}")
        unit = {"100g": "g", "100ml": "ml"}[basis]
        check(row.unit_basis == basis and all(v is not None and v >= 0 for v in
              (row.calories, row.protein_g, row.carbs_g, row.fat_g)), f"Incomplete {source} {ref}")
        if item.get("estimated_carbs"):
            check(source == "INMU estimate" and (row.derivation or {}).get("carbs_g") in
                  ("estimated_by_difference", "estimated_from_available_and_fiber"),
                  f"Missing carbohydrate estimate provenance for {ref}")
            prefix = "ตัวเทียบ " if item.get("proxy") else ""
            source_label = f"{prefix}คาร์บรวมโดยประมาณจาก INMU {ref}"
        elif item.get("reviewed_inmu"):
            check(source == "INMU reviewed" and (row.derivation or {}).get("evidence_sha256"),
                  f"Missing reviewed INMU evidence for {ref}")
            source_label = f"INMU {ref} (ตรวจจาก PDF)"
        else:
            source_label = ("ตัวเทียบ " if item.get("proxy") else "") + f"{source} {ref}"
        details = IngredientDetails(name=item["name"], category=item["category"], units=[unit],
                                    nutrition_id=row.id, source_ref=f"{source_label} / 100 {unit}")
        entry = create_ingredient(details, db=db)["data"]
        created[item["name"]] = entry["id"]
    return created


def install(db, bundle):
    rows = {r.ingredient_name: r for r in db.scalars(select(IngredientNutrition))}
    for name, item in bundle["nutrition"].items():
        if name not in rows:
            rows[name] = IngredientNutrition(**item)
            db.add(rows[name])
    db.flush()
    aliases = set(db.scalars(select(IngredientNutritionAlias.alias)))
    db.add_all(IngredientNutritionAlias(alias=alias, ingredient_nutrition_id=rows[name].id)
               for alias, name in bundle["aliases"].items() if alias not in aliases)
    images = set(db.scalars(select(RecipeIngredientImage.name)))
    db.add_all(RecipeIngredientImage(name=name, image=image)
               for name, image in bundle["images"].items() if name not in images)
    db.flush()
    for key, seed in SEEDS.items():
        _insert_recipe(db, seed, bundle["legacy"][key])
    db.flush()
    populate(db, [])
    apply_selected(db)
    check(len(link_menus(db)) == 9, "Expected 9 linked recipes")
    add_ingredients(db)
    add_ingredients(db, "additions-2026-12-16.2.json", 22)
    add_ingredients(db, "additions-2026-12-16.3.json", 9)
    add_ingredients(db, "additions-2026-12-16.4.json", 28)
    add_ingredients(db, "additions-2026-12-17.1.json", 3)
    add_ingredients(db, "additions-2026-12-17.2.json", 10)
    add_ingredients(db, "additions-2026-12-17.3.json", 5)
    add_ingredients(db, "additions-2026-12-17.4.json", 1)
    add_ingredients(db, "additions-2026-12-18.1.json", 2)
    add_ingredients(db, "additions-2026-12-18.2.json", 4)
    add_ingredients(db, "additions-2026-12-18.3.json", 5)
    add_ingredients(db, "additions-2026-12-18.4.json", 19)
    add_ingredients(db, "additions-2026-12-18.5.json", 3)
    add_ingredients(db, "additions-2026-12-18.6.json", 20)
    add_ingredients(db, "additions-2026-12-18.7.json", 11)
    add_ingredients(db, "additions-2026-12-19.1.json", 3)
    add_ingredients(db, "additions-2026-12-19.2.json", 3)
    add_ingredients(db, "additions-2026-12-19.3.json", 2)
    add_ingredients(db, "additions-2026-12-19.4.json", 2)
    add_ingredients(db, "additions-2026-12-20.1.json", 1)
    add_ingredients(db, "additions-2026-12-20.2.json", 3)
    add_ingredients(db, "additions-2026-12-20.3.json", 3)
    add_ingredients(db, "additions-2026-12-20.4.json", 1)
    db.flush()
    db.expire_all()


def metadata(conn, write=False):
    if not write:
        conn.exec_driver_sql("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
    conn.exec_driver_sql("SET LOCAL lock_timeout = '5s'")
    conn.exec_driver_sql("SET LOCAL statement_timeout = '60s'")
    identity = tuple(conn.exec_driver_sql(
        "SELECT current_database(),current_schema(),current_user,"
        "(SELECT oid FROM pg_database WHERE datname=current_database())").one())
    versions = list(conn.exec_driver_sql("SELECT version_num FROM alembic_version").scalars())
    check(versions == [REVISION], f"Requires Alembic {REVISION}")
    if write:
        conn.exec_driver_sql(
            "LOCK TABLE ingredient_nutrition, ingredient_nutrition_aliases, recipe_ingredient_images, "
            "catalog_ingredients, catalog_ingredient_names, base_recipes, base_recipe_revisions, "
            "base_recipe_ingredient_links IN SHARE ROW EXCLUSIVE MODE")
    return identity


def read_bundle(path, lock):
    check(path.is_file(), "Nutrition bundle not found. Supply the private file using --bundle.")
    raw = path.read_bytes()
    check(digest(raw) == lock["sha256"], "Bundle checksum mismatch")
    data = json.loads(raw)
    check(data["version"] == VERSION and all(len(data[k]) == size for k, size in lock["sizes"].items()),
          "Bundle version or record count mismatch")
    return data


def run(engine, mode, path, token=None):
    lock = json.loads(LOCK.read_text(encoding="utf-8"))
    check(lock["version"] == VERSION and lock["revision"] == REVISION, "Wrong release lock")
    bundle = read_bundle(path, lock) if mode in ("preview", "apply") else None
    with engine.begin() as conn:
        identity = metadata(conn, mode == "apply")
        target = [engine.url.host, engine.url.port, *identity]
        check(identity[0] == engine.url.database, "Connected database does not match URL")
        result = dict(version=VERSION, database=identity[0], schema=identity[1], revision=REVISION)
        with Session(bind=conn, autoflush=False, join_transaction_mode="rollback_only") as db:
            if mode in ("verify", "export"):
                result["verified"] = validate(db, lock)
                if mode == "export":
                    raw = encode(package(db))
                    path.parent.mkdir(parents=True, exist_ok=True)
                    with path.open("xb", opener=lambda name, flags: os.open(name, flags, 0o600)) as f:
                        f.write(raw)
                    result["sha256"] = digest(raw)
                return result
            changes = plan(db, bundle, lock)
            confirm = digest(encode([target, lock, changes]))
            result.update(changes)
            if mode == "preview":
                return dict(result, confirm=confirm)
            check(mode == "apply" and token == confirm, "Target or plan changed. Preview again.")
            if changes["action"] == "install":
                install(db, bundle)
                result["action"] = "installed"
            result["verified"] = validate(db, lock)
            check(conn.in_transaction(), "Lost outer transaction")
    # Fresh connection after commit, with no ORM identity map from installation.
    with engine.connect() as check_conn:
        check(metadata(check_conn) == identity, "Different target after commit")
        with Session(bind=check_conn) as db:
            validate(db, lock)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("export", "preview", "apply", "verify"))
    parser.add_argument("--bundle", type=Path, default=DEFAULT_FILE)
    parser.add_argument("--confirm", help="Target-specific digest from preview")
    args = parser.parse_args()
    check(bool(args.confirm) == (args.mode == "apply"), "Only apply requires --confirm from preview")
    raw_url = os.getenv("CATALOG_DATABASE_URL")
    check(raw_url, "Set CATALOG_DATABASE_URL explicitly")
    url = make_url(raw_url)
    check(url.get_backend_name() == "postgresql" and url.database and url.host,
          "Use an explicit PostgreSQL host and database")
    engine = create_engine(url, poolclass=NullPool, hide_parameters=True, connect_args={"connect_timeout": 8})
    try:
        print(json.dumps(run(engine, args.mode, args.bundle, args.confirm), ensure_ascii=False, indent=2))
    finally:
        engine.dispose()


if __name__ == "__main__":
    try:
        main()
    except ReleaseError as exc:
        sys.exit(str(exc))
    except Exception as exc:
        sys.exit(f"Catalog operation failed ({type(exc).__name__}). Run verify to check committed state.")
