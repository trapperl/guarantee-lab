# Requirements for seven historical regressions

These controlled-English requirements translate the behavior descriptions in the [public historical suite](../../historical/README.md#what-the-numbers-mean). Its [case table](../../historical/README.md#cases) links each project to the corresponding upstream test and fix. An AI assistant drafted these requirements from that published summary, which already identifies the regressions and intended outcomes. This is a translation exercise. The projects did not provide these specifications.

Each function takes two unsigned bytes and returns one unsigned byte. The range is 0 through 255 inclusive. All `Require` sentences must hold. An excluded pair has no required result. Each `When` states a disjoint case, and `Otherwise` covers the remaining included pairs. An unconditional `Return` applies throughout the domain. For yes-or-no decisions, 1 means yes and 0 means no.

| Requirement | How to read the inputs and output |
|---|---|
| [D3 left insertion](d3-bisect.txt) | The sorted boxes contain 1 through `size`, where `size` is 2 or 3. Compare a box with a numeric `key`. Return the number of boxes strictly below the key. Key 3 belongs at index 2 for either list, at the end of the shorter list or immediately before the third box. |
| [date-fns overlap](date-overlap.txt) | Use minutes relative to the Unix epoch. The intervals run from `start` to 180 and from −30 to `end`. Restrict the first start to 34 through 166. Overlap requires positive shared time, so touching endpoints give 0. |
| [CPython empty prefix](empty-prefix.txt) | The string consists of `stop` copies of x. Test the empty prefix from a nonnegative `start` through the normalized upper bound `stop`. A start exactly at the bound succeeds. A start beyond it fails. |
| [Pillow transparency](png-transparency.txt) | In a grayscale PNG, `white` is 1 for one-bit samples and 255 for eight-bit samples. The transparent `sample` cannot exceed white. Return the reloaded transparency level on an eight-bit scale. Black stays 0 and white always becomes 255. |
| [Ramda swap](ramda-swap.txt) | Swap element 0 with a positive `index` in a nonempty array of distinct elements. Report whether the array changes. The first position beyond the array, `index` equal to `length`, leaves it unchanged. |
| [Underscore NaN lookup](underscore-index.txt) | A sequence of ascending finite values ends with two NaNs. The first NaN is at position `absolute`. The search begins `offset` positions earlier, at or after position zero. Return the first match's position in the original array. Only successful searches are included. |
| [CPython UTF-8 signature](utf8-signature.txt) | The first chunk has `length` bytes, at least three. A flag of 1 means it starts with a complete three-byte signature. Other bytes are ASCII. Return the number of bytes removed, including when the chunk also contains text. Split signatures are excluded. |

These are small input domains chosen to isolate specific behaviors. They do not specify the full APIs. A result for one case says nothing about other inputs or the rest of the source library.
