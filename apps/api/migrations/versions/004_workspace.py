"""Local projects and dated work items."""
from alembic import op

revision = "004_workspace"
down_revision = "003_library"


def upgrade() -> None:
    op.execute("""
        CREATE TABLE projects (
            id uuid PRIMARY KEY,
            title varchar(120) NOT NULL,
            description varchar(2000) NOT NULL,
            revision integer NOT NULL DEFAULT 0,
            created timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE TABLE work_items (
            id uuid PRIMARY KEY,
            project uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            kind text NOT NULL CHECK (kind IN ('task','milestone','goal')),
            title varchar(120) NOT NULL,
            description varchar(2000) NOT NULL,
            priority text NOT NULL CHECK (priority IN ('high','normal','low')),
            status text NOT NULL CHECK (status IN ('todo','active','done')),
            due date,
            created timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX work_items_project ON work_items(project, created)")


def downgrade() -> None:
    op.drop_table("work_items")
    op.drop_table("projects")
