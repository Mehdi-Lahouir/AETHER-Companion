"""Store completed conversation turns."""
from alembic import op

revision = "001_history"
down_revision = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE conversations (
            id uuid PRIMARY KEY,
            title varchar(100) NOT NULL,
            revision integer NOT NULL CHECK (revision > 0),
            updated_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE TABLE messages (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            role text NOT NULL CHECK (role IN ('user','assistant')),
            content text NOT NULL,
            mode text NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX messages_by_chat ON messages (conversation_id,id)")


def downgrade() -> None:
    op.drop_table("messages")
    op.drop_table("conversations")
