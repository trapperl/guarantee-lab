# Using Guarantee Lab from an AI agent

The client model supplies the language understanding. The server compiles a controlled-English draft, compares it with source, and returns structured findings. It has no hosted model dependency. The [MCP server](mcp.js) uses newline-delimited JSON-RPC over standard input and output. It supports the [2025-11-25 tool protocol](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) and version 2025-06-18. Use Node.js 20 or later.

## Start a draft session

Run `node v03/mcp.js` from the repository root or launch it from an MCP client. A client using an `mcpServers` configuration can use the following entry with the absolute path to its checkout.

```json
{
  "mcpServers": {
    "guarantee-lab": {
      "command": "node",
      "args": ["/path/to/guarantee-lab/v03/mcp.js"]
    }
  }
}
```

The server waits for the client's initialize handshake. It advertises its input schemas through `tools/list`. Send inline text, never file paths. No tool writes files, executes a candidate module, or contacts another service. Python interpretation needs a local Python 3.10+ subprocess. Results appear in both `structuredContent` and JSON text. A block is a successful diagnostic call. An unsupported check returns a tool error and an unassessed result.

| Tool | Available to | Purpose |
|---|---|---|
| `propose_spec` | Draft session | Submit the original brief, translated requirements, explicit assumptions and optional independent examples. Receive a spec ID, coverage, policy and Rattle reference. |
| `get_spec` | Locked session | Retrieve the single host-selected spec. Challenger and host probes are omitted. |
| `inspect_input` | Both | Ask for the intended answer and rule line at a pair of inputs. An excluded pair has a null answer. |
| `check_source` | Both | Supply a spec ID, language and inline function. Read the verdict, assessed scope, source digest and counterexample. |

Each draft session keeps up to 16 proposals in memory. A changed brief, example, assumption or translation produces a different ID. Re-submit the same proposal to recreate an ID in a new draft session. A draft match cannot authorize a release.

### Example tool arguments

Call `propose_spec` before looking at the implementation.

```json
{
  "intent": "Ship the full requested quantity if stock suffices. Otherwise ship nothing. Inputs are byte counts.",
  "requirements": "Function fulfill(requested, stock).\nWhen requested is at most stock, return requested.\nOtherwise, return 0.",
  "assumptions": ["A zero-size order ships zero units."],
  "examples": [{"args": [1, 1], "expected": 1}, {"args": [2, 1], "expected": 0}]
}
```

Use the returned spec ID in `check_source`. The language field takes `js`, `ts`, `py` or `rt`. See [source limits](README.md#what-is-checked).

```json
{
  "specId": "<returned specId>",
  "language": "ts",
  "source": "function fulfill(requested: number, stock: number): number { return requested < stock ? requested : 0; }"
}
```

The diagnostic starts at (1, 1). The expected return is 1 and the actual return is 0. Keep the same spec ID while repairing the condition. If the requirement itself is disputed, stop and return the counterexample to the owner.

## Host-controlled review

**The host owns the release decision.** Use separate contexts, a trusted checkout of this checker, and a protected review file and configuration outside the coding agent's write access. Do not run a checker supplied by the proposed change. Recheck the exact source bytes going to production and associate the returned source digest with that revision. Never accept an agent's own report as the release result.

1. The owner supplies an exact brief, expected domain size and separate acceptance examples.
2. Give two fresh agents the same brief. The author proposes a translation before reading code. The challenger receives no code, draft, author examples or host probes. Ask it to consider equality, zero, limits, role reversal, out-of-scope cases and counterexamples to plausible wrong interpretations. Collect the two original `propose_spec` argument objects separately. Preserve the exact brief, including whitespace.
3. The host assembles a review using [this public example](trial/review.json). Set `intent`, `expectedInputs`, `probes`, `author` and `challenger`. Each probe contains `args` and `expected`. A null expected value means excluded.
4. Audit the review. Inspect conflicts, assumptions, exclusions and any surviving mutations. Agreement produces a review ID for the host to consider. The audit cannot select that ID for a release.
5. After independent review, protect the chosen ID and bundle. Start the implementation agent in locked mode. The server exposes no proposal or approval tool. A missing half of the configuration or a changed bundle prevents startup.
6. Independently run the host check against the actual proposed file. Require exit 0, a matching review ID and the expected source digest. A changed requirement goes through fresh review.

### Reproduce the public trial

Run these commands from the repository root. The literal pin below belongs only to the published [warehouse exercise](trial/README.md). Production pins must come through the owner's approval process. Automatically taking a new pin from the same run would defeat review.

```sh
node v03/review.js audit v03/trial/review.json
export GUARANTEE_REVIEW_FILE="$PWD/v03/trial/review.json"
export GUARANTEE_REVIEW_ID=9f4be2df8d66fcc941e7aabf69e3332d463a499f01b46359b995ebc9ae84747d
node v03/review.js check v03/trial/candidate.ts
node v03/review.js check v03/trial/fixed.ts
```

The original exits 1 and the repair exits 0. For a locked MCP session, launch the server with the same two environment variables. The ordinary CLI and an unconfigured MCP server remain available for experiments. They cannot issue a reviewed result. Run the acceptance gate separately.

### What the audit challenges

The checker compares both drafts on all 65,536 input pairs, including excluded inputs. It rejects differing signatures, outcomes or domains, wrong scope size, contradictory probes, copied challenge sets with no new input, and missing exclusion checks for restricted domains.

It also tries replacing the return of each author rule with 0, 1, 255 or either parameter. For a single conditional with a default it also tests a change in equality handling. Variants with no observable change are ignored. Every other variant must be distinguished by at least one challenger example. A survivor includes an input where that changed behavior would matter. The count is per mutation, not per unique bug.

**Limits.** A digest identifies content. It cannot authenticate who wrote a proposal or prove that two agents worked independently. A caller with control of the checker, review configuration or release process can bypass this separation. Both agents can also misunderstand the same sentence. The owner must review assumptions and supply independent cases. The included mutation family covers a narrow set of mistakes. A match applies only to the specified finite behavior.
