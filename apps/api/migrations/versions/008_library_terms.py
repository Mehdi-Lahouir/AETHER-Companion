"""Compute searchable passage terms at write time, including existing snapshots."""
from alembic import op

revision = "008_library_terms"
down_revision = "007_item_activity"


def upgrade() -> None:
    op.execute("""
        ALTER TABLE library_passages ADD COLUMN search_words text[]
        GENERATED ALWAYS AS (
            tsvector_to_array(to_tsvector('english'::regconfig,
                regexp_replace(normalize(lower(excerpt), NFD), '[\u0300-\u036f]', '', 'g')))
        ) STORED
    """)


def downgrade() -> None:
    op.execute("ALTER TABLE library_passages DROP COLUMN search_words")
