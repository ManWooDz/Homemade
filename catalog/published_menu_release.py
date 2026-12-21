"""Install the reviewed 86 published menus after the ingredient release."""
import argparse
import csv
from io import StringIO
import json
import os
from pathlib import Path
import sys

from sqlalchemy import create_engine, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

import release
from release import check, digest, encode
from admin_catalog import MenuItem, validate_link
from catalog_repository import menu_links, public_recipes, recipe_snapshot
from database.models import BaseRecipe, BaseRecipeIngredientLink, BaseRecipeRevision, CatalogIngredient

VERSION = "2026-12-21"
LOCK = Path(__file__).with_name("published-menu-lock.json")
PAUSED = Path(__file__).parent / "draft-review" / "paused-menus-current.csv"
DEFAULT_FILE = Path(__file__).parent / "private" / f"published-menus-{VERSION}.json"
COUNTS = {"menus": 86, "links": 758, "measured": 270, "estimated_weight": 38}
RECIPE_FIELDS = (
    "seed_key", "revision", "name", "short_description", "image", "tags", "servings",
    "servings_basis", "servings_evidence", "source_ref", "instructions", "nutrition",
    "ingredient_quantities", "total_time_min_minutes", "total_time_max_minutes",
)
LINK_FIELDS = ("position", "original_name", "amount", "unit", "note")


def catalog_lock():
    raw = release.LOCK.read_bytes()
    lock = json.loads(raw)
    check(lock["version"] == release.VERSION and lock["revision"] == release.REVISION, "Wrong catalog release")
    return lock, digest(raw)


def paused_keys():
    raw = PAUSED.read_bytes()
    rows = csv.DictReader(StringIO(raw.decode("utf-8-sig")))
    keys = {row["seed_key"] for row in rows}
    check(len(keys) == 59, "Unexpected paused recipe list")
    return keys, digest(raw)


def partition_published(db, base_lock):
    records = release.published(db)
    starter = [(row, links) for row, links in records if row.seed_key in release.SEEDS]
    release.validate(db, base_lock, records=starter)
    return [(row, links) for row, links in records if row.seed_key not in release.SEEDS]


def menu_payload(db, records):
    payload = []
    for (recipe, links), public in zip(records, public_recipes(db, records), strict=True):
        current = db.get(BaseRecipeRevision, (recipe.id, recipe.revision))
        check(current is not None and current.data == recipe_snapshot(recipe, links),
              f"Current published snapshot differs for {recipe.seed_key}")
        check([item["catalog_name"] for item in public["ingredients"]] == recipe.ingredients,
              f"Catalog links differ for {recipe.seed_key}")
        check(len(links) == len(recipe.ingredients), f"Missing links for {recipe.seed_key}")
        payload.append({
            "recipe": {key: getattr(recipe, key) for key in RECIPE_FIELDS},
            "links": [{key: getattr(link, key) for key in LINK_FIELDS} | {"catalog_name": item["catalog_name"]}
                      for link, item in zip(links, public["ingredients"], strict=True)],
            "nutrition": public["nutrition"],
            "nutrition_status": public["nutrition_calculation_status"],
            "nutrition_reasons": public["nutrition_calculation_reasons"],
        })
    return payload


def validate_bundle(bundle):
    base_lock, base_sha = catalog_lock()
    paused, paused_sha = paused_keys()
    check(set(bundle) == {"version", "catalog_lock", "paused_list", "menus"}, "Unexpected menu bundle fields")
    check((bundle["version"], bundle["catalog_lock"], bundle["paused_list"]) == (VERSION, base_sha, paused_sha),
          "Wrong menu, catalog or paused-list release")
    keys = set()
    measured = estimated = links_total = 0
    for menu in bundle["menus"]:
        check(set(menu) == {"recipe", "links", "nutrition", "nutrition_status", "nutrition_reasons"},
              "Unexpected menu fields")
        recipe = menu["recipe"]
        check(set(recipe) == set(RECIPE_FIELDS), "Unexpected portable recipe fields")
        key = recipe["seed_key"]
        check(key.startswith("pythainlp-thai-food-v1:") and key not in (keys | paused),
              f"Unexpected, duplicate or paused menu: {key}")
        keys.add(key)
        check(recipe["revision"] == 1 and recipe["servings_basis"] == "estimated_from_yield"
              and recipe["servings_evidence"] and recipe["servings"] > 0 and recipe["source_ref"],
              f"Incomplete published menu evidence: {key}")
        check(menu["nutrition_status"] == "limited" and menu["nutrition"]["basis"] == "per_serving"
              and menu["nutrition"]["calories"] is not None and menu["nutrition_reasons"],
              f"Unexpected partial nutrition for {key}")
        check(menu["links"], f"No ingredient links for {key}")
        for position, link in enumerate(menu["links"]):
            check(set(link) == {*LINK_FIELDS, "catalog_name"} and link["position"] == position
                  and link["catalog_name"] and link["original_name"] == link["catalog_name"],
                  f"Wrong link at {key}:{position + 1}")
            measured += link["amount"] is not None
            estimated += "estimated_weight" in (link["note"] or "")
            links_total += 1
    check(keys.isdisjoint(release.SEEDS) and len(keys) == COUNTS["menus"] and links_total == COUNTS["links"]
          and measured == COUNTS["measured"] and estimated == COUNTS["estimated_weight"],
          "Unexpected menu or ingredient counts")
    return base_lock


def load_bundle(path):
    lock = json.loads(LOCK.read_text(encoding="utf-8"))
    check(lock["version"] == VERSION and lock["counts"] == COUNTS, "Wrong menu release lock")
    check(path.is_file(), "Menu bundle not found. Supply the private file using --bundle.")
    raw = path.read_bytes()
    check(digest(raw) == lock["sha256"], "Menu bundle checksum mismatch")
    bundle = json.loads(raw)
    return bundle, validate_bundle(bundle), lock["sha256"]


def build_bundle(db):
    base_lock, base_sha = catalog_lock()
    _, paused_sha = paused_keys()
    bundle = {"version": VERSION, "catalog_lock": base_sha, "paused_list": paused_sha,
              "menus": menu_payload(db, partition_published(db, base_lock))}
    validate_bundle(bundle)
    return bundle


def plan(db, bundle, base_lock):
    keys = {menu["recipe"]["seed_key"] for menu in bundle["menus"]}
    records = partition_published(db, base_lock)
    existing = db.execute(select(BaseRecipe.seed_key, BaseRecipe.status).where(BaseRecipe.seed_key.in_(keys))).all()
    if not records and not existing:
        return {"action": "install", "insert": {
            "menus": COUNTS["menus"], "links": COUNTS["links"], "revisions": COUNTS["menus"],
        }}
    check(len(records) == len(existing) == COUNTS["menus"] and
          {row.seed_key for row, _ in records} == keys and all(status == "published" for _, status in existing),
          "Unexpected existing menu or key collision. No overwrite.")
    check(menu_payload(db, records) == bundle["menus"], "Published menu content or nutrition differs. No overwrite.")
    return {"action": "unchanged", "insert": {}}


def install(db, menus):
    entries = {entry.name: entry for entry in db.scalars(select(CatalogIngredient))}
    for menu in menus:
        data = menu["recipe"]
        recipe = BaseRecipe(**data, ingredients=[link["original_name"] for link in menu["links"]], status="published")
        db.add(recipe)
        db.flush()
        for link in menu["links"]:
            entry = entries.get(link["catalog_name"])
            check(entry is not None and entry.status == "active", f"Unavailable catalog name: {link['catalog_name']}")
            validate_link(MenuItem(catalog_ingredient_id=entry.id, amount=link["amount"], unit=link["unit"],
                                   note=link["note"]), entry)
            db.add(BaseRecipeIngredientLink(**{key: link[key] for key in LINK_FIELDS},
                                           base_recipe_id=recipe.id, catalog_ingredient_id=entry.id))
        db.flush()
        db.add(BaseRecipeRevision(base_recipe_id=recipe.id, revision=recipe.revision,
                                  data=recipe_snapshot(recipe, menu_links(db, recipe.id))))
    db.flush()


def run(engine, mode, path, token=None):
    bundle, base_lock, sha = load_bundle(path)
    with engine.begin() as conn:
        identity = release.metadata(conn, write=mode == "apply")
        check(identity[0] == engine.url.database, "Connected database does not match URL")
        target = [engine.url.host, engine.url.port, *identity]
        with Session(bind=conn, autoflush=False, join_transaction_mode="rollback_only") as db:
            changes = plan(db, bundle, base_lock)
            result = {"version": VERSION, "database": identity[0], "schema": identity[1], **changes}
            confirm = digest(encode([target, sha, changes]))
            if mode == "preview":
                return {**result, "confirm": confirm}
            if mode == "verify":
                check(changes["action"] == "unchanged", "Reviewed menus are not installed")
                return {**result, "verified": COUNTS, "public_menus": 95}
            check(mode == "apply" and token == confirm, "Target or plan changed. Preview again.")
            if changes["action"] == "install":
                install(db, bundle["menus"])
                result["action"] = "installed"
            check(plan(db, bundle, base_lock)["action"] == "unchanged" and conn.in_transaction(),
                  "Installation did not pass verification")
    verified = run(engine, "verify", path)
    return {**result, "verified": verified["verified"], "public_menus": verified["public_menus"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("preview", "apply", "verify"))
    parser.add_argument("--bundle", type=Path, default=DEFAULT_FILE)
    parser.add_argument("--confirm")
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
    except release.ReleaseError as error:
        sys.exit(str(error))
    except Exception as error:
        sys.exit(f"Menu operation failed ({type(error).__name__}). Run verify to check committed state.")
