"""Static navigation uses only the selected snapshot, including unchanged files."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from discover import Review
from navigation import definitions, files, grep


class NavigationTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.marker = Path(tmp.name) / "imported"
        self.roots = [Path(tmp.name) / side for side in ("before", "after")]
        self.add("src/pkg/__init__.py", f"open({str(self.marker)!r}, 'w').close()\n"
                                      "def book(n): return n\n")
        self.add("src/pkg/rules.py", "def old(n): return n\n", "def new(n): return n\n")
        self.add("docs/guide.md", "Straße [a.*] [a.*]\nA second line\n")
        self.add("gone.txt", "removed\n", None)

    def add(self, path, before, after=...):
        for root, source in zip(self.roots, [before, before if after is ... else after]):
            if source is not None:
                file = root / path
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(source, encoding="utf-8")

    def review(self):
        return Review(*self.roots, "Rename old to new")

    def test_files_filter_and_snapshot_identity(self):
        self.add("empty.md", "")
        self.add(".git/hidden.py", "secret")
        review = self.review()
        self.assertEqual([r["path"] for r in files(review)["rows"]],
                         ["docs/guide.md", "empty.md", "src/pkg/__init__.py", "src/pkg/rules.py"])
        init, rules = files(review, query="PKG/")["rows"]
        self.assertFalse(init["changed"])
        self.assertEqual(init["lines"], 2)
        self.assertEqual(init["sha256"], review.trees["after"].hashes[init["path"]])
        self.assertTrue(rules["changed"])
        self.assertEqual(files(review, "before", "gone")["total"], 1)
        self.assertEqual(files(review, "after", "gone")["total"], 0)
        self.assertEqual(files(review, query="empty")["rows"][0]["lines"], 0)

    def test_literal_search_and_unicode_columns(self):
        self.add("more.txt", "x" * 1000 + "[A.*]" + "y" * 400)
        review = self.review()
        first, last = grep(review, "[A.*]")["rows"]
        self.assertEqual((first["path"], first["line"], first["column"]), ("docs/guide.md", 1, 8))
        self.assertEqual(first["kind"], "docs")
        self.assertFalse(first["changed"])
        self.assertFalse(first["clipped"])
        self.assertEqual(last["column"], 1001)
        self.assertTrue(last["clipped"])
        self.assertEqual(len(last["text"]), 300)
        self.assertIn("[A.*]", last["text"])
        self.assertEqual(grep(review, "STRASSE", path="docs/guide.md")["rows"], [first | {"column": 1}])
        self.assertEqual(grep(review, "removed", "before", "gone.txt")["total"], 1)
        self.assertEqual(grep(review, ".*", path="src/pkg/rules.py")["total"], 0)

    def test_definitions_and_static_probe_hints(self):
        self.add("Lib/shop.py", "def price(\n    x: str = ':', /, *, n=1\n) -> int:\n"
                                "    def helper(): pass\n"
                                "    return n\n"
                                "class Shop:\n    async def Price(self): pass\n"
                                "def _price(): pass\n"
                                "async def prices(): pass\n")
        for path in ("bad-name.py", "pkg/api.pyi", "tests/test_api.py", "__init__.py"):
            self.add(path, "def priced(x): ...")
        review = self.review()
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            found = definitions(review, query="rIcE")
            book = definitions(review, path="src/pkg/__init__.py")["rows"][0]
            new = definitions(review, query="new")["rows"][0]
        self.assertFalse(self.marker.exists())
        self.assertEqual(found["total"], 8)
        price, method, *rest = found["rows"]
        self.assertEqual((price["line"], price["end"]), (1, 5))
        self.assertEqual(price["signature"], "def price(\n    x: str = ':', /, *, n=1\n) -> int:")
        self.assertEqual((price["import_root"], price["module"], price["function"]), ("Lib", "shop", "price"))
        self.assertEqual(method["scope"], "Shop")
        self.assertEqual(method["signature"], "async def Price(self):")
        helper = definitions(review, query="help")["rows"][0]
        self.assertEqual(helper["scope"], "price")
        for row in [helper, method, *rest]:
            self.assertNotIn("module", row)
        self.assertEqual((book["import_root"], book["module"]), ("src", "pkg"))
        self.assertEqual(new["module"], "pkg.rules")
        self.assertEqual(definitions(review, "before", "old")["total"], 1)
        self.assertEqual(definitions(review, query="old")["total"], 0)

    def test_unparsed_files_and_bounded_headers(self):
        self.add("bad.py", "def broken(")
        self.add("bad2.py", "bad\0data")
        self.add("fine.py", "def long(x='" + "a" * 500 + "'): return x\ndef ok(): pass")
        review = self.review()
        result = definitions(review, limit=1)
        self.assertEqual((result["unparsed"], result["unparsed_count"]), (["bad.py"], 2))
        long, ok = definitions(review, path="fine.py")["rows"]
        self.assertTrue(long["clipped"])
        self.assertEqual(len(long["signature"]), 400)
        self.assertEqual(ok["signature"], "def ok():")
        self.assertEqual(ok["import_root"], ".")
        self.assertEqual(grep(review, "broken")["total"], 1)

    def test_headers_preserve_annotations_and_skip_the_body(self):
        self.add("hints.py", "def cost[T: str](x: T) -> lambda: int: return 1\n"
                             "def " + "f" * 500 + "(): pass")
        cost, huge = definitions(self.review(), path="hints.py")["rows"]
        self.assertEqual(cost["signature"], "def cost[T: str](x: T) -> lambda: int:")
        self.assertTrue(huge["name_clipped"])
        self.assertNotIn("module", huge)

    def test_all_pages_are_stable_and_complete(self):
        for i in range(53):
            self.add(f"item{i:02}.py", f"def item{i:02}(): pass\n")
        review = self.review()
        for search in (files, definitions, grep):
            with self.subTest(search=search):
                first = search(review, query="item")
                self.assertEqual(first["pin"], review.pin)
                self.assertFalse(first["releaseAuthorized"])
                self.assertEqual(first, json.loads(json.dumps(first)))
                self.assertEqual((first["total"], first["next"], len(first["rows"])), (53, 50, 50))
                last = search(review, query="item", offset=first["next"], limit=3)
                self.assertIsNone(last["next"])
                self.assertEqual([r["path"] for r in first["rows"] + last["rows"]],
                                 [f"item{i:02}.py" for i in range(53)])
                self.assertEqual(search(review, query="item", offset=90)["rows"], [])

    def test_invalid_input(self):
        review = self.review()
        for search in (files, definitions, grep):
            for key, bad in (("limit", (0, 51, True, 3.0)), ("offset", (-1, 0.0, False, "3")),
                             ("query", (None, [], "x"*161)), ("side", ("fix", [], None))):
                for value in bad:
                    with self.subTest(search=search, key=key, value=value), self.assertRaises(ValueError):
                        search(review, **{"query": "a", key: value})
        for search in (definitions, grep):
            for value in ("", "gone.txt", "../gone.txt", "/etc/passwd", []):
                with self.subTest(search=search, path=value), self.assertRaises(ValueError):
                    search(review, query="a", path=value)
        with self.assertRaises(ValueError):
            grep(review, "")
