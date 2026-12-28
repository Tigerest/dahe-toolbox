import { alignLines } from './alignLines.mjs';

const range = ([from, to]) => Array.from({ length: to - from }, (_, index) => from + index);

function describe({ text, tag, attributes, state }) {
  if (text !== undefined) return JSON.stringify(text);
  const parts = Object.entries({ ...attributes, ...state }).map(([name, value]) => ` ${name}=${JSON.stringify(value)}`);
  return `<${tag}${parts.join('')}>`;
}

/** The index of each node's parent, or -1 for the root. */
function findParents(nodes) {
  const ancestors = [];
  return nodes.map(({ depth }, index) => {
    ancestors[depth] = index;
    return depth ? ancestors[depth - 1] : -1;
  });
}

const shortName = ({ tag, attributes }) => tag + (attributes.class ?? '').split(' ').filter(Boolean).map((name) => `.${name}`).join('');

/** The nearest element and up to two of its ancestors, like a CSS selector. */
function locate({ nodes, parents }, index) {
  const path = [];
  for (let position = index; position >= 0 && path.length < 3; position = parents[position]) {
    if (nodes[position].text === undefined) path.unshift(shortName(nodes[position]));
  }
  return path.join(' > ');
}

/** Pairs the elements of a changed block that kept their place, so their styles can still be compared. */
function pairChangedNodes(before, after, block) {
  const candidates = range(block.after);
  return range(block.before).flatMap((i) => {
    const match = candidates.findIndex((j) => before[i].tag === after[j].tag);
    if (match < 0) return [];
    const [j] = candidates.splice(0, match + 1).slice(-1);
    return [[i, j]];
  });
}

function compareStyle(before, after, styleNames) {
  if (before === after) return [];
  if (before === undefined || after === undefined) {
    const describePresence = (style) => (style === undefined ? 'absent' : 'present');
    return [{ property: 'generated content', before: describePresence(before), after: describePresence(after) }];
  }
  const [beforeValues, afterValues] = [before.split('\n'), after.split('\n')];
  return styleNames
    .map((property, index) => ({ property, before: beforeValues[index], after: afterValues[index] }))
    .filter((value) => value.before !== value.after);
}

/** The styles of an element and of its generated content, such as `::before`. */
function compareStyles(before, after, [i, j]) {
  const [beforeStyles, afterStyles] = [before.nodes[i].styles, after.nodes[j].styles];
  const parts = new Set([...Object.keys(beforeStyles), ...Object.keys(afterStyles)]);
  return [...parts].flatMap((part) => compareStyle(
    before.styles[beforeStyles[part]],
    after.styles[afterStyles[part]],
    before.styleNames,
  ).map((difference) => ({ where: locate(after, j) + part, ...difference })));
}

/** Equal elements in a different parent: the lists of lines agree, but the nesting does not. */
function findMoved(before, after, pairs) {
  const partners = new Map(pairs);
  return pairs
    .filter(([i, j]) => before.parents[i] >= 0 && partners.get(before.parents[i]) !== after.parents[j])
    .map(([i, j]) => ({
      where: locate(after, j),
      before: `inside ${locate(before, before.parents[i])}`,
      after: `inside ${locate(after, after.parents[j])}`,
    }));
}

function describeBlock(before, after, block, pairs) {
  const partners = new Map(pairs);
  const paired = new Set(partners.values());
  const changedOrRemoved = range(block.before).map((i) => ({
    where: locate(before, i),
    before: describe(before.nodes[i]),
    after: partners.has(i) ? describe(after.nodes[partners.get(i)]) : undefined,
  }));
  const added = range(block.after)
    .filter((j) => !paired.has(j))
    .map((j) => ({ where: locate(after, j), before: undefined, after: describe(after.nodes[j]) }));
  return [...changedOrRemoved, ...added];
}

/** Compares two normalised documents: their structure and the style of every element found in both. */
export function compareDocuments(beforeDocument, afterDocument) {
  const [before, after] = [beforeDocument, afterDocument].map((document) => ({ ...document, parents: findParents(document.nodes) }));
  const { equal, blocks } = alignLines(before.nodes.map(describe), after.nodes.map(describe));
  const changes = blocks.map((block) => ({ block, pairs: pairChangedNodes(before.nodes, after.nodes, block) }));
  const pairs = [...equal, ...changes.flatMap((change) => change.pairs)];
  const styled = pairs.filter(([i, j]) => before.nodes[i].styles && after.nodes[j].styles);
  return {
    structure: [
      ...changes.flatMap((change) => describeBlock(before, after, change.block, change.pairs)),
      ...findMoved(before, after, pairs),
    ],
    styles: styled.flatMap((pair) => compareStyles(before, after, pair)),
    elements: styled.length,
  };
}
