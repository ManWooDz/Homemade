"""Run only against a new disposable, loopback-only pgvector container."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import time
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

ROOT = Path(__file__).resolve().parents[1]


def docker(*args, env=None, data=None):
    return subprocess.run(["docker", *args], input=data, check=True, stdout=subprocess.PIPE,
                          env=env, timeout=90).stdout


def expect_error(release, expected, operation):
    try:
        operation()
    except release.ReleaseError as error:
        if expected not in str(error):
            raise
    else:
        raise AssertionError(f"Expected refusal: {expected}")


def exercise(url, container):
    import release as r

    engine = create_engine(url, poolclass=NullPool, hide_parameters=True)
    path = r.DEFAULT_FILE

    def run(mode, confirm=None):
        return r.run(engine, mode, path, confirm)

    def cli(*args):
        output = subprocess.check_output(
            [sys.executable, "-B", str(ROOT / "catalog" / "release.py"), *args],
            cwd=ROOT, timeout=100)
        return json.loads(output)

    def sql(statement):
        with engine.begin() as conn:
            result = conn.exec_driver_sql(statement)
            return result.all() if result.returns_rows else None

    def counts():
        return sql("""SELECT (SELECT count(*) FROM ingredient_nutrition),
                    (SELECT count(*) FROM catalog_ingredients), (SELECT count(*) FROM base_recipes),
                    (SELECT count(*) FROM base_recipe_revisions), (SELECT count(*) FROM users),
                    (SELECT count(*) FROM ingredient_nutrition_aliases),
                    (SELECT count(*) FROM base_recipe_ingredient_links),
                    (SELECT count(*) FROM recipe_ingredient_images)""")[0]

    assert counts() == (0,) * 8
    initial = cli("preview")
    assert initial["action"] == "install" and counts() == (0,) * 8
    print("empty preview", initial["insert"], flush=True)
    expect_error(r, "Target or plan changed", lambda: run("apply", "invalid"))
    lock = json.loads(r.LOCK.read_text("utf8"))
    expect_error(r, "checksum", lambda: r.read_bundle(r.LOCK, lock))

    # Force a failure after the final admin operation, including internal commits.
    with patch.object(r, "validate", side_effect=r.ReleaseError("rollback probe")):
        expect_error(r, "rollback probe", lambda: run("apply", initial["confirm"]))
    assert counts() == (0,) * 8
    print("rollback, wrong confirmation and tampered input rejected", flush=True)
    assert run("preview") == initial
    result = cli("apply", "--confirm", initial["confirm"])
    assert result["action"] == "installed"
    assert cli("verify")["verified"] == result["verified"]
    sizes = lock["sizes"]
    managed = lock["state"]["counts"]
    assert counts() == (sizes["nutrition"], managed["catalog"], managed["menus"],
                        managed["menus"] * 2, 0, sizes["aliases"], managed["links"], sizes["images"])
    print("installed", result["verified"], flush=True)
    expect_error(r, "Target or plan changed", lambda: run("apply", initial["confirm"]))
    sql("INSERT INTO users(email) VALUES ('fixture@example.invalid')")
    sql("INSERT INTO base_recipes(name,tags,ingredients,nutrition,instructions,status,revision)"
        " VALUES ('unrelated','[]','[]','{}','[]','draft',0)")
    before = counts()
    repeat = run("preview")
    assert repeat["action"] == "unchanged" and not repeat["insert"]
    assert run("apply", repeat["confirm"])["action"] == "unchanged"
    assert counts() == before
    assert sql("SELECT email FROM users") == [("fixture@example.invalid",)]
    assert sql("SELECT name FROM base_recipes WHERE status='draft'") == [("unrelated",)]
    print("replay adds zero and preserves unrelated account and draft", flush=True)
    # The dump never leaves process memory and is from this scratch container only.
    archive = docker("exec", container, "pg_dump", "-U", "postgres", "-Fc", "scratch")
    docker("exec", container, "createdb", "-U", "postgres", "restored")
    docker("exec", "-i", container, "pg_restore", "--exit-on-error", "-U", "postgres",
           "-d", "restored", data=archive)
    restored = create_engine(engine.url.set(database="restored"), poolclass=NullPool)
    assert r.run(restored, "verify", path)["verified"] == result["verified"]
    expect_error(r, "Target or plan changed",
                 lambda: r.run(restored, "apply", path, repeat["confirm"]))
    print("restore verified; another target rejects token", flush=True)
    with restored.begin() as conn:
        conn.exec_driver_sql("UPDATE base_recipe_revisions SET data='{}' WHERE revision=2")
    expect_error(r, "Published snapshot differs", lambda: r.run(restored, "verify", path))
    with restored.begin() as conn:
        conn.exec_driver_sql("UPDATE alembic_version SET version_num='unexpected'")
    expect_error(r, "Requires Alembic", lambda: r.run(restored, "preview", path))
    print("incorrect revision history and schema rejected", flush=True)
    sql("UPDATE catalog_ingredients SET version=version+1 WHERE name='น้ำปลา'")
    expect_error(r, "Verification failed for catalog", lambda: run("preview"))
    sql("UPDATE ingredient_nutrition SET calories=0 WHERE source='INMU' AND source_ref='N27'")
    expect_error(r, "changed nutrition", lambda: run("apply", repeat["confirm"]))
    assert counts() == before
    print("catalog and source conflicts rejected", flush=True)


@contextmanager
def scratch_database():
    if not __debug__:
        raise RuntimeError("Run the rehearsal without -O")
    password = secrets.token_hex(20)
    env = dict(os.environ, POSTGRES_PASSWORD=password, POSTGRES_DB="scratch")
    name = "homemade-catalog-check-" + secrets.token_hex(6)
    cid = docker("run", "--pull=never", "-d", "--rm", "--name", name,
                 "--tmpfs", "/var/lib/postgresql/data", "-p", "127.0.0.1::5432",
                 "-e", "POSTGRES_PASSWORD", "-e", "POSTGRES_DB", "pgvector/pgvector:pg16",
                 env=env).decode().strip()
    try:
        addr = docker("port", cid, "5432/tcp").decode().strip()
        if not addr.startswith("127.0.0.1:") or not addr.split(":")[1].isdigit():
            raise RuntimeError("Unexpected scratch address")
        url = f"postgresql+psycopg://postgres:{password}@{addr}/scratch"
        os.environ.update(DATABASE_URL=url, CATALOG_DATABASE_URL=url, JWT_SECRET_KEY=secrets.token_hex(32),
                          PYTHON_DOTENV_DISABLED="1", PYTHONDONTWRITEBYTECODE="1")
        for _ in range(45):
            ready = subprocess.run(["docker", "exec", cid, "pg_isready", "-h", "127.0.0.1",
                                    "-U", "postgres", "-d", "scratch"], stdout=subprocess.DEVNULL)
            if ready.returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError("Scratch PostgreSQL did not start")
        subprocess.run([sys.executable, "-B", "-m", "alembic", "upgrade", "head"],
                       cwd=ROOT / "backend", check=True, timeout=100)
        yield url, cid
    finally:
        docker("stop", cid)


def main():
    with scratch_database() as (url, cid):
        exercise(url, cid)
        print("PASS catalog release rehearsal")


if __name__ == "__main__":
    main()
