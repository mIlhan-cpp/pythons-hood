"""Read one JSON request. Compile the buffer without importing or running it."""
import dis
import json
import sys
import types


def find_scope(root, line, name):
    if not name:
        return root
    pending = [root]
    matches = []
    while pending:
        obj = pending.pop()
        if obj.co_firstlineno == line and obj.co_name == name:
            matches.append(obj)
        pending.extend(c for c in obj.co_consts if isinstance(c, types.CodeType))
    if len(matches) != 1:
        raise ValueError("Unable to identify one compiled function.")
    return matches[0]


def instructions(request):
    root = compile(request["source"], "<editor>", "exec", dont_inherit=True, optimize=0)
    scope = find_scope(root, request["line"], request["name"])
    rows = []
    line = scope.co_firstlineno
    for op in dis.get_instructions(scope):
        # starts_line became a boolean in 3.13.
        if sys.version_info >= (3, 13):
            line = op.line_number
        elif op.starts_line is not None:
            line = op.starts_line
        if not line or not request["start"] <= line <= request["end"]:
            continue
        if len(rows) == 80:
            break
        arg = op.argrepr
        if isinstance(op.argval, types.CodeType):
            arg = op.argval.co_name
        rows.append([line, op.offset, op.opname, arg[:80]])
    return dict(version=sys.version.split()[0], scope=scope.co_name,
                rows=rows, limited=len(rows) == 80)


if __name__ == "__main__":
    try:
        if sys.implementation.name != "cpython" or sys.version_info < (3, 9):
            raise ValueError("Choose CPython 3.9 or newer.")
        result = instructions(json.load(sys.stdin.buffer))
    except SyntaxError as error:
        result = dict(error="Cannot compile line %s. Check syntax and Python version." % error.lineno)
    except (ValueError, RecursionError) as error:
        result = dict(error=str(error))
    print(json.dumps(result))
