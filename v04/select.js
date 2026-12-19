"use strict";

const SIZE = 256 * 256;
const OUTCOMES = 257; // -1 (excluded) and every byte are distinct answers.

/**
 * Choose a question for a set of distinct candidate behaviors.
 * Each row gets one vote, regardless of how many labels it represents.
 * Returns the packed input 256*a+b, or null when no question separates rows.
 */
function select(candidates) {
  if (!Array.isArray(candidates)) throw new TypeError("Expected an array of candidates.");
  if (candidates.length < 2) return null;
  const rows = candidates.map(candidate => {
    const row = candidate?.values;
    if (!(row instanceof Int16Array) || row.length !== SIZE) {
      throw new TypeError("Each candidate needs an Int16Array of 65,536 outcomes.");
    }
    return row;
  });

  // A stamp makes a count local to this input without clearing all 257 buckets.
  const counts = new Uint32Array(OUTCOMES);
  const stamp = new Int32Array(OUTCOMES).fill(-1);
  let best = null, bestScore = 0, bestWorst = Infinity;
  let bestMax = Infinity, bestSum = Infinity;

  for (let i = 0; i < SIZE; i++) {
    let score = 0, worst = 0;
    for (let j = 0; j < rows.length; j++) {
      const k = rows[j][i] + 1;
      if (k < 0 || k >= OUTCOMES) {
        throw new RangeError("Expected -1 or a byte at input " + i + ".");
      }
      if (stamp[k] !== i) {
        stamp[k] = i;
        counts[k] = 0;
      }
      // Of the j earlier rows, every row outside this bucket forms one
      // newly separated unordered pair with the current row.
      score += j - counts[k];
      worst = Math.max(worst, ++counts[k]);
    }
    if (!score || score < bestScore) continue;
    const a = i >>> 8, b = i & 255;
    const max = Math.max(a, b), sum = a + b;
    if (score === bestScore) {
      if (worst > bestWorst) continue;
      if (worst === bestWorst && max > bestMax) continue;
      // Ascending traversal already gives the smallest index on an exact tie.
      if (worst === bestWorst && max === bestMax && sum >= bestSum) continue;
    }
    best = i;
    bestScore = score;
    bestWorst = worst;
    bestMax = max;
    bestSum = sum;
  }
  return best;
}

module.exports = {select};
