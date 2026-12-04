"""Add the ingredient catalog and retain the initial published recipe data."""
from collections import Counter, defaultdict
import hashlib
import json
import logging
from sys import float_info
import unicodedata

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "g4b5c6d7e8f9"
down_revision = "f3a4b5c6d7e8"
branch_labels = None
depends_on = None

JSON_DATA = JSONB().with_variant(sa.JSON(), "sqlite")
LOGGER = logging.getLogger("alembic.runtime.migration")

# Freeze the original name, image basename and procedure fingerprint here.
# Future seed recipe changes must not change what this migration recognizes.
SEED_IDENTITIES = (
    ("superfood-veggie", "Superfood Veggie", "superfood_veggie.png", "2ce339ab47baab552f5cfbb0b09f8c90d935783bcf38a6799d2c6a0c7d9a3cb6"),
    ("fresh-power-salad", "Fresh Power Salad", "fresh_power_salad.png", "a8c8c6421974c37fb9b6c909c8f3bd2ea0d3d7c1247ab4ccd59b8b5701b3b2b3"),
    ("rainbow-healthy", "Rainbow Healthy", "rainbow_healthy.png", "4b8c4199c98b72e760711f8c281ab882a812680e603733a99017394bcf1e0dae"),
    ("chashu-ramen", "Chashu Ramen", "chashu_ramen.png", "fc9f951e2382781ed2d4a0b47a33dc9cd1f6306d0000a9bdaa1b989d4487bfcb"),
    ("padthai-with-shrimps", "Padthai with shrimps", "padthai.png", "c807fd4f662d34f64d2c2b88777c62e3db9c1ba18f190c631f220df663a49c1b"),
    ("stir-fried-basil-with-pork", "Stir-Fried Basil with pork", "pad_kra_pao.png", "237c28838a77161f79e788c5a3f13ab52a6e9866c570e1d2e8e7e84a6bf4e9e7"),
    ("greek-salad", "Greek Salad", "greek_salad.png", "34f259c58b82b967f0d08f67e0b0e1c0f27e0acd47dcd16f60d9535da295f439"),
    ("grilled-steak", "Grilled Steak", "grilled_steak.png", "d07a4e50f8daf3342fd74ebb9e8d69e64c717f62daf57012de52a7540f9f7606"),
    ("tom-yum-kung", "Tom Yum Kung", "tom_yum_kung.png", "993efaa287892732f97180c297693fdb35a8b715c40f77f4aa24bd417023eb76"),
)


def _normalized(text):
    return " ".join(unicodedata.normalize("NFKC", text).split()).casefold()


def _legacy_links(original_ingredients, original_quantities):
    if not isinstance(original_ingredients, list):
        return []
    names = []
    for item in original_ingredients:
        name = item.get("name") if isinstance(item, dict) else item
        names.append(name if isinstance(name, str) else json.dumps(item, ensure_ascii=False))

    counts = Counter(_normalized(name) for name in names)
    quantities = defaultdict(list)
    for item in original_quantities if isinstance(original_quantities, list) else ():
        if isinstance(item, dict) and isinstance(item.get("name"), str):
            quantities[_normalized(item["name"])].append(item)

    result = []
    for position, original_name in enumerate(names):
        key = _normalized(original_name)
        matches = quantities[key]
        quantity_g = matches[0].get("quantity_g") if key and counts[key] == len(matches) == 1 else None
        if type(quantity_g) not in (int, float) or not 0 < quantity_g <= float_info.max:
            quantity_g = None
        result.append({
            "position": position,
            "original_name": original_name,
            "amount": quantity_g,
            "unit": "g" if quantity_g is not None else None,
            "note": None,
            "catalog_ingredient_id": None,
        })
    return result


def _identified_seeds(rows):
    candidates_by_recipe = defaultdict(list)
    for key, name, image, expected in SEED_IDENTITIES:
        candidates = [row for row in rows if row["name"] == name or row["image"] == f"images/menus/{image}"]
        if len(candidates) == 1:
            recipe = candidates[0]
            fields = {field: recipe[field] for field in ("ingredients", "instructions")}
            digest = hashlib.sha256(json.dumps(fields, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
            if digest == expected:
                candidates_by_recipe[recipe["id"]].append(key)
                continue
        if candidates:
            LOGGER.warning("Seed origin %s left for review", key)
    return {recipe_id: keys[0] for recipe_id, keys in candidates_by_recipe.items() if len(keys) == 1}


def upgrade():
    op.create_table(
        "catalog_ingredients",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String, nullable=False),
        sa.Column("image", sa.Text, nullable=True),
        sa.Column("category", sa.String, nullable=True),
        sa.Column("units", JSON_DATA, nullable=False),
        sa.Column("status", sa.String(18), nullable=False, server_default="active"),
        sa.Column("source_ref", sa.Text, nullable=True),
        sa.Column("nutrition_id", sa.Integer, sa.ForeignKey("ingredient_nutrition.id"), nullable=True),
        sa.Column("version", sa.Integer, nullable=False, server_default="1"),
        sa.CheckConstraint("status IN ('active', 'pending_retirement', 'inactive')", name="ck_catalog_ingredients_status"),
        sa.CheckConstraint("version >= 1", name="ck_catalog_ingredients_version"),
    )
    op.create_table(
        "catalog_ingredient_names",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("ingredient_id", sa.Integer, sa.ForeignKey("catalog_ingredients.id"), nullable=False),
        sa.Column("name", sa.String, nullable=False),
        sa.Column("normalized_name", sa.String, nullable=False),
        sa.UniqueConstraint("ingredient_id", "normalized_name", name="uq_catalog_ingredient_names_per_ingredient"),
    )
    op.create_index("ix_catalog_ingredient_names_normalized", "catalog_ingredient_names", ["normalized_name"])
    conn = op.get_bind()
    if conn.dialect.name == "sqlite":
        op.execute("ALTER TABLE user_ingredients ADD COLUMN catalog_ingredient_id INTEGER "
                   "CONSTRAINT fk_user_ingredients_catalog_ingredient_id REFERENCES catalog_ingredients(id)")
    else:
        op.add_column("user_ingredients", sa.Column("catalog_ingredient_id", sa.Integer, nullable=True))
        op.create_foreign_key("fk_user_ingredients_catalog_ingredient_id", "user_ingredients", "catalog_ingredients",
                              ["catalog_ingredient_id"], ["id"])
    op.add_column("base_recipes", sa.Column(
        "status", sa.String(9),
        sa.CheckConstraint("status IN ('draft', 'published', 'disabled')", name="ck_base_recipes_status"),
        server_default="published", nullable=False,
    ))
    op.add_column("base_recipes", sa.Column(
        "revision", sa.Integer(),
        sa.CheckConstraint("revision >= 0", name="ck_base_recipes_revision"),
        server_default="1", nullable=False,
    ))
    op.add_column("base_recipes", sa.Column("seed_key", sa.String(80), nullable=True))
    op.create_index("uq_base_recipes_seed_key", "base_recipes", ["seed_key"], unique=True)
    op.add_column("base_recipes", sa.Column("source_ref", sa.Text(), nullable=True))
    links = op.create_table(
        "base_recipe_ingredient_links",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("base_recipe_id", sa.Integer, sa.ForeignKey("base_recipes.id"), nullable=False),
        sa.Column("position", sa.Integer, nullable=False),
        sa.Column("original_name", sa.Text, nullable=False),
        sa.Column("amount", sa.Float, nullable=True),
        sa.Column("unit", sa.String, nullable=True),
        sa.Column("note", sa.Text, nullable=True),
        sa.Column("catalog_ingredient_id", sa.Integer, sa.ForeignKey("catalog_ingredients.id"), nullable=True),
        sa.Column("confirmed_by_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("base_recipe_id", "position", name="uq_base_recipe_ingredient_links_position"),
        sa.CheckConstraint("position >= 0", name="ck_base_recipe_ingredient_links_position"),
        sa.CheckConstraint("(amount IS NULL AND unit IS NULL) OR (amount IS NOT NULL AND unit IS NOT NULL AND amount > 0)",
                           name="ck_base_recipe_ingredient_links_amount"),
    )
    op.create_index("ix_base_recipe_ingredient_links_catalog", "base_recipe_ingredient_links", ["catalog_ingredient_id"])
    op.create_table(
        "base_recipe_drafts",
        sa.Column("base_recipe_id", sa.Integer, sa.ForeignKey("base_recipes.id"), primary_key=True),
        sa.Column("data", JSON_DATA, nullable=False),
        sa.Column("base_revision", sa.Integer, nullable=False),
        sa.Column("version", sa.Integer, server_default="1", nullable=False),
        sa.CheckConstraint("version >= 1", name="ck_base_recipe_drafts_version"),
    )
    revisions = op.create_table(
        "base_recipe_revisions",
        sa.Column("base_recipe_id", sa.Integer, sa.ForeignKey("base_recipes.id"), primary_key=True),
        sa.Column("revision", sa.Integer, primary_key=True),
        sa.Column("data", JSON_DATA, nullable=False),
        sa.CheckConstraint("revision >= 1", name="ck_base_recipe_revisions_revision"),
    )

    recipes = sa.Table("base_recipes", sa.MetaData(), autoload_with=conn)
    rows = conn.execute(sa.select(recipes).order_by(recipes.c.id)).mappings().all()
    seed_keys = _identified_seeds(rows)
    for row in rows:
        ingredient_links = _legacy_links(row["ingredients"], row["ingredient_quantities"])
        for item in ingredient_links:
            item["row_id"] = conn.execute(
                links.insert().values(base_recipe_id=row["id"], **item).returning(links.c.id)
            ).scalar_one()
        key = seed_keys.get(row["id"])
        if key is not None:
            conn.execute(recipes.update().where(recipes.c.id == row["id"]).values(seed_key=key))
        snapshot = {**row, "seed_key": key, "ingredient_links": ingredient_links}
        conn.execute(revisions.insert().values(base_recipe_id=row["id"], revision=1, data=snapshot))


def downgrade():
    raise RuntimeError("Removing audited catalog links and recipe revisions requires separately reviewed recovery")
