import io
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from tool_cli import AgentSession, MAX_LINE, Review, serve


class CommandTests(unittest.TestCase):
    def run_lines(self, lines, **policy):
        fixture = Path(__file__).parent / "fixtures" / "elm"
        review = Review(fixture / "before", fixture / "after", "Update fixture")
        session = AgentSession(review, **policy)
        output = io.StringIO()
        serve(session, io.StringIO("\n".join(lines)), output)
        return [json.loads(line) for line in output.getvalue().splitlines()]

    def test_json_lines(self):
        lines = ['{"tool":"tools"}', 'not JSON', '{"tool":"probe","tool":"brief"}',
                 'x' * (MAX_LINE+3), '{"tool":"probe","arguments":{"trusted":true}}',
                 '{"tool":"brief"}', '{"tool":"status"}']
        rows = self.run_lines(lines)
        self.assertEqual([r["ok"] for r in rows], [True, False, False, False, False, True, True])
        self.assertFalse(rows[0]["result"]["execution"])
        self.assertEqual(rows[-1]["result"]["remaining"], 8)

    def test_budget_persists(self):
        call = dict(import_root=".", module="profiles", function="channel_count",
                    args=["spot", "extended"], kwargs={})
        line = json.dumps(dict(tool="probe", arguments=dict(probes=[call])))
        rows = self.run_lines([line, line, '{"tool":"status"}'], trusted=True, budget=1)
        self.assertEqual(rows[0]["result"]["result"]["required"], [1])
        self.assertFalse(rows[1]["ok"])
        self.assertEqual(rows[-1]["result"]["remaining"], 0)
