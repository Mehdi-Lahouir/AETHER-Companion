"""References to reviewed workspace context, never a copy of the source text."""
from alembic import op

revision = "006_chat_projects"
down_revision = "005_project_journal"


def upgrade() -> None:
    op.execute("""
        CREATE TABLE chat_projects (
            conversation uuid PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
            project uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            document uuid REFERENCES library_documents(id) ON DELETE CASCADE,
            selection jsonb NOT NULL
        )
    """)
    op.execute("CREATE INDEX chat_projects_project ON chat_projects(project)")
    op.execute("CREATE INDEX chat_projects_document ON chat_projects(document)")


def downgrade() -> None:
    op.drop_table("chat_projects")
