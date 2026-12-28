const MAX_GROUPS = 25;
const MAX_NAMES = 3;
const MAX_VALUE_LENGTH = 300;

function shorten(value) {
  if (value === undefined) return '(nothing)';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text;
}

function listNames(names) {
  const shown = names.slice(0, MAX_NAMES).join(', ');
  return names.length > MAX_NAMES ? `${shown} and ${names.length - MAX_NAMES} more` : shown;
}

function formatGroup({ properties, before, after, places, states }) {
  const change = properties
    ? `  ${listNames(properties)}: ${shorten(before)} → ${shorten(after)}`
    : `  - ${shorten(before)}\n  + ${shorten(after)}`;
  return `${change}\n      at ${listNames(places)}\n      in ${listNames(states)}`;
}

function formatSection(title, groups, format = formatGroup) {
  if (!groups.length) return [];
  const hidden = groups.length - MAX_GROUPS;
  return [
    `${title}: ${groups.length}`,
    ...groups.slice(0, MAX_GROUPS).map(format),
    ...(hidden > 0 ? [`  … and ${hidden} more in differences.json`] : []),
    '',
  ];
}

function formatPicture({ state, count, share, box }) {
  const area = `${box.left},${box.top} – ${box.right},${box.bottom}`;
  return `  ${state}: ${count} pixels (${(share * 100).toFixed(2)} %) within ${area}`;
}

export function formatReport({ isEqual, counts, problems, structure, styles, pictures, data, files }) {
  return [
    ...formatSection('Incomplete comparison', problems, (problem) => `  ${problem}`),
    ...formatSection('Different elements and texts', structure),
    ...formatSection('Different computed styles', styles),
    ...formatSection('Different pictures', pictures, formatPicture),
    ...formatSection('Different saved workspaces or window sizes', data),
    ...formatSection('Different exported files', files),
    `Compared ${counts.states} states with ${counts.elements} elements and ${counts.files} exported files: ${isEqual ? 'no differences' : 'NOT EQUAL'}`,
  ].join('\n');
}
