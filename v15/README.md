# What does each source establish?

An API wrapper that returns `Lagged(n)` leaves the value of `n` to its callee. A wrapper that returns `Lagged(98)` fixes it. A policy allowing two different counts gives positive evidence that a single result cannot be promised. v0.15 records those distinctions separately for **every excerpt and question**.

## Try the skip-count example

Run from the repository root with Node 24. This example uses the original public PR evidence, two frozen responses and a separate source check.

```sh
work="$(mktemp -d)"
node v15/trial/replay.js --packet ring > "$work/packet.json"
node v15/trial/replay.js --pair ring > "$work/pair.json"
node v15/trial/replay.js --checks ring > "$work/checks.json"
pin=$(node -p "require('./v15/trial/pins.json').snapshots.ring.packet")
control=$(node -p "require('./v15/trial/pins.json').snapshots.ring.controls")
node v15/cli.js brief "$work/packet.json" "$pin" rules
node v15/cli.js brief "$work/packet.json" "$pin" usage
node v15/cli.js infer "$work/packet.json" "$pin" "$work/pair.json" "$work/checks.json" "$control"
```

The skip count is supported by D1 and T1. C1 appears under `neutral`. Inspect each review and the controls for the reasons. Repeat with snapshot `A` in place of `ring`, including both pin lookups. The code now replaces the count with 98. The CLI exits 1, showing the conflicting 97 and 98 readings under `witness`. The next successful read is still supported.

## Use two independent agents

1. Curate evidence from a specific revision. A packet has `subject`, `revision`, `questions` and `sources`. Each question has `id`, `question` and `format`. Specify an exact call and field. Use `"decimal"` for unsigned integer strings or list the permitted answer strings. Each source has `id`, `kind` (`docs`, `caller` or `test`), `origin` and `text`. Use unique IDs and distinct question text. See [the example packets](trial/originals.json).
2. Verify the source selection. Run `node v15/cli.js inspect PACKET` and retain the packet pin outside the proposed change. Give each isolated agent only its role-specific `brief`. The host starts both agents and keeps their replies separate until frozen. One examines obligations and exceptions. One traces consumer behavior. [See the prompts](prompts.json).
3. Record the replies as `{packetId, reviews: [{role, agent, promptSha256, findings}, ...]}`. The host assigns two distinct agent IDs and matches the role and prompt digest from each brief. Each finding contains `id`, `requirement`, `limit` and `readings`. Include **one reading per source**, even when it says nothing about this question. See [the recorded reviews](trial/reviews.json).
4. Independently interpret each source. Supply `{packetId, checks: [{id, source, state, values, reason}, ...]}` where `id` identifies a question. Keep the methods, checks and trusted pins separate from the candidate change. The [trial adapter](trial/controls.js) only handles the four public scenarios. Other projects need their own independent evidence checks.
5. Run `node v15/cli.js infer PACKET PIN PAIR CHECKS CHECK_PIN`. Pins are lowercase SHA-256 of the UTF-8 output of `JSON.stringify` on the parsed record, preserving key order. A trusted host can run `node -p "require('./v15/brief').digest(require('./checks.json'))"`. Omitting both check arguments permits diagnosis but prevents support.

Each reading has exactly four fields, for example `{"source":"C1","state":"forwards","values":[],"reason":"Returns the captured count unchanged."}`.

| State | What the source establishes | Number of answer strings |
| --- | --- | --- |
| `asserts` | A specific answer is required for this question. | 1 |
| `silent` | The excerpt places no constraint on the answer. | 0 |
| `forwards` | The caller delegates or relays the value without fixing it. | 0 |
| `uncertain` | The source positively permits alternatives or leaves a choice open. | 0 |
| `unknown` | The reader cannot interpret the evidence reliably. | 0 |
| `conflict` | One excerpt requires incompatible answers. | 2 distinct |

An absent reading is invalid. Only `silent` and `forwards` are interchangeable, and neither counts toward support. A missing independent check remains visible in `unchecked`, including one for a silent excerpt. A missing family or too little corroboration yields `insufficient`. A v0.14 `?` needs fresh review because it could mean several things.

An internal contradiction or incompatible assertions seen by a single reader yield `conflict` with citations. A split between readers can yield `disagreement`. An explicit choice or an unreadable source also blocks the predicate. Support requires agreement on each excerpt, complete independent coverage and two corroborating families with distinct origins and texts. The machine-readable predicate contains only `question` and `equals`. Reviewer prose is untrusted.

`infer` exits 0 for fully supported evidence, 1 for any hold and 2 for invalid or stale input. Keep each question's decision separate. No result permits release or automatic edits.

## Interfaces and trust

For read-only MCP over stdio start `node v15/mcp.js ROLE PACKET PIN` separately for `rules` and `usage`. Each process serves `requirement_brief({})` and `evidence_excerpt({"id":"C1"})` from its startup packet. Disable other channels between the agents. The protocol alone cannot attest to isolation.

For a host-controlled experiment use `node v15/cli.js inject PACKET PIN EDIT`. Supply `source`, `before` and `after` for a unique literal replacement. Keep the returned synthetic marker, base ID and edit digest. Use the returned packet and new pin for fresh reviews and checks. The original revision label remains as provenance.

The host must protect source selection, review identities, checks and pin storage. The software checks consistency and provenance within that boundary. If all three readers overlook the same constraint or the host omits an important source, the conclusion can still be wrong. Distinct excerpts may share assumptions. This is evidence about a specific call, with implementation verification still required.

[Trial results, limitations and reproduction](trial/README.md)
