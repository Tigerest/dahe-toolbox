import { readFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import { describeWithEngines } from './support/engines';
import { makeEpisode } from './support/media';
import { probe } from './support/probe';
import { exportTask } from './support/queue';
import { createTask } from './support/tasks';
import { useWorkspace } from './support/workspace';

describeWithEngines('GIF and image export', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    source = workspace.file('episode.mkv');
    await makeEpisode(source, 3);
  });

  it('writes the chosen part as a GIF of the chosen size and frame rate', async () => {
    const task = createTask('gif-image', 'gif-balanced', [source], {
      resolution: '160:-2', framerate: '10', pixelFormat: 'source', subtitleMode: 'copy', trimStart: '00:01', trimEnd: '00:02',
    });
    await exportTask(task);

    const media = await probe(task.outputPath);
    expect(media.streams).toHaveLength(1);
    expect(media.streams[0]).toMatchObject({ codec_name: 'gif', width: 160, height: 90, avg_frame_rate: '10/1', nb_read_packets: '10' });
  });

  it('takes the screenshot at the requested time', async () => {
    const screenshot = async (trimStart: string): Promise<Buffer> => {
      const task = createTask('gif-image', 'thumbnail-jpg', [source], { trimStart });
      await exportTask(task);
      return readFile(task.outputPath);
    };
    const [early, late, lateAgain] = [await screenshot('00:00.500'), await screenshot('00:02'), await screenshot('00:02')];

    expect(late.equals(early)).toBe(false);
    expect(late.equals(lateAgain)).toBe(true);
  });
});
