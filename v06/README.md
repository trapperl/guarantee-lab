# Guarantee Lab v0.6

Start with a requirement. Check the implementation, reproduce the first failure, and check the repair against the same rule. When someone proposes changing the rule or checker, v0.6 shows what the change would start accepting.

[Change standard](STANDARD.md) · [Five optimization trials](lab/README.md) · [Two-agent review](../v05/STANDARD.md) · [PR guard](../v05/GUARD.md)

## Find an ordinary bug

From the repository root, use Node.js 20 or later. No package install is needed for the JavaScript example.

```sh
node v06/daily.js v06/examples/reorder.txt v06/examples/reorder-buggy.js v06/examples/reorder-fixed.js
```

The requirement is to reorder when stock is **at most** the threshold. The original code uses `<`. At zero stock and a zero threshold it returns 0. Requirement line 2 requires 1. There are 256 equal pairs. Changing the comparison to `<=` fixes all of them.

The command generates the policy and Rattle reference once before reading any candidates. It checks both revisions, even when the first fails. The combined command exits 1 because the first revision is defective. To check just the repair or retrieve the generated artifacts as an agent, use the following command.

```sh
node v06/daily.js --json v06/examples/reorder.txt v06/examples/reorder-fixed.js
```

The JSON includes `reference.policy`, `reference.rattle`, per-source hashes, differences and first witnesses. Standalone Python, JavaScript, TypeScript and Rattle follow the [existing bounded source adapters](../v03/README.md#what-is-checked). Python requires a local interpreter. The model covers one pure function of two unsigned bytes. An agent or human translates free-form intent to [controlled sentences](../v03/README.md#from-requirements-to-a-policy). This preview cannot approve a release. Unsupported inputs receive no correctness claim.

### Did someone fix the bug by changing the requirement?

```sh
node v06/review.js diff v06/examples/reorder.txt v06/examples/reorder-proposal.txt
node v06/review.js inputs v06/examples/reorder.txt v06/examples/reorder-proposal.txt allow-0
```

The proposed rewrite permits returning 0 on all 256 ties. The first command reports `explanation-required` and exits 1. The second lists all affected inputs. Even a signed-off explanation cannot override the protected [zero and maximum stock observations](examples/reorder-ledger.json) when using that ledger. Correcting the implementation preserves the original requirement.

## Check under a trusted two-agent review

Use the same [host setup](../v05/README.md#connect-two-agents), with the v0.6 command entry point. The following public fixtures simulate the host. They hold no real approval authority.

```sh
. v05/trial/demo.env
node v06/cli.js audit
node v06/cli.js check v05/trial/fit.ts
node v06/cli.js check v05/trial/fit.rt
```

For source checks, exit 0 requires a match. A block or review exits 1. An unassessed result exits 2. The v0.5 CLI could exit 0 on a block when a valid spec review ID was present. The v0.6 CLI fixes that error and prints one diagnostic on stderr while preserving machine-readable stdout. The earlier version remains available for historical replay. Migrate build scripts to `v06/cli.js`.

The v0.5 MCP tools remain available for proposing rules and checking inline source. Agent callers must distinguish a preview from a locked check and inspect the actual verdict. The host retains authority. No agent tool approves its own upgrade.

## Review a proposed checker

```sh
node v06/review.js diff v06/lab/baseline.json v06/lab/revision.json
node v06/review.js diff v06/lab/baseline.json v06/lab/proposals/simplify.json
node v06/lab/evidence.js
node --test v06/*.test.js
```

The v0.6 CLI stopped five failed checks from reporting success to the shell. The second comparison is intentionally blocked. It exposes two newly eligible reviews, an incompatible prior owner transcript and the inherited exit-code bug. The third command independently replays the available observations. See [the standard](STANDARD.md) for review records and the separate maintenance process.

## Public source regression check

We reran the existing [public source replay](../v03/experiment.js) from a local pinned cache and compared the complete four before-and-after records with [the stored results](../v03/results.json). D3, date-fns, Ramda and Underscore reproduced all four original failures. Across 132,481 inputs per revision, the originals had 43,542 disagreements and the repairs had zero. The installed CPython and Pillow adapters also matched across 66,300 inputs. These are previously known public regressions. This release did not evaluate the reserved cases.

To reproduce with an existing trusted source cache, run `node v03/experiment.js CACHE_DIRECTORY` under Node.js 24 with Python and Pillow available. That separate replay executes selected upstream functions. The everyday preview statically interprets supported standalone source. No native Rattle proof ran.
