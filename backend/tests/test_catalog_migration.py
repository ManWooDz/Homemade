import importlib.util
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy.orm import Session

from database.models import Base, BaseRecipe, BaseRecipeIngredientLink, BaseRecipeRevision
from database.seed_postgres import MOCK_RECIPES, seed


def catalog_revision(filename="20261204_admin_catalog.py"):
    path = Path(__file__).resolve().parents[1] / "alembic/versions" / filename
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class CatalogMigrationTests(unittest.TestCase):
    def setUp(self):
        self.engine = sa.create_engine("sqlite://")
        self.addCleanup(self.engine.dispose)
        metadata = sa.MetaData()
        users = sa.Table("users", metadata, sa.Column("id", sa.Integer, primary_key=True))
        sa.Table("user_ingredients", metadata, sa.Column("id", sa.Integer, primary_key=True),
                 sa.Column("user_id", sa.ForeignKey(users.c.id)), sa.Column("name", sa.String))
        sa.Table("ingredient_nutrition", metadata, sa.Column("id", sa.Integer, primary_key=True))
        self.recipes = sa.Table(
            "base_recipes", metadata, sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("name", sa.String), sa.Column("short_description", sa.String),
            sa.Column("ratings", sa.Float), sa.Column("review", sa.Integer), sa.Column("image", sa.String),
            sa.Column("tags", sa.JSON), sa.Column("ingredients", sa.JSON), sa.Column("nutrition", sa.JSON),
            sa.Column("servings", sa.Integer), sa.Column("ingredient_quantities", sa.JSON),
            sa.Column("instructions", sa.JSON), sa.Column("total_time_min_minutes", sa.Integer),
            sa.Column("total_time_max_minutes", sa.Integer),
        )
        metadata.create_all(self.engine)

    def test_upgrade_preserves_legacy_lists_and_keeps_uncertain_rows_unconfirmed(self):
        quantities = [
            {"name": "salt", "quantity_g": 5}, {"name": "Salt", "quantity_g": 7},
            {"name": "Fish Sauce", "quantity_g": 9},
            {"name": "น้ำปลา", "quantity_g": 3},
            {"name": "unmatched", "quantity_g": 15},
        ]
        old_ingredients = ["salt", "fish sauce", "salt", "น้ำปลา", "pepper"]
        with self.engine.begin() as conn:
            conn.execute(self.recipes.insert().values(
                id=10, name="Legacy recipe", ingredients=old_ingredients,
                ingredient_quantities=quantities, servings=2, instructions=["Cook"],
            ))
            conn.exec_driver_sql("INSERT INTO users (id) VALUES (1)")
            conn.exec_driver_sql("INSERT INTO user_ingredients (id, user_id, name) VALUES (3, 1, 'stock')")
            with Operations.context(MigrationContext.configure(conn)):
                catalog_revision().upgrade()

            ids = conn.exec_driver_sql(
                "SELECT position, original_name, amount, unit, catalog_ingredient_id, confirmed_at "
                "FROM base_recipe_ingredient_links ORDER BY position"
            ).all()
            self.assertEqual(ids, [
                (0, "salt", None, None, None, None), (1, "fish sauce", 9.0, "g", None, None),
                (2, "salt", None, None, None, None), (3, "น้ำปลา", 3.0, "g", None, None),
                (4, "pepper", None, None, None, None),
            ])
            self.assertEqual(conn.execute(sa.select(self.recipes.c.ingredients, self.recipes.c.ingredient_quantities)).one(),
                             (old_ingredients, quantities))
            self.assertEqual(conn.exec_driver_sql("SELECT status, revision FROM base_recipes").one(), ("published", 1))
            self.assertEqual(conn.exec_driver_sql("SELECT name, catalog_ingredient_id FROM user_ingredients").one(), ("stock", None))
            snapshot = conn.scalar(sa.select(BaseRecipeRevision.__table__.c.data))
            self.assertEqual(snapshot["ingredient_quantities"], quantities)
            self.assertEqual(len(snapshot["ingredient_links"]), 5)

    def test_seed_keys_attach_only_to_unambiguous_original_recipe(self):
        first, second, third = MOCK_RECIPES[:3]
        changed_title = {**first, "name": "Previously renamed"}
        original_fields = {"name", "ingredient_quantities", "ingredients", "image", "instructions"}
        records = [changed_title, second, second, {**third, "instructions": ["Custom"]}]
        with self.engine.begin() as conn:
            for index, seed_recipe in enumerate(records, 1):
                conn.execute(self.recipes.insert().values(
                    id=index, **{key: seed_recipe[key] for key in original_fields},
                ))
            with Operations.context(MigrationContext.configure(conn)):
                catalog_revision().upgrade()
            self.assertEqual(conn.exec_driver_sql("SELECT seed_key FROM base_recipes ORDER BY id").scalars().all(),
                             [first["seed_key"], None, None, None])

    def test_serving_basis_migration_preserves_existing_servings(self):
        with self.engine.begin() as conn:
            conn.execute(self.recipes.insert().values(id=1, name="Legacy recipe", servings=6))
            with Operations.context(MigrationContext.configure(conn)):
                catalog_revision("20261212_base_recipe_servings_basis.py").upgrade()
            self.assertEqual(conn.exec_driver_sql(
                "SELECT id, servings, servings_basis, servings_evidence FROM base_recipes"
            ).one(), (1, 6, None, None))


class CatalogSeedTests(unittest.TestCase):
    def test_seed_does_not_overwrite_or_duplicate_admin_edits(self):
        engine = sa.create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)

        def make_session():
            return Session(engine)

        with (
            patch("database.seed_postgres.SessionLocal", make_session),
            patch("database.seed_postgres.compute_from_quantities", return_value={}),
            redirect_stdout(StringIO()),
        ):
            seed()
            with Session(engine) as db:
                recipe = db.scalar(sa.select(BaseRecipe).where(BaseRecipe.seed_key == MOCK_RECIPES[0]["seed_key"]))
                recipe.name = "New display name"
                recipe.servings = 3
                recipe.ingredient_quantities = [{"name": "kale", "quantity_g": 7}]
                recipe.revision = 2
                db.commit()
            seed()
            seed()
        with Session(engine) as db:
            recipes = db.scalars(sa.select(BaseRecipe)).all()
            self.assertEqual(len(recipes), len(MOCK_RECIPES))
            recipe = next(row for row in recipes if row.seed_key == MOCK_RECIPES[0]["seed_key"])
            self.assertEqual((recipe.name, recipe.servings, recipe.ingredient_quantities, recipe.revision),
                             ("New display name", 3, [{"name": "kale", "quantity_g": 7}], 2))
            self.assertEqual(len(db.scalars(sa.select(BaseRecipeIngredientLink)).all()),
                             sum(len(row["ingredients"]) for row in MOCK_RECIPES))
            self.assertEqual(len(db.scalars(sa.select(BaseRecipeRevision)).all()), len(MOCK_RECIPES))

    def test_seed_leaves_unlinked_nonempty_catalog_for_review(self):
        engine = sa.create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            db.add(BaseRecipe(name="Renamed ambiguous recipe"))
            db.commit()
        with patch("database.seed_postgres.SessionLocal", lambda: Session(engine)), redirect_stdout(StringIO()) as output:
            seed()
        self.assertIn("left for review", output.getvalue())
        with Session(engine) as db:
            self.assertEqual(db.scalars(sa.select(BaseRecipe.name)).all(), ["Renamed ambiguous recipe"])
