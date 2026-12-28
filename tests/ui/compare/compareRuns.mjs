import { compareDocuments } from './compareDocuments.mjs';
import { comparePictures, drawSideBySide } from './comparePictures.mjs';
import { compareValues } from './compareValues.mjs';
import { compareOutputs } from './outputs.mjs';

/** Collects equal changes from many states, so one cause is reported once. */
class ChangeGroups {
  #groups = new Map();

  add(state, { where, ...change }) {
    const key = JSON.stringify(change);
    const group = this.#groups.get(key) ?? { ...change, places: new Set(), states: new Set(), count: 0 };
    group.places.add(where);
    group.states.add(state);
    group.count += 1;
    this.#groups.set(key, group);
  }

  /** Widest changes first. */
  toList() {
    return [...this.#groups.values()]
      .map((group) => ({ ...group, places: [...group.places], states: [...group.states] }))
      .sort((first, second) => second.count - first.count);
  }
}

/**
 * One colour sets a dozen properties, so properties that changed alike are listed
 * together. The one that was written in the style sheet usually has the shortest name.
 */
function joinProperties(groups) {
  const joined = new Map();
  for (const { property, ...group } of groups) {
    const key = JSON.stringify(group);
    joined.set(key, { ...group, properties: [...(joined.get(key)?.properties ?? []), property] });
  }
  return [...joined.values()].map(({ properties, ...group }) => ({
    ...group,
    properties: properties.sort((first, second) => first.length - second.length),
  }));
}

function pairStates(lane, before, after, problems) {
  const partners = new Map(after.states.map((state) => [state.name, state]));
  const pairs = before.states.filter((state) => partners.has(state.name)).map((state) => [state, partners.get(state.name)]);
  const unpaired = before.states.length + after.states.length - pairs.length * 2;
  if (unpaired) problems.push(`${lane.name}: ${unpaired} states exist in only one build and were not compared`);
  return pairs;
}

function findProblems(lane, before, after) {
  const problems = [];
  if (before.failure) problems.push(`${lane.name}: stopped in the “before” build ${before.failure}`);
  if (after.failure) problems.push(`${lane.name}: stopped in the “after” build ${after.failure}`);
  for (const error of after.errors ?? []) {
    if (!before.errors?.includes(error)) problems.push(`${lane.name}: new page error: ${error}`);
  }
  return problems;
}

/** Compares the recorded states and exported files of two builds, lane by lane. */
export function compareRuns({ lanes, before, after }) {
  const counts = { states: 0, elements: 0, files: 0 };
  const structure = new ChangeGroups();
  const styles = new ChangeGroups();
  const data = new ChangeGroups();
  const files = new ChangeGroups();
  const pictures = [];
  const problems = [];

  lanes.forEach((lane, index) => {
    const [first, second] = [before[index], after[index]];
    problems.push(...findProblems(lane, first, second));
    for (const [oldState, newState] of pairStates(lane, first, second, problems)) {
      const { name } = oldState;
      const documents = compareDocuments(oldState.document, newState.document);
      documents.structure.forEach((change) => structure.add(name, change));
      documents.styles.forEach((change) => styles.add(name, change));
      compareValues(oldState.data, newState.data).forEach(({ path, ...change }) => data.add(name, { where: path, ...change }));
      const picture = comparePictures(oldState.picture, newState.picture);
      if (picture) {
        const { count, share, box } = picture;
        pictures.push({ state: name, count, share, box, sideBySide: drawSideBySide(picture) });
      }
      counts.states += 1;
      counts.elements += documents.elements;
    }
    const wasPlayedToItsEnd = !first.failure && !second.failure;
    if (wasPlayedToItsEnd) {
      compareOutputs(first.outputs, second.outputs).forEach(({ path, ...change }) => files.add(lane.name, { where: path, ...change }));
      counts.files += Object.keys(first.outputs).filter((name) => name in second.outputs).length;
    }
  });

  if (!counts.states || !counts.elements) problems.push('Nothing was compared');
  const changes = {
    structure: structure.toList(),
    styles: joinProperties(styles.toList()),
    data: data.toList(),
    files: files.toList(),
  };
  const isEqual = !problems.length && !pictures.length && Object.values(changes).every((list) => !list.length);
  return { isEqual, counts, problems, pictures, ...changes };
}
