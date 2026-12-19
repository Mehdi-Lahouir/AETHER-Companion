"""Start tracking edits without guessing when existing goals last changed."""
from alembic import op

revision = "007_item_activity"
down_revision = "006_chat_projects"


def upgrade() -> None:
    op.execute("ALTER TABLE work_items ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now()")


def downgrade() -> None:
    op.execute("ALTER TABLE work_items DROP COLUMN updated_at")
