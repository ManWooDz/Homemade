"""Track account status, session invalidation and administrator decisions."""
from alembic import op
import sqlalchemy as sa

revision = "f3a4b5c6d7e8"
down_revision = "e2f3a4b5c6d7"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column(
        "account_status", sa.String(9),
        sa.CheckConstraint("account_status IN ('active', 'suspended')", name="ck_users_account_status"),
        server_default="active", nullable=False,
    ))
    op.add_column("users", sa.Column(
        "session_version", sa.Integer(),
        sa.CheckConstraint("session_version >= 0", name="ck_users_session_version"),
        server_default="0", nullable=False,
    ))
    op.create_table(
        "account_status_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("target_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("actor_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("previous_status", sa.String(9), nullable=False),
        sa.Column("new_status", sa.String(9), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "(previous_status = 'active' AND new_status = 'suspended') OR "
            "(previous_status = 'suspended' AND new_status = 'active')", name="ck_account_event_transition",
        ),
        sa.CheckConstraint("length(trim(reason)) BETWEEN 1 AND 500", name="ck_account_event_reason"),
    )
    op.create_index("ix_account_status_events_target_id", "account_status_events", ["target_user_id", "id"])


def downgrade():
    raise RuntimeError("Removing account state or audit history requires separately reviewed recovery")
