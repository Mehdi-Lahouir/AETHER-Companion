"""Resolve a bounded, reviewed set of references inside a short transaction."""
import json
from typing import Self
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import Connection, text


class Selection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    project: UUID
    revision: int = Field(strict=True, ge=0)
    description: bool = Field(default=False, strict=True)
    items: list[UUID] = Field(default_factory=list, max_length=6)
    entries: list[UUID] = Field(default_factory=list, max_length=3)
    document: UUID | None = None
    part: int = Field(default=1, strict=True, ge=1, le=67)

    @model_validator(mode="after")
    def unique(self) -> Self:
        if len(set(self.items)) != len(self.items) or len(set(self.entries)) != len(self.entries):
            raise ValueError("Duplicate reference")
        return self


def resolve(conn: Connection, link: Selection) -> str:
    stale = HTTPException(409, "Project or source changed. Review project context again.")
    project = conn.execute(text("""
        SELECT title,description FROM projects WHERE id=:key AND revision=:rev FOR SHARE
    """), {"key": link.project, "rev": link.revision}).mappings().one_or_none()
    if project is None:
        raise stale
    data: dict[str, object] = {"project": project["title"]}
    if link.description:
        data["description"] = project["description"][:600]
    if link.items:
        items = conn.execute(text("""
            SELECT id,kind,title,status,priority,due,left(description,240) AS description
            FROM work_items WHERE project=:key AND id=ANY(CAST(:ids AS uuid[]))
        """), {"key": link.project, "ids": link.items}).mappings()
        by_id = {row["id"]: {k: v for k, v in row.items() if k != "id"} for row in items}
        if len(by_id) != len(link.items):
            raise stale
        data["items"] = [by_id[key] for key in link.items]
    if link.entries:
        entries = conn.execute(text("""
            SELECT id,kind,title,left(description,400) AS description,
                left(alternatives,200) AS alternatives,left(choice,200) AS choice
            FROM project_entries WHERE project=:key AND id=ANY(CAST(:ids AS uuid[]))
        """), {"key": link.project, "ids": link.entries}).mappings()
        notes = {row["id"]: {k: v for k, v in row.items() if k != "id" and v} for row in entries}
        if len(notes) != len(link.entries):
            raise stale
        data["journal"] = [notes[key] for key in link.entries]
    if link.document:
        passage = conn.execute(text("""
            SELECT d.name,p.part,p.excerpt FROM library_documents d
            JOIN library_passages p ON p.document=d.id WHERE d.id=:doc AND p.part=:part FOR SHARE
        """), {"doc": link.document, "part": link.part}).mappings().one_or_none()
        if passage is None:
            raise stale
        data["document"] = dict(passage)
    result = json.dumps(data, ensure_ascii=False, default=str)
    if len(result.encode()) > 3200:
        raise HTTPException(422, "Context exceeds 3,200 bytes. Select fewer sources.")
    return result


def attach(conn: Connection, key: UUID, link: Selection | None) -> None:
    if link is not None:
        resolve(conn, link)
    conn.execute(text("DELETE FROM chat_projects WHERE conversation=:key"), {"key": key})
    if link is not None:
        conn.execute(text("""
            INSERT INTO chat_projects(conversation,project,document,selection)
            VALUES (:key,:project,:doc,CAST(:selection AS jsonb))
        """), {"key": key, "project": link.project, "doc": link.document,
               "selection": link.model_dump_json()})
