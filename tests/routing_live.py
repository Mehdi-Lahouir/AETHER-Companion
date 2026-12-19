"""Check model dispatch using disposable prompts and the live Docker stack."""
import ast
import json

import httpx

client = httpx.Client(base_url="http://127.0.0.1:8000", timeout=260,
                      headers={"X-Aether": "local"}, trust_env=False)
status = client.get("/api/status").raise_for_status().json()
coder = status["specialists"]["coding"]
assert coder["installed"], "Provision the configured coding model first"
assert status["metrics"]["mode"] != "eco", "Eco intentionally disables specialist models"


def check(prompt, preference, expected):
    request = {"messages": [{"role": "user", "content": prompt}], "preference": preference}
    response = client.post("/api/chat", json=request).raise_for_status()
    events = [json.loads(line) for line in response.text.splitlines()]
    route = events[0]["route"]
    assert route["model"] == expected and not route["fallback"], route
    assert events[-1].get("done"), events[-1]
    result = "".join(e.get("delta", "") for e in events).strip()
    assert result
    print(route["role"], route["model"], route["reason"], len(result), "characters")
    return result


code = check("Write a Python function named add that returns the sum of two numbers. Code only.",
             "auto", coder["model"])
# Chat may wrap the entire function in a single syntax-highlighted block.
lines = code.splitlines()
if lines[0].lower() in {"```python", "```py", "```"} and lines[-1] == "```":
    code = "\n".join(lines[1:-1])
tree = ast.parse(code)
assert len(tree.body) == 1 and isinstance(tree.body[0], ast.FunctionDef)
assert tree.body[0].name == "add"
assert any(isinstance(node, ast.Add) for node in ast.walk(tree))
check("What is 2 + 2? Reply with only the digit.", "general", status["model"])
print("Automatic coding and default chat generation passed.")
