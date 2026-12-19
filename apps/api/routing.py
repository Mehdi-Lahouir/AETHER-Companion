"""Choose one local chat role and model per turn. No role grants tool access."""
import os
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict

from history import Mode

Preference = Literal["auto", "general", "coding", "reasoning"]
Role = Literal["assistant", "planner", "critic", "strategist", "writer", "coder", "analyst"]
DEFAULT = os.getenv("MODEL", "qwen3:4b")
CODER = os.getenv("CODING_MODEL", "qwen2.5-coder:3b")
ADVANCED = os.getenv("REASONING_MODEL", "")
ROLES: dict[Mode, Role] = {
    "think": "assistant", "plan": "planner", "challenge": "critic",
    "decide": "strategist", "create": "writer",
}
CODE = re.compile(
    r"'''|```|\b(?:traceback|syntaxerror|typeerror|npm (?:run|install)|pip install|"
    r"dockerfile|sql query|stack trace|unit tests?)\b|"
    r"\b(?:write|implement|fix|debug|refactor|review|explain|generate|build|optimize|"
    r"écris|corrige|explique|débogue)\b[^\n]{0,100}\b(?:python|typescript|javascript|rust|java|"
    r"golang|sql|css|html|code|function|fonction|script|regex|api endpoint)\b",
    re.IGNORECASE,
)
DEEP = re.compile(r"\b(?:in[- ]depth analysis|analy[sz]e in depth|reason carefully|rigorous proof|"
                  r"analyse approfondie|raisonne en détail)\b", re.IGNORECASE)


class Route(BaseModel):
    model_config = ConfigDict(frozen=True)
    role: Role
    model: str
    reason: str
    fallback: bool = False


def choose(prompt: str, mode: Mode, preference: Preference, profile: str, headroom: int) -> Route:
    base = ROLES[mode]
    if preference == "general":
        return Route(role=base, model=DEFAULT, reason="Default model selected")
    coding = preference == "coding" or (preference == "auto" and CODE.search(prompt) is not None)
    deep = preference == "reasoning" or (preference == "auto" and DEEP.search(prompt) is not None)
    if not coding and not deep:
        return Route(role=base, model=DEFAULT, reason="Selected thinking mode")
    role: Role = "coder" if coding else "analyst"
    target = CODER if coding else ADVANCED
    reason = ""
    if not target:
        reason = "Specialist model not configured"
    elif profile == "eco":
        reason = "Eco uses the default model"
    elif not coding and profile != "performance":
        reason = "Advanced reasoning requires Performance mode"
    elif headroom < (512 if coding else 2048):
        reason = "Insufficient free memory above the governor minimum"
    if reason:
        return Route(role=role, model=DEFAULT, reason=reason, fallback=True)
    return Route(role=role, model=target, reason="Requested specialist" if preference != "auto"
                 else "Coding request" if coding else "Detailed analysis requested")
