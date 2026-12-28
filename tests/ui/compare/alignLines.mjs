/** Longest common subsequence of `before[from.before…]` and `after[from.after…]` as pairs of indexes. */
function commonPairs(before, after) {
  const width = after.length + 1;
  const lengths = new Uint32Array((before.length + 1) * width);
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      lengths[i * width + j] = before[i] === after[j]
        ? lengths[(i + 1) * width + j + 1] + 1
        : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
    }
  }
  const pairs = [];
  for (let i = 0, j = 0; i < before.length && j < after.length;) {
    if (before[i] === after[j]) pairs.push([i++, j++]);
    else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) i += 1;
    else j += 1;
  }
  return pairs;
}

/**
 * Aligns two lists of lines like a text diff. Returns the pairs of equal lines and,
 * between them, the blocks where the lists differ.
 */
export function alignLines(before, after) {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before.at(-1 - end) === after.at(-1 - end)) end += 1;

  const middle = commonPairs(before.slice(start, before.length - end), after.slice(start, after.length - end));
  const equal = [
    ...Array.from({ length: start }, (_, index) => [index, index]),
    ...middle.map(([i, j]) => [i + start, j + start]),
    ...Array.from({ length: end }, (_, index) => [before.length - end + index, after.length - end + index]),
  ];

  const blocks = [];
  let next = [0, 0];
  for (const [i, j] of [...equal, [before.length, after.length]]) {
    if (i > next[0] || j > next[1]) blocks.push({ before: [next[0], i], after: [next[1], j] });
    next = [i + 1, j + 1];
  }
  return { equal, blocks };
}
