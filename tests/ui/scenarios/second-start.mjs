import assert from 'node:assert/strict';
import { MEDIA } from '../lib/media.mjs';
import { createTask, createWorkspace } from '../lib/workspace.mjs';

export default {
  workspace: ({ file }) => createWorkspace([createTask('transcode', 'kept', [file(MEDIA.video)])]),

  async run({ app, page, check }) {
    await check('A second start ends at once and leaves the open window as it is', async () => {
      const before = await app.savedWorkspace();
      assert.equal(await app.startAgain(), 0);
      assert.deepEqual(await app.savedWorkspace(), before);
      assert.equal(await page.count('.task-row'), 1);
    });
  },
};
