"""Model-independent project management. Each project is one concurrency boundary."""
from datetime import date
from typing import Literal, Self
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import Connection, text

from history import DB, Revision, local

router = APIRouter(prefix="/api/v1/workspace", dependencies=[Depends(local)])


class Project(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    title: str = Field(min_length=1, max_length=120, pattern=r"^[^\x00-\x1f]+$")
    description: str = Field(default="", max_length=2000, pattern=r"^[^\x00]*$")


class ProjectEdit(Project, Revision):
    pass


class TaskFields(Project):
    priority: Literal["high", "normal", "low"] = "normal"
    due: date | None = None

    @field_validator("due", mode="before")
    @classmethod
    def calendar_day(cls, value: object) -> date | None:
        if value is None:
            return None
        if isinstance(value, str) and len(value) == 10:
            parsed = date.fromisoformat(value)
            if parsed.isoformat() == value:
                return parsed
        raise ValueError("Use YYYY-MM-DD")


class Item(TaskFields, Revision):
    kind: Literal["task", "milestone", "goal"]
    status: Literal["todo", "active", "done"] = "todo"


class ApprovedTasks(Revision):
    tasks: list[TaskFields] = Field(min_length=1, max_length=5)

    @model_validator(mode="after")
    def distinct_tasks(self) -> Self:
        if len({" ".join(task.title.split()).casefold() for task in self.tasks}) != len(self.tasks):
            raise ValueError("Choose distinct task titles.")
        return self


class Entry(Project, Revision):
    kind: Literal["note", "idea", "decision"]
    alternatives: str = Field(default="", max_length=2000, pattern=r"^[^\x00]*$")
    choice: str = Field(default="", max_length=500, pattern=r"^[^\x00]*$")

    @model_validator(mode="after")
    def validate_decision(self) -> Self:
        if self.kind == "decision":
            if not (self.alternatives and self.choice and self.description):
                raise ValueError("Include options, choice and rationale.")
        elif self.alternatives or self.choice:
            raise ValueError("Only decisions have options and a choice.")
        return self


def reserve(conn: Connection, key: UUID, revision: int) -> None:
    result = conn.execute(text("""
        UPDATE projects SET revision=revision+1
        WHERE id=:key AND revision=:rev RETURNING id
    """), {"key": key, "rev": revision})
    if not result.first():
        raise HTTPException(409, "Project changed or was removed. Refresh before editing.")


@router.get("")
def overview(conn: DB) -> list[dict[str, object]]:
    rows = conn.execute(text("""
        SELECT p.id,p.title,p.description,p.revision,
            COALESCE((SELECT json_agg(json_build_object(
                'id',i.id,'title',i.title,'description',i.description,'kind',i.kind,
                'status',i.status,'priority',i.priority,'due',i.due,'updated_at',i.updated_at
            ) ORDER BY i.created,i.id) FROM work_items i WHERE i.project=p.id), '[]'::json) AS items,
            COALESCE((SELECT json_agg(json_build_object(
                'id',e.id,'title',e.title,'description',e.description,'kind',e.kind,
                'alternatives',e.alternatives,'choice',e.choice,'created',e.created
            ) ORDER BY e.created DESC,e.id) FROM project_entries e WHERE e.project=p.id), '[]'::json) AS entries
        FROM projects p ORDER BY p.created DESC,p.id
    """))
    return [dict(row) for row in rows.mappings()]


@router.post("")
def create(body: Project, conn: DB) -> dict[str, UUID]:
    key = uuid4()
    conn.execute(text("""
        INSERT INTO projects(id,title,description) VALUES (:id,:title,:description)
    """), {"id": key, **body.model_dump()})
    return {"id": key}


@router.put("/{key}")
def edit(key: UUID, body: ProjectEdit, conn: DB) -> dict[str, UUID]:
    reserve(conn, key, body.revision)
    conn.execute(text("""
        UPDATE projects SET title=:title,description=:description WHERE id=:id
    """), {"id": key, **body.model_dump()})
    return {"id": key}


@router.delete("/{key}")
def remove(key: UUID, body: Revision, conn: DB) -> dict[str, bool]:
    reserve(conn, key, body.revision)
    conn.execute(text("DELETE FROM projects WHERE id=:key"), {"key": key})
    return {"removed": True}


@router.post("/{key}/entries")
def add_entry(key: UUID, body: Entry, conn: DB) -> dict[str, UUID]:
    reserve(conn, key, body.revision)
    entry = uuid4()
    conn.execute(text("""
        INSERT INTO project_entries(id,project,title,kind,description,alternatives,choice)
        VALUES (:id,:project,:title,:kind,:description,:alternatives,:choice)
    """), {"id": entry, "project": key, **body.model_dump()})
    return {"id": entry}


@router.put("/{key}/entries/{entry}")
def edit_entry(key: UUID, entry: UUID, body: Entry, conn: DB) -> dict[str, UUID]:
    reserve(conn, key, body.revision)
    result = conn.execute(text("""
        UPDATE project_entries SET title=:title,description=:description,kind=:kind,
            alternatives=:alternatives,choice=:choice
        WHERE id=:id AND project=:project RETURNING id
    """), {"id": entry, "project": key, **body.model_dump()})
    if not result.first():
        raise HTTPException(404, "Entry not found in this project.")
    return {"id": entry}


@router.delete("/{key}/entries/{entry}")
def remove_entry(key: UUID, entry: UUID, body: Revision, conn: DB) -> dict[str, bool]:
    reserve(conn, key, body.revision)
    result = conn.execute(text("""
        DELETE FROM project_entries WHERE id=:id AND project=:project RETURNING id
    """), {"id": entry, "project": key})
    if not result.first():
        raise HTTPException(404, "Entry not found in this project.")
    return {"removed": True}


@router.post("/{key}/goals/{goal}/tasks")
def add_goal_tasks(key: UUID, goal: UUID, body: ApprovedTasks, conn: DB) -> dict[str, int]:
    reserve(conn, key, body.revision)
    if not conn.scalar(text("""
        SELECT id FROM work_items WHERE project=:project AND id=:goal
          AND kind='goal' AND status<>'done'
    """), {"project": key, "goal": goal}):
        raise HTTPException(409, "Goal unavailable. Refresh before planning again.")
    conn.execute(text("""
        INSERT INTO work_items(id,project,title,description,kind,priority,status,due)
        VALUES (:id,:project,:title,:description,'task',:priority,'todo',:due)
    """), [{"id": uuid4(), "project": key, **task.model_dump()} for task in body.tasks])
    return {"added": len(body.tasks)}


@router.post("/{key}/items")
def add_item(key: UUID, body: Item, conn: DB) -> dict[str, UUID]:
    reserve(conn, key, body.revision)
    item = uuid4()
    conn.execute(text("""
        INSERT INTO work_items(id,project,title,description,kind,priority,status,due)
        VALUES (:id,:project,:title,:description,:kind,:priority,:status,:due)
    """), {"id": item, "project": key, **body.model_dump()})
    return {"id": item}


@router.put("/{key}/items/{item}")
def edit_item(key: UUID, item: UUID, body: Item, conn: DB) -> dict[str, UUID]:
    reserve(conn, key, body.revision)
    result = conn.execute(text("""
        UPDATE work_items SET title=:title,description=:description,kind=:kind,
            priority=:priority,status=:status,due=:due,updated_at=now()
        WHERE id=:id AND project=:project RETURNING id
    """), {"id": item, "project": key, **body.model_dump()})
    if not result.first():
        raise HTTPException(404, "Item not found in this project.")
    return {"id": item}


@router.delete("/{key}/items/{item}")
def remove_item(key: UUID, item: UUID, body: Revision, conn: DB) -> dict[str, bool]:
    reserve(conn, key, body.revision)
    result = conn.execute(text("""
        DELETE FROM work_items WHERE id=:id AND project=:project RETURNING id
    """), {"id": item, "project": key})
    if not result.first():
        raise HTTPException(404, "Item not found in this project.")
    return {"removed": True}
