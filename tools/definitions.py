"""Collect reference locations from local source, without importing the package."""
import ast
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
files = {}
lines = 0
for file in sorted(root.rglob("*.py")):
    relative = file.relative_to(root)
    if "tests" in relative.parts:
        continue
    source = file.read_text(encoding="utf-8")
    lines += source.count("\n")
    definitions = []
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        if any(isinstance(d, ast.Name) and d.id == "overload" for d in node.decorator_list):
            continue
        if isinstance(node.body[-1], ast.Expr) and isinstance(node.body[-1].value, ast.Constant) and node.body[-1].value.value is Ellipsis:
            continue
        doc = ast.get_docstring(node) or ""
        definitions.append([node.lineno, node.name, doc.split("\n")[0][:100]])
    files[str(relative)] = definitions
print(json.dumps(dict(lines=lines,files=files)))
