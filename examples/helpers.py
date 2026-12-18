from pathlib import Path


def read_names(path: Path) -> list[str]:
    return path.read_text(encoding="utf-8").splitlines()
