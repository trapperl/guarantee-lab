import unittest
from unittest.mock import patch

if __package__:
    from .assertions import check, evaluate
else:
    from assertions import check, evaluate


def returned(value):
    return {"kind": "return", "value": value}


class PlainAssertions(unittest.TestCase):
    def test_exact(self):
        self.assertEqual(evaluate(returned({"a": 1, "b": None}),
                                  returned({"b": None, "a": 1})), "pass")
        for a, b in [(1, True), (1, 1.0), (" ", ""), ("é", "e\u0301"),
                     ({"x": [False]}, {"x": [0]})]:
            self.assertEqual(evaluate(returned(a), returned(b)), "fail")

    def test_exception(self):
        exc = {"kind": "raise", "type": "ValueError"}
        self.assertEqual(evaluate(exc, exc), "pass")
        self.assertEqual(evaluate(exc, dict(exc, type="TypeError")), "fail")
        self.assertEqual(evaluate(exc, returned("ValueError")), "fail")

    def test_malformed_and_unsupported(self):
        bad = [None, {}, {"kind": "unknown"}, {"kind": "raise", "type": ""},
               {"kind": "return"}, dict(returned(1), extra=True)]
        bad.extend(returned(v) for v in [(1,), {2: "x"}, float("nan"), float("inf"),
                                        2**256, "x" * 32768, "\udfff", [0] * 1024])
        for item in bad:
            self.assertEqual(evaluate(item, item), "unknown")
            self.assertEqual(evaluate(returned(None), item), "unknown")
            self.assertEqual(evaluate(item, returned(None)), "unknown")

    def test_separate_run(self):
        with patch("v26.isolate.run", return_value=returned("A ")) as run:
            self.assertEqual(check("snapshot", {}, returned("A")), (returned("A "), "fail"))
            run.assert_called_once_with("snapshot", {})


if __name__ == "__main__":
    unittest.main()
