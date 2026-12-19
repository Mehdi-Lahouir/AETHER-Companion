"""Explicitly saved document snapshots and optional vectors."""
from alembic import op

revision = "003_library"
down_revision = "002_memory"


def upgrade() -> None:
    op.execute("""
        CREATE TABLE library_documents (
            id uuid PRIMARY KEY,
            name varchar(255) NOT NULL,
            saved timestamptz NOT NULL DEFAULT now(),
            encoder text
        )
    """)
    op.execute("CREATE UNIQUE INDEX library_name ON library_documents (lower(name))")
    op.execute("""
        CREATE TABLE library_passages (
            document uuid REFERENCES library_documents(id) ON DELETE CASCADE,
            part smallint NOT NULL,
            excerpt varchar(600) NOT NULL,
            embedding vector(1024),
            PRIMARY KEY(document,part)
        )
    """)


def downgrade() -> None:
    op.drop_table("library_passages")
    op.drop_table("library_documents")
