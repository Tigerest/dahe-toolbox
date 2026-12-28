/** Removes what is different in every run or every build and means nothing to a user. */

const REACT_ID = /_r_[0-9a-z]+_|:r[0-9a-z]+:|«r[0-9a-z]+»/g;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const HASHED_ASSET = /(assets\/[\w-]+?)-[\w-]{8}(\.\w+)/g;

/** Replaces each distinct id by its position of first use, so equal structures get equal ids. */
function numberIds(pattern, name) {
  const numbers = new Map();
  return (text) => text.replace(pattern, (id) => {
    if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
    return `<${name} ${numbers.get(id)}>`;
  });
}

function normaliseAttribute(name, value) {
  // Neither the order of class names nor the spaces between them matter.
  if (name === 'class') return value.split(/\s+/).filter(Boolean).sort().join(' ');
  return value.replace(HASHED_ASSET, '$1-<hash>$2');
}

export function normaliseDocument({ nodes, styles, styleNames }) {
  const numberReactIds = numberIds(REACT_ID, 'id');
  const normaliseNode = (node) => {
    if (node.text !== undefined) return node;
    const attributes = Object.entries(node.attributes)
      .map(([name, value]) => [name, numberReactIds(normaliseAttribute(name, value))])
      .filter(([name, value]) => name !== 'class' || value)
      .sort(([first], [second]) => first.localeCompare(second));
    return { ...node, attributes: Object.fromEntries(attributes) };
  };
  return { nodes: nodes.map(normaliseNode), styles, styleNames };
}

function normaliseTask(task, { startedAt, volatileProgress }) {
  const { speed, etaSeconds, ...lasting } = task;
  const createdNow = Date.parse(task.createdAt) >= startedAt;
  return {
    ...(volatileProgress ? lasting : task),
    ...(volatileProgress && ['running', 'cancelled', 'failed'].includes(task.status) && { progress: '<progress>' }),
    ...(createdNow && { createdAt: '<now>' }),
  };
}

export function normaliseWorkspace(workspace, options) {
  const tasks = workspace.tasks.map((task) => normaliseTask(task, options));
  const text = JSON.stringify({ ...workspace, tasks }).replace(/@ [0-9a-f]{8,}/gi, '@ …');
  return JSON.parse(numberIds(UUID, 'uuid')(text));
}
