# A correct implementation of the wrong rule

Would a local check notice if someone replaced both the promised behavior and its implementation? This experiment checks the same input against two independent references.

## Reproduce

With Python 3, Pillow and Node.js available, run from the project root.

```sh
python3 -B reference/run.py
```

The script emits JSON on standard output. Exit 0 means both correct models agree everywhere and both planted swaps disagree exactly on unequal inputs. Any unexpected comparison or a failed local check leads to a nonzero exit. The saved [results](results.json) record Python 3.12.16, Pillow 13.0.0 and Node.js v24.24.0.

## Method

[Pillow's channel operations](https://pillow.readthedocs.io/en/stable/reference/ImageChops.html) define darker as the pairwise minimum and lighter as the maximum. We construct two in-memory 256 × 256 byte arrays, indexing one by row and one by column. This covers every ordered pair in a single channel. We compare both Pillow operations with Python's min and max on those bytes.

For each pair, we independently compare the local interpreter's return and its full set of permitted returns with both references. The set must contain exactly the expected byte. A contract that allows the correct answer plus any other answer would fail that comparison.

For each negative control, the script replaces the body and contract with the other local fixture's body and contract, retaining the original function name. The trusted references stay fixed. No third-party code is changed.

| Local model | Internal check | Disagreements with the reference |
|---|---|---:|
| Darker | Pass | 0 / 65,536 |
| Darker replaced with lighter | Pass | 65,280 / 65,536 |
| Lighter | Pass | 0 / 65,536 |
| Lighter replaced with darker | Pass | 65,280 / 65,536 |

For darker at inputs 0 and 1, the switched rule requires 1. Both references return 0. The 256 tied inputs hide the swap. This demonstrates why the approved policy should be kept separate from a candidate change. A trusted baseline can also flag these changes.

This test covers the local two-byte model and single-channel behavior in the installed Pillow version. It neither runs native Rattle proofs nor establishes correctness across image formats, compositing modes or other Pillow functions.
