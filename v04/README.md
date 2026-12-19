# Guarantee Lab v0.4 · Adversarial intent review

**A unanimous answer still triggers questions.** Suppose both agents believe that a warehouse must keep the last unit. Both might implement the same incorrect rule and supply matching examples. When an order requests exactly two units with two in stock, what should ship? A person responsible for the requirement can resolve that question by giving a concrete answer.

v0.4 keeps the [v0.3 review](../v03/AGENT.md#host-controlled-review) and adds an owner interview. The host needs both checks to succeed before it can pin a review for source verification. The coding agent cannot submit interview answers or select a review through MCP.

[Try the warehouse brief](../v03/trial/review.json) · [Simulated interview](trial/audit.json) · [Seven public replays](public-results.json) · [Shared-error test](intent.test.js)

## Try the interview

Run from the repository root with Node.js 20 or later. No package install or hosted AI service is required. The warehouse function accepts the requested quantity followed by stock. Both are whole numbers from 0 through 255. Its return is the quantity shipped. Decide how the function should behave before reading the simulated results.

**Offline form.** Generate a single HTML file and open it in a browser. Give the owner the original request and the generated form. The file works locally and contains no agent votes, preferred answers, host probes or submission endpoint.

```sh
node v04/owner-page.js v03/trial/review.json warehouse.html
```

Save the responses as JSON. The form allows editing earlier answers, which clears subsequent decisions. A partial file can be resumed with the terminal interview. The host replays the file and validates its question sequence. The browser cannot declare the review successful.

**Terminal.** The first command previews the next question. The second creates or resumes an interview. The third audits the owner's file. Substitute the downloaded JSON path if you used the form.

```sh
node v04/cli.js ask v03/trial/review.json
node v04/cli.js interview v03/trial/review.json owner.json
node v04/cli.js audit v03/trial/review.json owner.json
```

Enter a byte to specify the required result. Use `exclude` only if the input should be outside scope. Zero is a valid result. Use `unsure`, Enter or EOF to pause without choosing. Progress is saved after each answer. Resume with the same command and file. Preserve the review bundle exactly, including key order. The terminal uses an adjacent lock directory during a session. A hard interruption may leave a stale lock.

For an external interview client, `ask REVIEW [OWNER]` returns a neutral prompt and the current transcript. Append only `{id, args, expected}` to its answers using the question's ID and ordered arguments. Use a number for the owner response or JSON null for an explicit exclusion. Never infer a response from the draft. Call `ask` again with the updated transcript.

## How it stays adversarial

1. **Generate rival behaviors.** [Alternatives](alternatives.js) starts from both drafts and explores each even if their tables match. It challenges equality, condition order and direction, argument roles, individual returns, and domain restrictions. When a restriction is removed, the generated decision order supplies a hypothetical result for new inputs, falling back to the last rule. These are hypotheses to test. Examples supplied by either agent cannot remove them.
2. **Deduplicate by behavior.** Each candidate has 65,536 entries. Exclusion is distinct from all 256 byte outcomes. Multiple equivalent proposals count once. Duplicate wording or votes cannot bias question selection.
3. **Choose a concrete question.** The [selector](select.js) examines every input pair. It maximizes the number of pairs of surviving interpretations that predict different outcomes. It breaks ties by minimizing the largest remaining group, then the larger input, their sum and their packed index. This greedy strategy is deterministic. It does not claim the globally shortest interview.
4. **Listen to the owner.** The [interview](intent.js) removes every behavior inconsistent with the supplied result. Each answer strictly reduces the remaining set. An unexpected result can eliminate every interpretation. The system never coerces it to a listed option. Pausing leaves the question open.
5. **Check again on the host.** The [gate](gate.js) reconstructs the alternatives and replays the sequence from scratch. A review ID requires a nonempty completed transcript, one surviving interpretation matching both drafts, and a successful v0.3 audit. It binds the previous review, candidate set and ordered answers. No earlier pin works here.

| Intent state | Meaning | Action |
|---|---|---|
| `question` | More than one behavior survives | Ask the owner or leave open |
| `inconsistent` | No generated behavior fits | Revisit the brief and add the missing rule |
| `needs-revision` | One behavior remains but the drafts do not both match it | Correct the requirements and repeat review |
| `complete` | One behavior remains and both drafts match it | Inspect the full audit before pinning |

The top-level audit is `awaiting-owner`, `blocked` or `ready-for-review`. Only the last includes a v0.4 review ID. A completed interview cannot override a failed earlier audit. An invalid or stale record exits 2. A paused interview, blocked review or failing candidate exits 1. A successful command exits 0. Only a pinned `check` with a matching source digest is a candidate release result.

## AI agents and the release host

Launch `node v04/mcp.js` over stdio. Use the [existing client configuration](../v03/AGENT.md#start-a-draft-session) with the path changed to `v04/mcp.js`. Keep the author and challenger in separate contexts. Give each the same original requirement before showing them any candidate source. Preserve independent host probes and the expected scope as in the [review bundle](../v03/trial/review.json).

- In draft mode, `propose_spec` includes `intentChallenge` even when the translation seems obvious. `challenge_intent` takes `{"specIds":["id1","id2"]}` for one or two in-session drafts and returns a neutral first question. Agent previews grant no review status. The host runs the actual interview separately.
- With all three host variables set, only `get_spec`, `inspect_input` and `check_source` are available. Missing settings, changed transcripts and earlier review IDs fail closed. Keep the owner's answer file and the host configuration outside the coding agent's write access.

### Replay the pinned public example

The following pin is for the simulated warehouse case only. In production an independent reviewer selects the ID after reviewing the original intent, answers, scope and assumptions. Never copy a freshly calculated ID automatically into the release job. Run the gate from a trusted, fixed checker revision against the actual proposed source. Record the reported source digest alongside that revision.

```sh
node v04/cli.js audit v03/trial/review.json v04/trial/simulated-owner.json
export GUARANTEE_REVIEW_FILE="$PWD/v03/trial/review.json"
export GUARANTEE_OWNER_FILE="$PWD/v04/trial/simulated-owner.json"
export GUARANTEE_REVIEW_ID=08dcc3c7376cf104ae63b5441c8506556c5ed884bedf5a839b35e97dc5f42130
node v04/cli.js check v03/trial/candidate.ts
node v04/cli.js check v03/trial/fixed.ts
```

The candidate deliberately fails on 255 inputs. The repair matches all 65,536. The same three environment variables select locked MCP mode. The [v0.3 language limits](../v03/README.md#what-is-checked) still apply.

## Evidence and limits

Two equivalent warehouse drafts produced 14 distinct behaviors. Three [simulated responses](trial/simulated-owner.json) reduced them from 14 to 7 to 2 to 1. The [regression test](intent.test.js) also corrupts both drafts and the host probes coherently. The old audit accepts the shared mistake for review. The new audit blocks it when the simulated owner says the last unit should ship.

In the [public replay](replay.js), each of seven historical drafts was intentionally duplicated. Previously recorded policies supplied the simulated answers. All seven cases triggered questions, 28 in total, including 10 exclusions. The interviews left one behavior per case. This tests the question algorithm separately from the release gate, which still rejects copied challenge sets. No human approval or performance estimate on unseen software follows from these results.

```sh
node v04/replay.js --check
node --test v04/*.test.js v03/*.test.js historical/run.test.js compare.test.js tests/*.test.js
```

The interview can distinguish only the generated alternatives. An unmodeled rule may agree at every question and differ elsewhere. An owner can also share a misconception. Digests bind content but do not authenticate an owner or establish independent authorship. Collect responses through a trusted channel, protect the approval process and keep the checker outside the implementation agent's control. No native Rattle or AnTT proof is implied.
