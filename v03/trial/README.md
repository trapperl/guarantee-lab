# A warehouse order that exactly fits

The warehouse must ship an order in full whenever stock suffices, including the last unit. An order that cannot be filled ships zero units. Both counts are bytes.

An AI agent received the plain-language brief and used a live MCP session to propose a spec before reading the TypeScript file. It then checked the file, corrected one comparison and checked the repair under the same draft ID. A second AI in a fresh context received only the original brief and independently supplied the challenger interpretation and probes. The independent review was added after the first draft trial. We rechecked both files through the pinned host command.

| Evidence | Result |
|---|---|
| [Draft and challenge](review.json) | The first formulation compares the request to stock. The other compares stock to the request. |
| [Audit](audit.json) | Both agree on 65,536 pairs. The reviewer supplied 12 cases, including 7 inputs absent from the author's examples. Those cases distinguished all 9 non-equivalent generated variants. |
| [Original](candidate.ts) · [Check](before.json) | 255 wrong returns. With one unit ordered and one on hand, line 2 took the false branch and line 5 returned 0. |
| [Repair](fixed.ts) · [Check](after.json) | Replacing `<` with `<=` resolved every mismatch. |

The original function gets zero requested and zero on hand right by coincidence. This explains why the first counterexample is (1, 1) and the count is 255.

## Try to make the wrong code pass

The [adversarial tests](../review.test.js) change both the specification and implementation to use strict inequality. They agree in draft mode. The independent interpretation still detects 255 wrong decisions. Removing equality from scope instead produces 256 domain disagreements. When both drafts adopt the same incorrect interpretation, the host's separate (32, 32) acceptance case blocks it.

Other tests exercise copied proposals, weak examples, changed or missing pins, and attempts to propose a replacement from a locked session. This trial is a public example. The evidence demonstrates specific controls and leaves the quality of human intent review as a separate question.
