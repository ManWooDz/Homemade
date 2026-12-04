"""Add recipe issue reports and their in-app result notifications."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "h5c6d7e8f9a0"
down_revision = "g4b5c6d7e8f9"
branch_labels = None
depends_on = None

JSON_DATA = JSONB().with_variant(sa.JSON(), "sqlite")


def upgrade():
    op.create_table(
        "recipe_reports",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("reporter_id", sa.Integer, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("client_report_id", sa.String(36), nullable=False),
        sa.Column("request_digest", sa.String(64), nullable=False),
        sa.Column("source", sa.String(16), nullable=False),
        sa.Column("source_id", sa.Integer, nullable=True),
        sa.Column("source_revision", sa.Integer, nullable=True),
        sa.Column("snapshot_origin", sa.String(20), nullable=False),
        sa.Column("recipe_name", sa.String(300), nullable=False),
        sa.Column("recipe_snapshot", JSON_DATA, nullable=False),
        sa.Column("displayed_snapshot", JSON_DATA, nullable=True),
        sa.Column("category", sa.String(16), nullable=False),
        sa.Column("description", sa.String(2000), nullable=False),
        sa.Column("status", sa.String(12), server_default="received", nullable=False),
        sa.Column("outcome", sa.String(12), nullable=True),
        sa.Column("public_message", sa.String(1000), nullable=True),
        sa.Column("internal_note", sa.String(1000), nullable=True),
        sa.Column("reviewer_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("version", sa.Integer, server_default="1", nullable=False),
        sa.UniqueConstraint("reporter_id", "client_report_id", name="uq_recipe_reports_client_request"),
        sa.CheckConstraint(
            "(source = 'base_recipe' AND source_id IS NOT NULL AND source_revision IS NOT NULL "
            "AND source_id > 0 AND source_revision > 0 AND snapshot_origin = 'base_revision') OR "
            "(source = 'generated_recipe' AND source_revision IS NULL AND "
            "((source_id IS NOT NULL AND source_id > 0 AND snapshot_origin = 'generated_history') OR "
            "(source_id IS NULL AND snapshot_origin = 'user_snapshot')))",
            name="ck_recipe_reports_source",
        ),
        sa.CheckConstraint("category IN ('ingredients','amount','instructions','nutrition','other')",
                           name="ck_recipe_reports_category"),
        sa.CheckConstraint(
            "(status IN ('received','reviewing') AND outcome IS NULL AND public_message IS NULL) OR "
            "(status = 'closed' AND outcome IS NOT NULL AND outcome IN ('fixed','escalated','no_issue') "
            "AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL)",
            name="ck_recipe_reports_review",
        ),
        sa.CheckConstraint("version > 0", name="ck_recipe_reports_version"),
    )
    op.create_index("ix_recipe_reports_queue", "recipe_reports", ["status", "source", "id"])
    with op.batch_alter_table("notifications", table_kwargs={"sqlite_autoincrement": True}) as batch:
        batch.drop_constraint("ck_notifications_kind", type_="check")
        batch.drop_constraint("ck_notifications_target", type_="check")
        batch.create_check_constraint("ck_notifications_kind",
                                      "kind IN ('expiry_near','expiry_today','expiry_passed','recipe_history_saved',"
                                      "'recipe_favorite_added','recipe_report_result')")
        batch.create_check_constraint("ck_notifications_target",
                                      "target_type IN ('ingredient','history','base_recipe','recipe_report') AND target_id > 0")


def downgrade():
    raise RuntimeError("Removing recipe reports or their notifications requires reviewed recovery")
