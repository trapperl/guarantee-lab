'use strict';

// Count the classes first so a budget failure cannot leave a partial result.
function classCount(arity, named, gaps) {
  // placements[r] counts ways to distribute r ordered, distinct nonconstant
  // values among the gaps, ignoring their precise values within each gap.
  const placements = Array(arity + 1).fill(0);
  placements[0] = 1;
  for (const { width } of gaps) {
    for (let r = arity; r > 0; --r) {
      for (let used = 1; used <= Math.min(width, r); ++used) {
        placements[r] += placements[r - used];
      }
    }
  }

  // assignments[r] counts assignments of the first n arguments to any named
  // constants and all r required ranks. The last argument either uses an
  // existing choice, or is the sole user of one of the r required ranks.
  const assignments = Array(arity + 1).fill(0);
  assignments[0] = 1;
  for (let n = 1; n <= arity; ++n) {
    for (let r = n; r > 0; --r) {
      assignments[r] = (named + r) * assignments[r] + r * assignments[r - 1];
    }
    assignments[0] *= named;
  }
  return placements.reduce((sum, count, r) => sum + count * assignments[r], 0);
}

function* orders(arity, constants, max = 250000) {
  if (!Number.isInteger(arity) || arity < 1 || arity > 5) {
    throw new RangeError('arity must be an integer from 1 through 5');
  }
  if (!Array.isArray(constants)) throw new TypeError('constants must be an array');
  if (!Number.isSafeInteger(max) || max < 1) {
    throw new RangeError('max must be a positive safe integer');
  }
  const named = [...new Set(constants)];
  for (const value of named) {
    if (!Number.isInteger(value) || value < 0 || value > 255) {
      throw new RangeError('constants must contain only u8 integers');
    }
  }
  named.sort((a, b) => a - b);

  const gaps = [];
  let start = 0;
  for (const end of [...named, 256]) {
    if (end > start) gaps.push({ start, width: end - start, groups: [] });
    start = end + 1;
  }
  const count = classCount(arity, named.length, gaps);
  if (count > max) throw new RangeError(`${count} classes exceed the budget of ${max}`);

  const args = Array(arity);
  function* place(index, weight) {
    if (index === arity) {
      // Rank j must be at least start + j. All those lower bounds can be
      // attained together, giving the componentwise minimum of this class.
      for (const { start, groups } of gaps) {
        for (let j = 0; j < groups.length; ++j) {
          for (const i of groups[j]) args[i] = start + j;
        }
      }
      yield { args: args.slice(), weight };
      return;
    }

    for (const value of named) {
      args[index] = value;
      yield* place(index + 1, weight);
    }
    for (const { width, groups } of gaps) {
      // Each insertion is uniquely reversed by removing this argument,
      // deleting its rank only if the group becomes empty.
      for (const group of groups) {
        group.push(index);
        yield* place(index + 1, weight);
        group.pop();
      }
      const r = groups.length;
      if (r === width) continue;
      // Each gap contributes C(width, r) choices of actual values. Replace
      // this factor with C(width, r + 1). Even the numerator is at most
      // 256 ** 5, so the arithmetic stays exact.
      const nextWeight = weight * (width - r) / (r + 1);
      for (let j = 0; j <= r; ++j) {
        groups.splice(j, 0, [index]);
        yield* place(index + 1, nextWeight);
        groups.splice(j, 1);
      }
    }
  }
  yield* place(0, 1);
}

module.exports = { orders };
