"""Record the basis and review evidence for a base recipe's serving count."""
from alembic import op
import sqlalchemy as sa

revision = "fd824c6f719a"
down_revision = "i6d7e8f9a0b1"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("base_recipes", sa.Column("servings_basis", sa.String(24), nullable=True))
    op.add_column("base_recipes", sa.Column("servings_evidence", sa.Text(), nullable=True))


def downgrade():
    op.drop_column("base_recipes", "servings_evidence")
    op.drop_column("base_recipes", "servings_basis")
