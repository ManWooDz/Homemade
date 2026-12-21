"""Rehearse the catalog and published menus in a fresh loopback PostgreSQL."""
from contextlib import contextmanager
import json
import subprocess
import sys
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from rehearse_release import ROOT, expect_error, scratch_database


def read_counts(engine):
    with engine.connect() as conn:
        return tuple(conn.exec_driver_sql("""
            SELECT (SELECT count(*) FROM catalog_ingredients),
                   (SELECT count(*) FROM base_recipes WHERE status='published'),
                   (SELECT count(*) FROM base_recipes WHERE status='draft'),
                   (SELECT count(*) FROM base_recipe_ingredient_links),
                   (SELECT count(*) FROM base_recipe_revisions),
                   (SELECT count(*) FROM users)
        """).one())


def cli(script, *arguments):
    result = subprocess.check_output(
        [sys.executable, "-B", str(ROOT / "catalog" / script), *arguments], cwd=ROOT, timeout=100)
    return json.loads(result)


def exercise(url):
    import published_menu_release as menus
    import release
    from catalog_repository import public_recipes

    engine = create_engine(url, hide_parameters=True)
    try:
        assert read_counts(engine) == (0, 0, 0, 0, 0, 0)
        with engine.begin() as conn:
            conn.exec_driver_sql("ALTER SEQUENCE catalog_ingredients_id_seq RESTART WITH 1001")
            conn.exec_driver_sql("ALTER SEQUENCE base_recipes_id_seq RESTART WITH 2001")
        catalog_preview = cli("release.py", "preview")
        assert catalog_preview["action"] == "install"
        assert cli("release.py", "apply", "--confirm", catalog_preview["confirm"])["action"] == "installed"
        assert cli("release.py", "verify")["verified"] == release.COUNTS
        baseline = (299, 9, 0, 67, 18, 0)
        assert read_counts(engine) == baseline
        expect_error(release, "not installed", lambda: menus.run(engine, "verify", menus.DEFAULT_FILE))
        expect_error(release, "checksum mismatch", lambda: menus.load_bundle(release.LOCK))
        initial = cli("published_menu_release.py", "preview")
        assert initial["action"] == "install" and initial["insert"] == {"menus": 86, "links": 758, "revisions": 86}
        expect_error(release, "Target or plan changed", lambda: menus.run(engine, "apply", menus.DEFAULT_FILE, "bad"))
        install = menus.install

        def fail_after_insert(db, payload):
            install(db, payload)
            raise release.ReleaseError("rollback probe")

        with patch.object(menus, "install", side_effect=fail_after_insert):
            expect_error(release, "rollback probe",
                         lambda: menus.run(engine, "apply", menus.DEFAULT_FILE, initial["confirm"]))
        assert read_counts(engine) == baseline and cli("published_menu_release.py", "preview") == initial
        print("Verified fresh catalog, wrong token, damaged bundle, and full rollback", flush=True)

        report = cli("published_menu_release.py", "apply", "--confirm", initial["confirm"])
        assert report["action"] == "installed" and report["verified"] == menus.COUNTS
        final = (299, 95, 0, 825, 104, 0)
        assert read_counts(engine) == final
        expect_error(release, "Target or plan changed",
                     lambda: menus.run(engine, "apply", menus.DEFAULT_FILE, initial["confirm"]))
        repeat = cli("published_menu_release.py", "preview")
        assert repeat["action"] == "unchanged" and repeat["insert"] == {}
        assert cli("published_menu_release.py", "apply", "--confirm", repeat["confirm"])["action"] == "unchanged"
        assert cli("published_menu_release.py", "verify")["public_menus"] == 95
        assert read_counts(engine) == final

        bundle, _, _ = menus.load_bundle(menus.DEFAULT_FILE)
        with Session(engine) as db:
            records = release.published(db)
            rows = public_recipes(db, records)
            assert len(rows) == 95 and {row["nutrition_calculation_status"] for row in rows} == {"limited"}
            assert min(row["id"] for row in rows) >= 2001
            assert min(item["catalog_ingredient_id"] for row in rows for item in row["ingredients"]) >= 1001
            assert [row["name"] for row in rows[9:]] == [menu["recipe"]["name"] for menu in bundle["menus"]]
            assert all(link.confirmed_by_id is None for _, links in records for link in links)
        print("PASS fresh PostgreSQL: 95 published, 825 links, 104 revisions, 0 drafts, 0 accounts", flush=True)
    finally:
        engine.dispose()


@contextmanager
def rehearse():
    with scratch_database() as (url, _):
        exercise(url)
        yield url


if __name__ == "__main__":
    with rehearse():
        pass
