# Guarantee Lab 0.5 · Two-agent standard

**Status** Experimental. The implementation evaluates G1 for a pure function over two unsigned bytes. A result describes one requirement, one reviewed interpretation, one source digest and one declared domain.

Both participants have the same sole purpose. Deliver a clean product faithful to the requirement, including accurate reporting of uncertainty. The host MUST NOT assign rewards for approval, rejection, speed, scores, issues found or agreement. Measurements are useful for diagnostics. A metric cannot decide what the product ought to do.

## G1 requirements

The words MUST and MUST NOT mark requirements. Any missing mandatory evidence withholds the claim.

1. **Freeze the task.** A trusted host MUST record the exact brief, ordered signature, intended scope size, acceptance examples and a fresh run name. An independent authority MUST define the scope of any delegation. The host MUST protect the checker, records, accepted evidence and release configuration from both agents. The host MUST retain failed attempts too.
2. **Use two agents.** The host MUST allocate two separate agent instances in fresh isolated contexts. It MUST verify their identities using the orchestrator. A single conversation switching roles is insufficient. The same model family is allowed at G1. Neither participant may read the other's initial work, candidate source, scoring results, hidden acceptance probes or standing policy while drafting.
3. **Use different prompts.** The host MUST use the two methods in [prompts.js](prompts.js) with the same goal and verbatim brief. Construction derives a rule before examples. Use derives a rule from user situations. Merely changing a label, random seed or whitespace is insufficient. The host MUST record each rendered prompt digest. No participant chooses its own method or success criterion.
4. **Commit before revealing.** Each agent MUST supply a controlled rule, explicit assumptions and concrete cases. The host MUST snapshot each reply and durably record both commitments before releasing either rule. A failed checkpoint ends the attempt. Matching rules are acceptable. Each side MUST contribute cases absent from the other draft and distinguish all applicable mutations in the opposite draft.
5. **Cross-check.** Each agent MUST examine the other frozen rule independently. Each MUST supply an input absent from both initial sets and report open concerns. Together they MUST exercise at least two distinct new inputs. The host MUST evaluate every check against both drafts. The host MUST reject missing work, contradictions and open concerns. An agent cannot submit a vote, an approval or a verdict.
6. **Challenge unanimity.** The host MUST compare scope and outcomes for every pair, replay all acceptance evidence and generate alternative interpretations even when both drafts agree. It MUST ask distinguishing questions until only the common draft behavior survives. An empty set, a different survivor, unresolved ambiguity, a scope mismatch or disagreement with evidence each withholds approval.
7. **Resolve by evidence.** The host MUST apply the rules below. It MUST preserve the disagreement and the specific witness when one exists. An owner, a third agent or a majority cannot waive a failed check. A corrected rule requires a fresh run. A source-only fix may reuse the unchanged reviewed rule.
8. **Check the product.** In a separate trusted job the host MUST replay the run and release conditions, then check the exact source independently. A G1 source claim requires a v0.5 pinned check with verdict `match` and the exact source, review, run and authority digests. A preview, a completed interview, a host-approved spec or a lower-version result alone cannot authorize that claim. A block, an unsupported result or a failed process withholds it.

## Who decides when the agents disagree?

Neither agent has a deciding vote. Bind decisions to a concrete input that distinguishes proposed outcomes. Record scope exclusions separately from ordinary returns.

| Evidence available to the host | Required action |
| --- | --- |
| A standing rule or an observation for the exact input | Apply the documented result. Require both drafts to conform before proceeding. |
| Only observations for other inputs | Leave the question open. Never extrapolate by similarity. |
| Two sources disagree about the same input | Stop. Record the conflict and require corrected authority. No source silently takes precedence. |
| The owner is silent or says they are unsure | Preserve progress and withhold release. Work can continue in draft mode. |
| Both agents agree but observations contradict them | Retain the witness and require revision. |
| A participant raises an unresolved qualitative concern | Hold and preserve the concern. There is no automatic timeout or majority override. |

A host MUST distinguish missing information from exclusion (`null`) and a real answer of zero. An example answers only its exact pair. No number of votes or retries increases its scope.

## Delegation

The authority is independently approved for a subject that binds the brief, ordered signature, scope size and acceptance probes. A change to any of these requires matching new authority. The host MUST select and record its authority independently of submitted work. The submitted implementation, its tests and the agents' own rules cannot serve as independent authority.

- **Review** uses exact examples, optional policy and any missing answers from an independent owner interview. Completion only makes a review eligible. The release host MUST also receive a separately authorized review digest. Assumptions MUST be reviewed explicitly.
- **Exact policy** permits unattended checking only under an explicitly delegated, independently pinned, exhaustive single-valued policy. Every pair MUST be included with a unique answer or explicitly excluded. The host MUST verify every policy entry against both drafts, including entries never selected as questions. No unresolved assumptions may remain.

The host MUST protect the authoritative run digest separately from the run file. It MUST reject partial configuration, changed evidence, old answers bound to another run and mismatched release pins. Hashes bind content. They cannot establish who issued it, whether an agent saw hidden material or whether the policy is sound. The launcher, storage and approval channel are part of the trusted system.

## Changes to the checking system

The release host MUST execute the previously approved checker from a protected location. It MUST treat proposals as data. Any change outside the single approved candidate path, including a change to the checker, must leave the automatic product path. A PR cannot appoint its reviewer, update its authority, amend its acceptance criteria or activate a replacement checker. Promotion requires separate independent authorization bound to the exact revision. See [the change procedure](GUARD.md).

## What a claim covers

| Level | Required evidence |
| --- | --- |
| G1 | All steps above with two isolated agents. Implemented in this version. |
| G2 | G1 and verified distinct model families. Proposed. |
| G3 | G2 and verified independent providers plus separately sourced external product evidence. Proposed. |
| G4 | G3 and a machine-checked proof for the claimed implementation, assumptions and domain. Proposed. |

The checker issues no G2, G3 or G4 result. A local comparison of the Rattle fragment is bounded evaluation. A native proof has not run. G1 cannot show that a brief is complete, prevent correlated misunderstandings, or settle values that no trusted evidence expresses. See the [spacer experiment](games/README.md) for a concrete failure.
