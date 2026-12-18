"""Reviewable local memories and a replaceable embedding cache."""
from alembic import op

revision = "002_memory"
down_revision = "001_history"


def upgrade() -> None:
    op.execute("""
        CREATE TABLE memory_settings (
            singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
            policy text NOT NULL CHECK (policy IN ('strict','manual','balanced'))
        )
    """)
    op.execute("INSERT INTO memory_settings(policy) VALUES ('strict')")
    op.execute("""
        CREATE TABLE memories (
            id uuid PRIMARY KEY,
            content varchar(400) NOT NULL,
            category text NOT NULL,
            source_id uuid REFERENCES conversations(id) ON DELETE CASCADE,
            confidence real NOT NULL,
            approved boolean NOT NULL,
            pinned boolean NOT NULL DEFAULT false,
            created_at timestamptz NOT NULL DEFAULT now(),
            expires_at timestamptz,
            revision integer NOT NULL DEFAULT 1,
            embedding vector(1024),
            encoder text
        )
    """)
    op.execute("CREATE UNIQUE INDEX memory_content ON memories (lower(content))")
    op.execute("""
        CREATE TABLE memory_versions (
            memory_id uuid REFERENCES memories(id) ON DELETE CASCADE,
            revision integer NOT NULL,
            content text NOT NULL,
            changed_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY(memory_id, revision)
        )
    """)


def downgrade() -> None:
    op.drop_table("memory_versions")
    op.drop_table("memories")
    op.drop_table("memory_settings")
