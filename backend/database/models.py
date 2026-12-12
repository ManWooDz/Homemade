"""SQLAlchemy models for PostgreSQL migration.

Not wired into main.py yet — models only. See docs/postgres-migration-prep.md
for the migration sequence and spec.md for the schema decisions this file
implements.
"""

from datetime import date, datetime, time

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    JSON,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, column_property, mapped_column


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    # nullable: additive Google OAuth later without a schema change (spec.md:17)
    hashed_password: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    display_name: Mapped[str | None] = mapped_column(String(50), nullable=True)
    locale: Mapped[str] = mapped_column(String(2), nullable=False, server_default="th")
    avatar_bytes: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True, deferred=True)
    has_avatar: Mapped[bool] = column_property(avatar_bytes.is_not(None))
    account_status: Mapped[str] = mapped_column(
        String(9), CheckConstraint("account_status IN ('active', 'suspended')", name="ck_users_account_status"),
        server_default="active", nullable=False,
    )
    session_version: Mapped[int] = mapped_column(
        Integer, CheckConstraint("session_version >= 0", name="ck_users_session_version"),
        server_default="0", nullable=False,
    )

    __table_args__ = (
        CheckConstraint("locale IN ('th', 'en')", name="ck_users_locale"),
        CheckConstraint("avatar_bytes IS NULL OR length(avatar_bytes) <= 262144", name="ck_users_avatar_size"),
    )


class AccountStatusEvent(Base):
    __tablename__ = "account_status_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    target_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    actor_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    previous_status: Mapped[str] = mapped_column(String(9), nullable=False)
    new_status: Mapped[str] = mapped_column(String(9), nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        CheckConstraint(
            "(previous_status = 'active' AND new_status = 'suspended') OR "
            "(previous_status = 'suspended' AND new_status = 'active')", name="ck_account_event_transition",
        ),
        CheckConstraint("length(trim(reason)) BETWEEN 1 AND 500", name="ck_account_event_reason"),
        Index("ix_account_status_events_target_id", "target_user_id", "id"),
    )


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    event_key: Mapped[str] = mapped_column(String(200), nullable=False)
    target_type: Mapped[str] = mapped_column(String(16), nullable=False)
    # Source rows can be removed; retain the occurrence without blocking deletion.
    target_id: Mapped[int] = mapped_column(Integer, nullable=False)
    payload: Mapped[dict] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    withdrawn_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("user_id", "event_key", name="uq_notifications_event"),
        CheckConstraint("kind IN ('expiry_near','expiry_today','expiry_passed','recipe_history_saved','recipe_favorite_added','recipe_report_result')", name="ck_notifications_kind"),
        CheckConstraint("target_type IN ('ingredient','history','base_recipe','recipe_report') AND target_id > 0", name="ck_notifications_target"),
        Index("ix_notifications_feed", "user_id", "withdrawn_at", "read_at", "id"),
        {"sqlite_autoincrement": True},
    )


class NotificationPreference(Base):
    __tablename__ = "notification_preferences"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True, autoincrement=False)
    expiry_enabled: Mapped[bool] = mapped_column(nullable=False)
    history_saved_enabled: Mapped[bool] = mapped_column(nullable=False)
    favorite_added_enabled: Mapped[bool] = mapped_column(nullable=False)
    expiry_lead_days: Mapped[int] = mapped_column(nullable=False)

    __table_args__ = (
        CheckConstraint("expiry_lead_days BETWEEN 0 AND 30", name="ck_notification_preferences_lead_days"),
    )


class RecipeReport(Base):
    __tablename__ = "recipe_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    reporter_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    client_report_id: Mapped[str] = mapped_column(String(36), nullable=False)
    request_digest: Mapped[str] = mapped_column(String(64), nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    source_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    snapshot_origin: Mapped[str] = mapped_column(String(20), nullable=False)
    recipe_name: Mapped[str] = mapped_column(String(300), nullable=False)
    recipe_snapshot: Mapped[dict] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), nullable=False)
    displayed_snapshot: Mapped[dict | None] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), nullable=True)
    category: Mapped[str] = mapped_column(String(16), nullable=False)
    description: Mapped[str] = mapped_column(String(2000), nullable=False)
    status: Mapped[str] = mapped_column(String(12), server_default="received", nullable=False)
    outcome: Mapped[str | None] = mapped_column(String(12), nullable=True)
    public_message: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    internal_note: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    reviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    version: Mapped[int] = mapped_column(Integer, server_default="1", nullable=False)

    __table_args__ = (
        UniqueConstraint("reporter_id", "client_report_id", name="uq_recipe_reports_client_request"),
        CheckConstraint(
            "(source = 'base_recipe' AND source_id IS NOT NULL AND source_revision IS NOT NULL "
            "AND source_id > 0 AND source_revision > 0 AND snapshot_origin = 'base_revision') OR "
            "(source = 'generated_recipe' AND source_revision IS NULL AND "
            "((source_id IS NOT NULL AND source_id > 0 AND snapshot_origin = 'generated_history') OR "
            "(source_id IS NULL AND snapshot_origin = 'user_snapshot')))",
            name="ck_recipe_reports_source",
        ),
        CheckConstraint("category IN ('ingredients','amount','instructions','nutrition','other')",
                        name="ck_recipe_reports_category"),
        CheckConstraint(
            "(status IN ('received','reviewing') AND outcome IS NULL AND public_message IS NULL) OR "
            "(status = 'closed' AND outcome IS NOT NULL AND outcome IN ('fixed','escalated','no_issue') "
            "AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL)",
            name="ck_recipe_reports_review",
        ),
        CheckConstraint("version > 0", name="ck_recipe_reports_version"),
        Index("ix_recipe_reports_queue", "status", "source", "id"),
    )


class FoodBlogCategory(Base):
    __tablename__ = "food_blog_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    name_key: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    version: Mapped[int] = mapped_column(Integer, server_default="1", nullable=False)


class FoodBlogImage(Base):
    __tablename__ = "food_blog_images"

    id: Mapped[int] = mapped_column(primary_key=True)
    content: Mapped[bytes] = mapped_column(LargeBinary, nullable=False, deferred=True)

    __table_args__ = (CheckConstraint("length(content) BETWEEN 1 AND 2097152", name="ck_food_blog_image_size"),)


class FoodBlogArticle(Base):
    __tablename__ = "food_blog_articles"

    id: Mapped[int] = mapped_column(primary_key=True)
    status: Mapped[str] = mapped_column(String(9), server_default="draft", nullable=False)
    version: Mapped[int] = mapped_column(Integer, server_default="1", nullable=False)
    draft_version: Mapped[int] = mapped_column(Integer, server_default="1", nullable=False)
    draft_title: Mapped[str] = mapped_column(String(160), nullable=False)
    draft_body: Mapped[str] = mapped_column(Text, server_default="", nullable=False)
    draft_category_id: Mapped[int | None] = mapped_column(ForeignKey("food_blog_categories.id"), nullable=True)
    draft_cover_id: Mapped[int | None] = mapped_column(ForeignKey("food_blog_images.id"), nullable=True)
    draft_banner_id: Mapped[int | None] = mapped_column(ForeignKey("food_blog_images.id"), nullable=True)
    published_title: Mapped[str | None] = mapped_column(String(160), nullable=True)
    published_body: Mapped[str | None] = mapped_column(Text, nullable=True)
    published_category_id: Mapped[int | None] = mapped_column(ForeignKey("food_blog_categories.id"), nullable=True)
    published_cover_id: Mapped[int | None] = mapped_column(ForeignKey("food_blog_images.id"), nullable=True)
    published_banner_id: Mapped[int | None] = mapped_column(ForeignKey("food_blog_images.id"), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        CheckConstraint(
            "(status = 'draft' AND published_at IS NULL) OR "
            "(status IN ('published','hidden') AND published_at IS NOT NULL AND published_title IS NOT NULL "
            "AND published_body IS NOT NULL AND published_category_id IS NOT NULL)",
            name="ck_food_blog_articles_publication",
        ),
        CheckConstraint("version > 0 AND draft_version > 0", name="ck_food_blog_articles_versions"),
        Index("ix_food_blog_articles_published", "status", "published_at", "id"),
    )


class FoodBlogHome(Base):
    __tablename__ = "food_blog_home"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    version: Mapped[int] = mapped_column(Integer, server_default="1", nullable=False)
    article_ids: Mapped[list] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), nullable=False, default=list)

    __table_args__ = (CheckConstraint("id = 1", name="ck_food_blog_home_single_row"),)


class UserIngredient(Base):
    __tablename__ = "user_ingredients"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    name: Mapped[str] = mapped_column(String, nullable=False)
    catalog_ingredient_id: Mapped[int | None] = mapped_column(
        ForeignKey("catalog_ingredients.id", name="fk_user_ingredients_catalog_ingredient_id"), nullable=True,
    )
    category: Mapped[str] = mapped_column(String, default="Other")
    # nullable: "presence" tracking, not quantity tracking — a new row is
    # inserted with quantity=None on purpose (see fridge_repository.py)
    quantity: Mapped[str | None] = mapped_column(String, nullable=True)
    image: Mapped[str | None] = mapped_column(String, nullable=True)
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    expiry_time: Mapped[time | None] = mapped_column(
        Time(), CheckConstraint("expiry_time IS NULL OR expiry_date IS NOT NULL",
                                name="ck_user_ingredients_expiry_time_date"), nullable=True,
    )
    # Raw per-100g/100ml nutrition from Open Food Facts when added via
    # barcode scan (shape: {basis, calories, protein_g, carbs_g, fat_g}) —
    # separate from the nutrition engine's own computed/estimated nutrition,
    # never fed into it. .with_variant(JSON(), "sqlite"): same
    # SQLite-portability pattern as BaseRecipe's JSONB columns (d1ed36c4).
    nutrition_data: Mapped[dict | None] = mapped_column(
        JSONB().with_variant(JSON(), "sqlite"), nullable=True
    )
    # Real, user-entered quantity (distinct from the legacy `quantity`
    # String column above, which stays untouched/unused — it holds free
    # text like "12 pieces" and can't sort numerically). unit is
    # restricted to a fixed preset at the API boundary (main.py's
    # NutritionData-style Literal), not just in the frontend dropdown.
    quantity_amount: Mapped[float | None] = mapped_column(Float, nullable=True)
    quantity_unit: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class BaseRecipe(Base):
    """Stable identity and current published fields for a base menu."""

    __tablename__ = "base_recipes"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    short_description: Mapped[str | None] = mapped_column(String, nullable=True)
    ratings: Mapped[float | None] = mapped_column(Float, nullable=True)
    review: Mapped[int | None] = mapped_column(Integer, nullable=True)
    image: Mapped[str | None] = mapped_column(String, nullable=True)
    # .with_variant(JSON(), "sqlite"): JSONB on Postgres (unchanged behavior),
    # plain JSON on SQLite so these columns are creatable in SQLite-backed
    # unit tests (SQLAlchemy's SQLite dialect has no JSONB type compiler at
    # all -- verified directly, this isn't a version-compat guess).
    tags: Mapped[list] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), default=list)
    ingredients: Mapped[list] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), default=list)
    nutrition: Mapped[dict] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), default=dict)
    servings: Mapped[int | None] = mapped_column(Integer, nullable=True)
    servings_basis: Mapped[str | None] = mapped_column(String(24), nullable=True)
    servings_evidence: Mapped[str | None] = mapped_column(Text, nullable=True)
    ingredient_quantities: Mapped[list | None] = mapped_column(JSON, nullable=True)
    instructions: Mapped[list] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), default=list)
    total_time_min_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_time_max_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(
        String(9), CheckConstraint("status IN ('draft', 'published', 'disabled')", name="ck_base_recipes_status"),
        server_default="published", nullable=False,
    )
    revision: Mapped[int] = mapped_column(
        Integer, CheckConstraint("revision >= 0", name="ck_base_recipes_revision"),
        server_default="1", nullable=False,
    )
    seed_key: Mapped[str | None] = mapped_column(String(80), nullable=True)
    source_ref: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (
        Index("uq_base_recipes_seed_key", "seed_key", unique=True),
        CheckConstraint(
            "(total_time_min_minutes IS NULL AND total_time_max_minutes IS NULL) OR "
            "(total_time_min_minutes IS NOT NULL AND total_time_max_minutes IS NOT NULL "
            "AND total_time_min_minutes > 0 AND total_time_max_minutes >= total_time_min_minutes)",
            name="ck_base_recipes_total_time",
        ),
    )


class IngredientNutrition(Base):
    """Nutrition Engine lookup table (spec.md contribution #1). Not the
    allergen graph — see IngredientNode for that."""

    __tablename__ = "ingredient_nutrition"

    id: Mapped[int] = mapped_column(primary_key=True)
    ingredient_name: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    unit_basis: Mapped[str] = mapped_column(String, default="100g")
    calories: Mapped[float | None] = mapped_column(Float, nullable=True)
    protein_g: Mapped[float | None] = mapped_column(Float, nullable=True)
    carbs_g: Mapped[float | None] = mapped_column(Float, nullable=True)
    fat_g: Mapped[float | None] = mapped_column(Float, nullable=True)
    # "INMU" or "USDA" fallback (spec.md:32) — lets the demo show which source answered
    source: Mapped[str | None] = mapped_column(String, nullable=True)
    source_ref: Mapped[str | None] = mapped_column(String, nullable=True)
    portion_grams: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    derivation: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CatalogIngredient(Base):
    __tablename__ = "catalog_ingredients"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    image: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str | None] = mapped_column(String, nullable=True)
    units: Mapped[list] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), default=list, nullable=False)
    status: Mapped[str] = mapped_column(
        String(18), CheckConstraint(
            "status IN ('active', 'pending_retirement', 'inactive')", name="ck_catalog_ingredients_status",
        ), server_default="active", nullable=False,
    )
    source_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    nutrition_id: Mapped[int | None] = mapped_column(ForeignKey("ingredient_nutrition.id"), nullable=True)
    version: Mapped[int] = mapped_column(
        Integer, CheckConstraint("version >= 1", name="ck_catalog_ingredients_version"),
        server_default="1", nullable=False,
    )


class CatalogIngredientName(Base):
    __tablename__ = "catalog_ingredient_names"

    id: Mapped[int] = mapped_column(primary_key=True)
    ingredient_id: Mapped[int] = mapped_column(ForeignKey("catalog_ingredients.id"), nullable=False)
    name: Mapped[str] = mapped_column(String, nullable=False)
    normalized_name: Mapped[str] = mapped_column(String, nullable=False)

    __table_args__ = (
        UniqueConstraint("ingredient_id", "normalized_name", name="uq_catalog_ingredient_names_per_ingredient"),
        Index("ix_catalog_ingredient_names_normalized", "normalized_name"),
    )


class BaseRecipeIngredientLink(Base):
    __tablename__ = "base_recipe_ingredient_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    base_recipe_id: Mapped[int] = mapped_column(ForeignKey("base_recipes.id"), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    original_name: Mapped[str] = mapped_column(Text, nullable=False)
    amount: Mapped[float | None] = mapped_column(Float, nullable=True)
    unit: Mapped[str | None] = mapped_column(String, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    catalog_ingredient_id: Mapped[int | None] = mapped_column(ForeignKey("catalog_ingredients.id"), nullable=True)
    confirmed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("base_recipe_id", "position", name="uq_base_recipe_ingredient_links_position"),
        CheckConstraint("position >= 0", name="ck_base_recipe_ingredient_links_position"),
        CheckConstraint(
            "(amount IS NULL AND unit IS NULL) OR (amount IS NOT NULL AND unit IS NOT NULL AND amount > 0)",
            name="ck_base_recipe_ingredient_links_amount",
        ),
        Index("ix_base_recipe_ingredient_links_catalog", "catalog_ingredient_id"),
    )


class BaseRecipeDraft(Base):
    __tablename__ = "base_recipe_drafts"

    base_recipe_id: Mapped[int] = mapped_column(ForeignKey("base_recipes.id"), primary_key=True)
    data: Mapped[dict] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), nullable=False)
    base_revision: Mapped[int] = mapped_column(Integer, nullable=False)
    version: Mapped[int] = mapped_column(
        Integer, CheckConstraint("version >= 1", name="ck_base_recipe_drafts_version"),
        server_default="1", nullable=False,
    )


class BaseRecipeRevision(Base):
    __tablename__ = "base_recipe_revisions"

    base_recipe_id: Mapped[int] = mapped_column(ForeignKey("base_recipes.id"), primary_key=True)
    revision: Mapped[int] = mapped_column(
        Integer, CheckConstraint("revision >= 1", name="ck_base_recipe_revisions_revision"), primary_key=True,
    )
    data: Mapped[dict] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), nullable=False)


class IngredientNutritionAlias(Base):
    """Maps many name strings to one ingredient_nutrition row. Needed
    because real INMU Thai_Name values are full comma-descriptor strings
    (e.g. "กุ้งก้ามกราม, สด") that a recipe's "กุ้ง" would never
    exact-match -- lookup.py matches against this table only."""

    __tablename__ = "ingredient_nutrition_aliases"
    __table_args__ = (
        UniqueConstraint("alias", name="uq_ingredient_nutrition_aliases_alias"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    alias: Mapped[str] = mapped_column(String, nullable=False, index=True)
    ingredient_nutrition_id: Mapped[int] = mapped_column(
        ForeignKey("ingredient_nutrition.id"), nullable=False
    )


class RecipeIngredientImage(Base):
    """Name -> local image path lookup for rendering base_recipes ingredient
    lists (backend/database/setup_ingredients.py's old table). Presentation
    data, not nutrition data — kept out of ingredient_nutrition on purpose,
    same reasoning as keeping allergen_edges out of it (see IngredientNode).
    """

    __tablename__ = "recipe_ingredient_images"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    image: Mapped[str] = mapped_column(String, nullable=False)


class IngredientNode(Base):
    """Graph node for the allergen Knowledge Graph (spec.md:33-36).

    Kept separate from ingredient_nutrition: allergen categories (e.g.
    "shellfish") and composite dishes (e.g. "น้ำพริกกะปิ") are valid nodes
    here but have no nutrition macros, so they don't belong in the
    nutrition-lookup table.
    """

    __tablename__ = "ingredient_nodes"
    __table_args__ = (
        CheckConstraint("node_type IN ('ingredient', 'allergen')", name="ck_ingredient_nodes_node_type"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    node_type: Mapped[str] = mapped_column(String, nullable=False)


class AllergenEdge(Base):
    """Edge in the allergen Knowledge Graph — traversed with a recursive
    CTE (spec.md:35), not a flat JSONB tag. Curated data must include
    genuine 2-hop+ chains (spec.md:36), e.g.
    น้ำพริกกะปิ -> กะปิ -> shrimp.
    """

    __tablename__ = "allergen_edges"
    __table_args__ = (
        UniqueConstraint("ingredient_id", "implies_id", name="uq_allergen_edges_pair"),
        CheckConstraint("ingredient_id <> implies_id", name="ck_allergen_edges_no_self_loop"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    ingredient_id: Mapped[int] = mapped_column(ForeignKey("ingredient_nodes.id"), nullable=False)
    implies_id: Mapped[int] = mapped_column(ForeignKey("ingredient_nodes.id"), nullable=False)


class GenerateHistory(Base):
    """Unified history for both base-menu selections and free-form
    generation (source distinguishes them) — avoids a polymorphic FK from
    favorites/ratings pointing at either base_recipes or a generated
    recipe."""

    __tablename__ = "generate_history"
    __table_args__ = (
        CheckConstraint("source IN ('base', 'generated')", name="ck_generate_history_source"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    source: Mapped[str] = mapped_column(String, nullable=False)
    base_recipe_id: Mapped[int | None] = mapped_column(ForeignKey("base_recipes.id"), nullable=True)
    recipe_name: Mapped[str] = mapped_column(String, nullable=False)
    # real Postgres arrays, not JSONB — spec.md:49-50 queries these with unnest().
    # .with_variant(JSON(), "sqlite"): Postgres DDL unchanged; SQLite-backed
    # unit tests can create the table (same pattern as BaseRecipe).
    adjusted_ingredients: Mapped[list[str]] = mapped_column(
        ARRAY(String).with_variant(JSON(), "sqlite"), default=list
    )
    diet_tags: Mapped[list[str]] = mapped_column(
        ARRAY(String).with_variant(JSON(), "sqlite"), default=list
    )
    instructions: Mapped[list] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), default=list)
    nutrition: Mapped[dict] = mapped_column(JSONB().with_variant(JSON(), "sqlite"), default=dict)
    # Full approved generate response, for rendering history detail exactly.
    recipe_data: Mapped[dict] = mapped_column(
        JSONB().with_variant(JSON(), "sqlite"),
        nullable=False,
        default=dict,
        server_default=text("'{}'"),
    )
    # verified dimension (spec.md RAG section) — must pass output_dimensionality=768
    # to embed_content() or this column gets a dimension mismatch on insert
    embedding: Mapped[list[float] | None] = mapped_column(
        Vector(768).with_variant(JSON(), "sqlite"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Favorite(Base):
    __tablename__ = "favorites"
    __table_args__ = (UniqueConstraint("user_id", "generate_history_id", name="uq_favorites_pair"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    generate_history_id: Mapped[int] = mapped_column(ForeignKey("generate_history.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class BaseRecipeFavorite(Base):
    __tablename__ = "base_recipe_favorites"
    __table_args__ = (UniqueConstraint("user_id", "base_recipe_id", name="uq_base_recipe_favorites_pair"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    base_recipe_id: Mapped[int] = mapped_column(ForeignKey("base_recipes.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Rating(Base):
    __tablename__ = "ratings"
    __table_args__ = (
        UniqueConstraint("user_id", "generate_history_id", name="uq_ratings_pair"),
        CheckConstraint("stars BETWEEN 1 AND 5", name="ck_ratings_stars_range"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    generate_history_id: Mapped[int] = mapped_column(ForeignKey("generate_history.id"), nullable=False)
    stars: Mapped[int] = mapped_column(Integer, nullable=False)
    # Allowed values are enforced at the API boundary (main.RatingRequest), not
    # by a DB CHECK, so UI copy changes need no migration.
    tag: Mapped[str | None] = mapped_column(String, nullable=True)
    feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class RefreshToken(Base):
    """Rotating refresh-token store — see
    docs/superpowers/specs/2026-09-08-auth-phase1-cookie-jwt-design.md.
    token_hash is sha256(raw JWT) — the raw token itself is never stored.
    """

    __tablename__ = "refresh_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class PendingRegistration(Base):
    __tablename__ = "pending_registrations"

    # shortcut: expired requests are reused, not purged; add cleanup when retention is defined.

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, nullable=False)
    hashed_password: Mapped[str | None] = mapped_column(String, nullable=True)
    registration_token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    code_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    send_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    window_started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class PasswordResetOtp(Base):
    """One-time-password rows for the forgot-password flow. code_hash is
    HMAC-SHA256(OTP_HMAC_SECRET, code) — not plain SHA-256 — because the
    OTP keyspace (1,000,000 values) is small enough to brute-force offline
    from a leaked hash. ticket_hash is plain SHA-256 of a high-entropy
    token, set once verify-otp succeeds. See
    docs/superpowers/specs/2026-09-12-auth-phase3-otp-reset-design.md.
    """

    __tablename__ = "password_reset_otps"
    __table_args__ = (
        Index(
            "ix_password_reset_otps_active_lookup",
            "user_id",
            "consumed_at",
            "expires_at",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    code_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ticket_hash: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    ticket_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ticket_consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class UserPreference(Base):
    """Persisted onboarding-quiz answers, editable later from Profile.
    See docs/superpowers/specs/2026-09-08-user-preferences-design.md.
    """

    __tablename__ = "user_preferences"

    # PK is user_id itself, not a surrogate id — genuine 1:1 with users,
    # not 1:many, so a separate surrogate id + unique(user_id) would be
    # pure overhead.
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # JSON (dialect-generic), not postgresql.ARRAY like GenerateHistory's
    # list columns — verified ARRAY fails to compile against the SQLite
    # engine this test file (and every other backend test) uses, and
    # nothing ever needs to unnest() into these columns the way
    # GenerateHistory's personalization queries do.
    cuisine_preferences: Mapped[list[str]] = mapped_column(JSON, default=list)
    dietary_restrictions: Mapped[list[str]] = mapped_column(JSON, default=list)
    equipment: Mapped[list[str]] = mapped_column(JSON, default=list)
    cooking_frequency: Mapped[str | None] = mapped_column(String, nullable=True)
    cooking_goals: Mapped[list[str]] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
