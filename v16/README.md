# Independent checks without a project-specific parser

v0.16 uses one [source reader](extract.js) across repositories. It receives only the excerpt text and its family. It has no access to project IDs, reviewer findings, the question, answer choices or trial results. The host scopes **one observable per packet** and selects the relevant source ranges. The [decision procedure](infer.js) regenerates independent checks every time. There is no input for an agent-supplied check receipt.

## Try it offline with Node 24

Run from the repository root. This example uses a stalled write with a pass-through caller and a pair of frozen, independent reviews.

```sh
work="$(mktemp -d)"
node v16/trial/replay.js --packet stall > "$work/packet.json"
node v16/trial/replay.js --pair stall > "$work/pair.json"
pin=$(node -p "require('./v16/trial/pins.json').snapshots.stall.packet")
node v16/cli.js checks "$work/packet.json" "$pin"
node v16/cli.js infer "$work/packet.json" "$pin" "$work/pair.json"
node v16/challenge.js "$work/packet.json" "$pin"
```

The docs and test require `-32`. The caller propagates the error. Try `m13` instead of `stall` throughout the example to see a caller replace the error with `-5`. The conflicting values and origins appear under `witness`. A wrapper may intentionally translate errors. A conflict signals that the host should check the interface boundary.

## Use a new checkout

1. Find candidates with `node v16/cli.js scan test path/to/test.rt`. Repeat for `caller` and `docs` files. The scanner returns a file SHA-256, line numbers, readings and reasons. It reads one file up to 1 MiB and lists up to 500 hits. Full-line candidates are leads. Check surrounding branches, negations and test setup.
2. Write a JSON plan describing one observable at one revision. Use `node v16/trial/replay.js --plan stall` for a complete example. Set `subject`, `revision`, one entry in `questions` and a `refs` array. Use `decimal` for unsigned digits or an array of allowed answer strings. Give each reference an `id`, `kind`, `file` label, full-file `sha256` and inclusive 1-based `from` and `to` lines. Optional `start` and `end` select a zero-based, end-exclusive UTF-16 range within the joined lines. Keep qualifications that affect the answer.
3. Pass the actual files explicitly, one per reference in order. The plan's file labels are only for citation. Use the verified packet ID from `inspect` as a pin stored outside the proposed change. Review the source choice independently of the agents.

```sh
node v16/packet.js plan.json docs.md client.rt test.rt > packet.json
node v16/cli.js inspect packet.json
```

4. Give each agent only its own brief. Run the agents in separate contexts without access to peer replies, checks or mutations. The host starts the models, supplies the trusted pin as `PIN`, records their identities and freezes both replies. [The two roles and response schema](../v15/README.md) are unchanged. The MCP alternative is `node v16/mcp.js ROLE packet.json "$PIN"`, one process per role with access to the startup packet only.

```sh
node v16/cli.js brief packet.json "$PIN" rules
node v16/cli.js brief packet.json "$PIN" usage
```

5. Combine the responses in a pair with `packetId` and `reviews`. Each review has `role`, `agent`, `promptSha256` and `findings`. Use `node v16/trial/replay.js --pair stall` to inspect the wire format. Keep all readings, including silence and uncertainty. Then run the following commands on the host.

```sh
node v16/cli.js infer packet.json "$PIN" pair.json
node v16/challenge.js packet.json "$PIN"
```

`infer` exits 0 for support, 1 for a withheld answer and 2 for invalid input. The challenge command generates in-memory copies when a corroborated reading has one unambiguous literal and another representable value. It also reports skipped sources. These are synthetic evidence changes. They may describe impossible programs. Preserve the synthetic marker and obtain fresh reviews before evaluating a modified packet.

## What the checker can read

| Source | Examples |
| --- | --- |
| Documentation | A short result clause, a code reported for an error, alternatives or a modal claim |
| Caller | A direct returned call, an unchanged error binding, a literal return or the output of a selected match arm |
| Test | A simple `assert_eq!`, an equality assertion, an inequality guard returning a nonzero failure code or a match with one passing arm |

The reader accepts a narrow subset of Rattle and Rust syntax. Host selection determines which call, branch and field are at issue. The reader checks local values, with exact integer strings, constructor checks and enum variant names. It cannot establish that code is reachable, a test really treats a nonzero return as failure, or a wrapper owes its caller the same answer as its callee. It cannot find all conflicting evidence elsewhere in a project. Incorrect scoping and shared mistakes remain possible.

Unknown syntax stays `unknown`, even if both agents agree. A supported predicate requires all source families, two distinct corroborating families and an independent reading of each excerpt. Only silence and direct forwarding are interchangeable. The output never authorizes edits or release.

[Public PR trial and limitations](trial/README.md) · [Source reader tests](extract.test.js) · [CLI and MCP tests](cli.test.js)
