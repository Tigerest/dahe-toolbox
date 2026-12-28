const isContainer = (value) => typeof value === 'object' && value !== null;

/** Lists where two JSON values differ, as paths like `tasks[2].parameters.quality`. */
export function compareValues(before, after, path = '') {
  if (Object.is(before, after)) return [];
  if (!isContainer(before) || !isContainer(after) || Array.isArray(before) !== Array.isArray(after)) {
    return [{ path, before, after }];
  }
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const step = (key) => (Array.isArray(before) ? `[${key}]` : `${path && '.'}${key}`);
  return [...keys].flatMap((key) => compareValues(before[key], after[key], path + step(key)));
}
