# Inferring a requirement from evidence

Two agents read the same pinned excerpts. One starts with written rules and looks for exceptions. The other traces the consumer's calls and observable results. Each answers the same **concrete questions** separately for documentation, callers and tests. The host checks their answers against an independent reading or measurement. A single contradiction is enough to withhold the affected requirement.

The output is a candidate for a later specification challenge. Even a supported answer covers only the exact question. It grants no authority to edit code or release software.

## Run a complete example

Use Node 24 from the repository root. This offline example uses the [recorded reviews](trial/reviews.json) for a modified copy of a Rattle pruning test. The two `brief` commands show what each agent receives in a new run.

```sh
work="$(mktemp -d)"
node v14/trial/replay.js --packet P > "$work/packet.json"
node v14/trial/replay.js --pair P > "$work/pair.json"
node v14/trial/replay.js --checks P > "$work/checks.json"
pin=$(node -p "require('./v14/trial/pins.json').snapshots.P.packet")
control=$(node -p "require('./v14/trial/pins.json').snapshots.P.controls")
node v14/cli.js brief "$work/packet.json" "$pin" rules
node v14/cli.js brief "$work/packet.json" "$pin" usage
node v14/cli.js infer "$work/packet.json" "$pin" "$work/pair.json" "$work/checks.json" "$control"
```

Expect exit **1**. Look at `results`. The ordinary tie still gives `keep`. For `front` the edited test calls for `prune` while the documented policy requires `keep`. The result includes a pair of citations under `witness` and sets `predicate` to `null`. [Read the full trial](trial/README.md) for the original and altered cases.

## Run two new reviews

1. Select evidence at a fixed revision and state the inputs, target and observable fields. Keep expected answers out of the questions. Use [originals.json](trial/originals.json) for examples of individual packets. Each packet has `subject`, `revision`, `questions` and `sources`. Each question has `id`, `question` and `format`. A format is either `"decimal"` for unsigned decimal strings or a list of 2 to 64 distinct answers. Each source has `id`, `kind` (`docs`, `caller` or `test`), `origin` and `text`. Use unique IDs across both collections.
2. Verify provenance and retain the `packetId` from `node v14/cli.js inspect PACKET` outside the candidate change. Give each agent only its own `brief` in a separate context. The host starts the agents and records their identities. The CLI does not call a model. Keep the peer's report, check results and any edits out of both contexts until both replies are frozen.
3. Collect one array of findings per role. Wrap each reply with the host-assigned `agent`, `role` and `promptSha256` from that brief. Save `{packetId, reviews: [{role, agent, promptSha256, findings}, ...]}`. Use the exact [prompt instructions](brief.js). A finding contains `id`, `requirement`, `limit`, `docs`, `caller` and `test`. For each source family, use a value and one or more citations such as `["97","T1"]`, `[null]` for silence or `["?","C1"]` for unresolved evidence. Digits remain strings even for 64-bit values.
4. Obtain an independent check for each question. Save `{packetId, checks: [{id, kind, reading, method}, ...]}` with at most one reading per question and family. Use the same citation format. Keep this process separate from the agents. [The trial readers](trial/controls.js) recognize only the three documented scenarios. New domains need their own evidence checks.
5. Run `node v14/cli.js infer PACKET PIN PAIR CHECKS CHECK_PIN`. The packet and check pins are lowercase SHA-256 of UTF-8 `JSON.stringify` on each parsed record, preserving key order. Compute a check pin on the trusted host with `node -p "require('./v14/brief').digest(require('./checks.json'))"`. Without the last two arguments the CLI can still diagnose contradictions but cannot produce a supported result.

The optional stdio MCP server runs as `node v14/mcp.js ROLE PACKET PIN` with `rules` or `usage` fixed at startup. Start a separate process per agent. `requirement_brief({})` returns the prompt, questions and source index. `evidence_excerpt({"id":"C1"})` reads one excerpt from the in-memory snapshot. Citation labels never act as paths. The host must isolate other tools and file access.

## Interpret a result

| Status | Evidence |
| --- | --- |
| `conflict` | One review or the independent checks give incompatible concrete answers across two families. The witness shows both. |
| `disagreement` | Readings differ without that witness, including a disagreement about silence. |
| `ambiguous` | A relevant reading remains uncertain, including conflicting evidence within one family. |
| `insufficient` | A family is missing from the packet or fewer than two families corroborate a concrete answer. |
| `unchecked` | Corroborated readings lack an independent concrete check. |
| `supported` | Both reviews agree family by family, at least two families supply an answer and an independent check corroborates it. |

Only `supported` produces `{question, equals}`. Prose is retained as evidence. Treat it as untrusted. `withheld` lists all other question IDs. `infer` exits 0 when all are supported, 1 when any are withheld and 2 on invalid input, stale pins or incomplete reviews. No majority vote, agent identity or preferred source breaks a conflict.

## Challenge the evidence

Use `node v14/cli.js inject PACKET PIN EDIT` with a JSON object containing exactly `source`, `before` and `after`. The host replaces one unique literal inside one excerpt in memory. Preserve the returned synthetic marker, base ID and edit digest for the audit log. Extract its `packet` for the new reviews and use the new `packetId`. The revision label identifies the upstream base. It does not distinguish synthetic variants on its own. Collect fresh reviews and checks even for an equivalent edit.

The host controls question selection, source coverage, pins, independence and authentication. Distinct labels and checksums alone cannot attest to independent reasoning or an honest host. Citations are checked for existence and family. Their semantic accuracy still depends on the readers. A shared mistake or an omitted source can survive these checks.

```sh
node --test v14/*.test.js v14/trial/*.test.js
```
