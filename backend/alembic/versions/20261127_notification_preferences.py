"""Store notification preferences per account without backfilling existing users."""
from alembic import op
import sqlalchemy as sa

revision = "d1e2f3a4b5c6"
down_revision = "c0d1e2f3a4b5"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "notification_preferences",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), primary_key=True, autoincrement=False),
        sa.Column("expiry_enabled", sa.Boolean(), nullable=False),
        sa.Column("history_saved_enabled", sa.Boolean(), nullable=False),
        sa.Column("favorite_added_enabled", sa.Boolean(), nullable=False),
        sa.Column("expiry_lead_days", sa.Integer(), nullable=False),
        sa.CheckConstraint("expiry_lead_days BETWEEN 0 AND 30", name="ck_notification_preferences_lead_days"),
    )


def downgrade():
    raise RuntimeError("Notification preferences downgrade discards settings; use separately reviewed recovery")
