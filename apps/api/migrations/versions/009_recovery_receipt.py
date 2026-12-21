"""Keep a restore timestamp local to the destination database."""
from alembic import op

revision = "009_recovery_receipt"
down_revision = "008_library_terms"


def upgrade() -> None:
    op.execute("""
        CREATE TABLE recovery_receipt (
            singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
            restored_at timestamptz NOT NULL DEFAULT clock_timestamp()
        )
    """)


def downgrade() -> None:
    op.execute("DROP TABLE recovery_receipt")
