"""Project notes, ideas and decisions are independent of task progress."""
from alembic import op

revision = "005_project_journal"
down_revision = "004_workspace"


def upgrade() -> None:
    op.execute("""
        CREATE TABLE project_entries (
            id uuid PRIMARY KEY,
            project uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            kind text NOT NULL CHECK (kind IN ('note','idea','decision')),
            title varchar(120) NOT NULL,
            description varchar(2000) NOT NULL,
            alternatives varchar(2000) NOT NULL,
            choice varchar(500) NOT NULL,
            created timestamptz NOT NULL DEFAULT now(),
            CHECK (CASE WHEN kind='decision' THEN
                alternatives<>'' AND choice<>'' AND description<>''
                ELSE alternatives='' AND choice='' END)
        )
    """)
    op.execute("CREATE INDEX project_entries_project ON project_entries(project, created)")


def downgrade() -> None:
    op.drop_table("project_entries")
