from datetime import date

import pytest
from pydantic import ValidationError

from workspace import Entry, Item, Project, ProjectEdit


def test_decision_fields():
    fields = {"title": "Storage", "revision": 0, "kind": "decision",
              "description": "Already runs locally", "alternatives": "Postgres or SQLite", "choice": "Postgres"}
    assert Entry.model_validate(fields).choice == "Postgres"
    for key in ["description", "alternatives", "choice"]:
        with pytest.raises(ValidationError):
            Entry.model_validate(fields | {key: " "})
    with pytest.raises(ValidationError):
        Entry.model_validate(fields | {"kind": "note"})


def test_workspace_fields():
    assert Project(title="  new  ").title == "new"
    assert ProjectEdit(title="  changed ", revision=3).title == "changed"
    task = Item(title="A", kind="task", revision=0, due="2028-02-29")
    assert task.due == date(2028, 2, 29)
    assert task.status == "todo" and task.priority == "normal"


@pytest.mark.parametrize("change", [
    {"title": " "}, {"title": "a"*121}, {"description": "x"*2001}, {"status": "someday"},
    {"priority": "urgent"}, {"kind": "script"}, {"due": "2027-02-29"}, {"due": "20280101"},
    {"due": 0}, {"due": "2027-02-01T10:00:00Z"}, {"revision": -1}, {"revision": True},
    {"project": "another"}, {"description": "a\x00b"},
])
def test_workspace_validation(change):
    with pytest.raises(ValidationError):
        Item.model_validate({"title": "test", "kind": "task", "revision": 0} | change)
