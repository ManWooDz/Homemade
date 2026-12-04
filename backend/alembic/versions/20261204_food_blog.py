"""Add Food Blog drafts, publications, image storage and Home ordering."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "i6d7e8f9a0b1"
down_revision = "h5c6d7e8f9a0"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "food_blog_categories",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("name_key", sa.String(), unique=True, nullable=False),
        sa.Column("version", sa.Integer, server_default="1", nullable=False),
    )
    op.create_table(
        "food_blog_images",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("content", sa.LargeBinary, nullable=False),
        sa.CheckConstraint("length(content) BETWEEN 1 AND 2097152", name="ck_food_blog_image_size"),
    )
    op.create_table(
        "food_blog_articles",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("status", sa.String(9), server_default="draft", nullable=False),
        sa.Column("version", sa.Integer, server_default="1", nullable=False),
        sa.Column("draft_version", sa.Integer, server_default="1", nullable=False),
        sa.Column("draft_title", sa.String(160), nullable=False),
        sa.Column("draft_body", sa.Text, server_default="", nullable=False),
        sa.Column("draft_category_id", sa.Integer, sa.ForeignKey("food_blog_categories.id")),
        sa.Column("draft_cover_id", sa.Integer, sa.ForeignKey("food_blog_images.id")),
        sa.Column("draft_banner_id", sa.Integer, sa.ForeignKey("food_blog_images.id")),
        sa.Column("published_title", sa.String(160)),
        sa.Column("published_body", sa.Text),
        sa.Column("published_category_id", sa.Integer, sa.ForeignKey("food_blog_categories.id")),
        sa.Column("published_cover_id", sa.Integer, sa.ForeignKey("food_blog_images.id")),
        sa.Column("published_banner_id", sa.Integer, sa.ForeignKey("food_blog_images.id")),
        sa.Column("published_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "(status = 'draft' AND published_at IS NULL) OR "
            "(status IN ('published','hidden') AND published_at IS NOT NULL AND published_title IS NOT NULL "
            "AND published_body IS NOT NULL AND published_category_id IS NOT NULL)",
            name="ck_food_blog_articles_publication",
        ),
        sa.CheckConstraint("version > 0 AND draft_version > 0", name="ck_food_blog_articles_versions"),
    )
    op.create_index("ix_food_blog_articles_published", "food_blog_articles", ["status", "published_at", "id"])
    op.create_table(
        "food_blog_home",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=False),
        sa.Column("version", sa.Integer, server_default="1", nullable=False),
        sa.Column("article_ids", JSONB().with_variant(sa.JSON(), "sqlite"), nullable=False),
        sa.CheckConstraint("id = 1", name="ck_food_blog_home_single_row"),
    )
    op.execute("INSERT INTO food_blog_home (id, version, article_ids) VALUES (1, 1, '[]')")


def downgrade():
    raise RuntimeError("Removing Food Blog tables would discard articles. Preserve the database before rolling back.")
