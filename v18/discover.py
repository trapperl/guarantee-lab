"""Build reproducible review packets from two trees. No imports from either tree."""
import ast
import difflib
import hashlib
import json
import os
import re
from pathlib import Path

SUFFIXES = {".py", ".pyi", ".txt", ".rst", ".md", ".toml", ".json"}
IGNORE = {".git", "__pycache__", ".venv", "venv", "node_modules", ".tox", ".nox", ".pytest_cache"}
MAX_FILE = 1 << 20


def require(ok, message):
    if not ok:
        raise ValueError(message)


def dump(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(dump(value).encode()).hexdigest()


def eligible(name):
    p = Path(name)
    return p.suffix.lower() in SUFFIXES and not IGNORE.intersection(p.parts[:-1])


def fail(error):
    raise error


class Tree:
    def __init__(self, root):
        self.root = Path(root).resolve(strict=True)
        require(self.root.is_dir(), "Expected a directory")
        self.files, self.hashes = {}, {}
        total = 0
        for folder, dirs, names in os.walk(self.root, onerror=fail):
            base = Path(folder)
            dirs[:] = sorted(set(dirs) - IGNORE)
            for d in dirs:
                require(not (base/d).is_symlink(), "Linked folders are unsupported")
            for name in sorted(names):
                file = base/name
                rel = file.relative_to(self.root).as_posix()
                if not eligible(rel):
                    continue
                require(not file.is_symlink() and file.is_file(), f"Expected regular file: {rel}")
                with file.open("rb") as f:
                    raw = f.read(MAX_FILE + 1)
                total += len(raw)
                require(len(raw) <= MAX_FILE, f"File exceeds 1 MiB: {rel}")
                require(total <= 32*MAX_FILE and len(self.files) < 4000, "Tree exceeds review limits")
                self.hashes[rel] = hashlib.sha256(raw).hexdigest()
                self.files[rel] = raw.decode("utf-8-sig").splitlines()
        require(self.files, "No eligible files")
        self.pin = digest(self.hashes)


def family(path):
    pp = Path(path)
    if ("tests" in pp.parts or "test" in pp.parts or pp.name.startswith("test_")
            or pp.stem.endswith("_test")):
        return "test"
    return "code" if pp.suffix in {".py", ".pyi"} else "docs"


class Review:
    def __init__(self, before, after, intent):
        require(isinstance(intent, str) and 0 < len(intent.strip()) <= 2000, "Missing or long intent")
        self.trees = {"before": Tree(before), "after": Tree(after)}
        a, b = self.trees.values()
        self.intent = intent
        self.identity = {s: t.pin for s, t in self.trees.items()}
        self.pin = digest(["v0.18", intent, self.identity])
        self.paths = sorted(p for p in a.files.keys() | b.files.keys()
                            if a.hashes.get(p) != b.hashes.get(p))

    def excerpt(self, side, path, start, end):
        require(isinstance(side, str) and side in self.trees, "Unknown revision")
        t = self.trees[side]
        require(isinstance(path, str) and path in t.files, "Path outside snapshot")
        lines = t.files[path]
        require(type(start) is type(end) is int and 1 <= start <= end <= len(lines)
                and end-start < 80, "Expected 1 to 80 existing lines")
        return dict(side=side, path=path, start=start, end=end, kind=family(path),
                    lines=lines[start-1:end], sha256=t.hashes[path])

    def search(self, term, limit=30):
        require(isinstance(term, str) and 0 < len(term) <= 160, "Invalid search term")
        matches = []
        count = 0
        for side, tree in self.trees.items():
            for path, lines in tree.files.items():
                if side == "after" and self.trees["before"].hashes.get(path) == tree.hashes[path]:
                    continue
                for number, line in enumerate(lines, 1):
                    if term.casefold() in line.casefold():
                        count += 1
                        if len(matches) < limit:
                            matches.append(dict(side=side, path=path, line=number,
                                                kind=family(path), text=line[:300]))
        return dict(total=count, matches=matches, truncated=count > len(matches))

    def brief(self):
        before, after = (t.files for t in self.trees.values())
        patches, names, incomplete = [], set(), []
        for path in self.paths[:30]:
            old, new = before.get(path, []), after.get(path, [])
            # Bound diff cost on generated files. The full text remains searchable.
            if max(len(old), len(new)) > 20000:
                incomplete.append(path)
                continue
            edits = [op for op in difflib.SequenceMatcher(None, old, new).get_opcodes()
                     if op[0] != "equal"]
            hunks = []
            for _, i, j, k, m in edits[:15]:
                hunks.append({"before": [i+1, [s[:300] for s in old[i:min(i+12, j)]]],
                              "after": [k+1, [s[:300] for s in new[k:min(k+12, m)]]],
                              "lengths": [j-i, m-k]})
            symbols = set()
            if path.endswith((".py", ".pyi")) and family(path) == "code":
                for lines, offset in ((old, 1), (new, 3)):
                    try:
                        nodes = ast.walk(ast.parse("\n".join(lines)))
                        for node in nodes:
                            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                                if any(e[offset] < node.end_lineno and e[offset+1] >= node.lineno
                                       and e[offset] < e[offset+1] for e in edits):
                                    symbols.add(node.name)
                    except (ValueError, SyntaxError, RecursionError):
                        incomplete.append(path)
                names.update(symbols)
            patches.append(dict(path=path, symbols=sorted(symbols), hunks=hunks, total=len(edits)))
        leads = []
        if names:
            pattern = re.compile(r"\b(?:" + "|".join(map(re.escape, sorted(names)[:60])) + r")\b")
            # Balance evidence families so a long source file cannot hide all the tests.
            seen = set()
            for path in sorted(before, key=lambda p: (p in self.paths, p)):
                kind = family(path)
                for i, line in enumerate(before[path], 1):
                    found = pattern.search(line)
                    if found and (found[0], kind) not in seen:
                        seen.add((found[0], kind))
                        leads.append(dict(side="before", path=path, line=i, kind=kind,
                                          symbol=found[0], text=line[:240]))
        return dict(pin=self.pin, trees=self.identity, intent=self.intent,
                    files={s: len(t.files) for s, t in self.trees.items()},
                    changed=self.paths, patches=patches, omitted_or_unparsed=sorted(set(incomplete+self.paths[30:])),
                    leads=leads[:45], total_leads=len(leads),
                    limits="Partial diff and lexical leads. Search and inspect the pinned trees for context.")
