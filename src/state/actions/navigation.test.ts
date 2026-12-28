import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openWorkspace } from '../testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function openWithTwoTasks() {
  const opened = await openWorkspace();
  opened.actions.addPaths(['C:\\one.mkv', 'C:\\two.mkv']);
  return { ...opened, ids: opened.state().tasks.map((task) => task.id) };
}

describe('navigation', () => {
  it('opens a feature with a fresh view and its own draft', async () => {
    const { state, actions } = await openWithTwoTasks();
    actions.setQuery('one');
    const { sequence } = state().panelRequest;
    actions.selectFeature('gif-image');
    expect(state()).toMatchObject({ featureId: 'gif-image', filter: 'all', query: '', panelRequest: { tab: 'input', sequence: sequence + 1, reveal: false } });
    expect(state().selectedIds.size).toBe(0);
    expect(state().draftsByFeature['gif-image']).toMatchObject({ outputFormat: 'gif', framerate: '15' });
  });

  it('keeps the draft of a feature that is opened again', async () => {
    const { state, actions } = await openWorkspace();
    actions.selectFeature('gif-image');
    actions.changeParameters({ framerate: '24' });
    actions.selectFeature('audio-tools');
    actions.selectFeature('gif-image');
    expect(state().draftsByFeature['gif-image']?.framerate).toBe('24');
  });

  it('makes repeated requests for the same tab distinct', async () => {
    const { state, actions } = await openWorkspace();
    actions.openPanel('audio');
    const first = state().panelRequest;
    actions.openPanel('audio');
    expect(first).toMatchObject({ tab: 'audio', reveal: true });
    expect(state().panelRequest).toEqual({ ...first, sequence: first.sequence + 1 });
  });

  it('returns to the draft on the main tab or a given one', async () => {
    const { state, actions } = await openWithTwoTasks();
    actions.editDraft();
    expect(state().selectedIds.size).toBe(0);
    expect(state().panelRequest).toMatchObject({ tab: 'video', reveal: true });
    actions.editDraft('output');
    expect(state().panelRequest.tab).toBe('output');
  });

  it('follows the guide and drops a selection from another feature', async () => {
    const { state, actions, ids } = await openWithTwoTasks();
    actions.followGuide();
    expect([...state().selectedIds]).toEqual([ids[0]]);
    expect(state().panelRequest).toMatchObject({ tab: 'video', reveal: true });
    actions.selectFeature('audio-tools');
    actions.toggleTask(ids[0], true);
    actions.followGuide();
    expect(state().selectedIds.size).toBe(0);
    expect(state().panelRequest.tab).toBe('audio');
  });

  it('clears the selection when the visible tasks change', async () => {
    const { state, actions, ids } = await openWithTwoTasks();
    actions.setFilter('queued');
    expect(state().selectedIds.size).toBe(0);
    actions.toggleTask(ids[1], true);
    actions.setQuery('one');
    expect(state().selectedIds.size).toBe(0);
    actions.toggleTask(ids[1], true);
    actions.clearFilters();
    expect(state()).toMatchObject({ filter: 'all', query: '' });
    expect(state().selectedIds.size).toBe(0);
  });
});
