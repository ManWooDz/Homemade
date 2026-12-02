"""Store an optional Bangkok-local expiry time alongside the expiry date."""
from alembic import op
import sqlalchemy as sa

revision = "e2f3a4b5c6d7"
down_revision = "d1e2f3a4b5c6"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("user_ingredients", sa.Column(
        "expiry_time", sa.Time(),
        sa.CheckConstraint("expiry_time IS NULL OR expiry_date IS NOT NULL",
                           name="ck_user_ingredients_expiry_time_date"),
        nullable=True,
    ))


def downgrade():
    raise RuntimeError("Removing expiry_time discards recorded times; use separately reviewed recovery")
