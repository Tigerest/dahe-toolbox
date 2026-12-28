import { readFile, stat, writeFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import type { MediaTask, MkvAttachmentOption } from '../../shared/types';
import { createNewAttachmentOption } from '../../src/domain/resources';
import { describeWithEngines, runEngine } from './support/engines';
import { addResources, makeClip } from './support/media';
import { identify } from './support/probe';
import { exportTask } from './support/queue';
import { createMuxTask } from './support/tasks';
import { useWorkspace } from './support/workspace';

describeWithEngines('attachments', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    const bare = workspace.file('bare.mkv');
    source = workspace.file('episode.mkv');
    await makeClip(bare, 2);
    await addResources(bare, source, {
      attachments: [
        { name: 'font.ttf', description: 'original font', mimeType: 'font/ttf', content: 'FONT CONTENT' },
        { name: 'cover.jpg', description: 'remove me', mimeType: 'image/jpeg', content: 'COVER CONTENT' },
        { name: 'blob.bin', description: 'replace me', mimeType: 'application/octet-stream', content: 'OLD CONTENT' },
      ],
    });
  });

  /** Every attachment of a finished file as `[name, type, description, content]`. */
  async function readAttachments(filePath: string): Promise<string[][]> {
    const { attachments } = await identify(filePath);
    return Promise.all(attachments.map(async ({ id, file_name, content_type, description = '' }) => {
      const extracted = `${filePath}.${id}`;
      await runEngine('mkvextract', [filePath, 'attachments', `${id}:${extracted}`]);
      return [file_name, content_type, description, await readFile(extracted, 'utf8')];
    }));
  }

  async function taskWithEdits(edits: Record<string, Partial<MkvAttachmentOption>>): Promise<MediaTask> {
    const task = await createMuxTask([source]);
    return { ...task, attachmentOptions: task.attachmentOptions?.map((attachment) => ({ ...attachment, ...edits[attachment.fileName] })) };
  }

  it('keeps untouched attachments as they are', async () => {
    const task = await taskWithEdits({});
    await exportTask(task);

    expect(await readAttachments(task.outputPath)).toEqual([
      ['font.ttf', 'font/ttf', 'original font', 'FONT CONTENT'],
      ['cover.jpg', 'image/jpeg', 'remove me', 'COVER CONTENT'],
      ['blob.bin', 'application/octet-stream', 'replace me', 'OLD CONTENT'],
    ]);
  });

  it('adds, removes, replaces and re-describes attachments', async () => {
    const replacement = workspace.file('replacement.bin');
    const note = workspace.file('新 note.txt');
    await writeFile(replacement, 'REPLACED CONTENT');
    await writeFile(note, 'NEW CONTENT');
    const task = await taskWithEdits({
      'font.ttf': { fileName: '字体 & "renamed".ttf', contentType: 'font/otf', description: '改过的说明' },
      'cover.jpg': { selected: false },
      'blob.bin': { fileName: 'blob-replaced.bin', replacementPath: replacement },
    });
    task.attachmentOptions!.push({ ...createNewAttachmentOption(note, (await stat(note)).size), description: 'new attachment' });
    await exportTask(task);

    expect((await readAttachments(task.outputPath)).sort()).toEqual([
      ['blob-replaced.bin', 'application/octet-stream', 'replace me', 'REPLACED CONTENT'],
      ['字体 & "renamed".ttf', 'font/otf', '改过的说明', 'FONT CONTENT'],
      ['新 note.txt', 'text/plain', 'new attachment', 'NEW CONTENT'],
    ].sort());
  });

  it('can remove every attachment', async () => {
    const task = await taskWithEdits({ 'font.ttf': { selected: false }, 'cover.jpg': { selected: false }, 'blob.bin': { selected: false } });
    await exportTask(task);

    expect((await identify(task.outputPath)).attachments).toEqual([]);
  });

  it('writes many long descriptions and names that begin with @', async () => {
    const fonts = workspace.file('fonts.mkv');
    const names = Array.from({ length: 160 }, (_, index) => `font-${index}.ttf`);
    await addResources(workspace.file('bare.mkv'), fonts, {
      attachments: names.map((name) => ({ name, description: '', mimeType: 'font/ttf', content: name })),
    });
    const task = await createMuxTask([fonts]);
    const description = '思源黑体 & "Source Han Sans" '.repeat(12).trim();
    task.attachmentOptions = task.attachmentOptions?.map((attachment) => ({ ...attachment, fileName: `@${attachment.fileName}`, description }));
    await exportTask(task);

    const { attachments } = await identify(task.outputPath);
    expect(attachments.map((attachment) => [attachment.file_name, attachment.description])).toEqual(names.map((name) => [`@${name}`, description]));
  });

  it('edits a font that two sources have in common', async () => {
    const [first, second] = ['first.mkv', 'second.mkv'].map((name) => workspace.file(name));
    const font = { name: 'shared.ttf', description: '', mimeType: 'font/ttf', content: 'SHARED' };
    await addResources(workspace.file('bare.mkv'), first, { attachments: [font] });
    await addResources(workspace.file('bare.mkv'), second, { attachments: [font, { ...font, name: 'other.ttf', content: 'OTHER' }] });
    const task = await createMuxTask([first, second]);
    task.attachmentOptions = task.attachmentOptions?.map((attachment) => ({ ...attachment, fileName: `new-${attachment.fileName}` }));
    await exportTask(task);

    expect((await readAttachments(task.outputPath)).map(([name, , , content]) => [name, content])).toEqual([['new-shared.ttf', 'SHARED'], ['new-other.ttf', 'OTHER']]);
  });

  it('changes the type of a shared font without touching the other attachments', async () => {
    const [first, second] = ['typed.mkv', 'untyped.mkv'].map((name) => workspace.file(name));
    const font = { name: 'shared.ttf', description: '', mimeType: 'font/ttf', content: 'SHARED' };
    await addResources(workspace.file('bare.mkv'), first, { attachments: [font] });
    await addResources(workspace.file('bare.mkv'), second, { attachments: [{ ...font, mimeType: 'application/octet-stream' }, { ...font, name: 'other.ttf', content: 'OTHER' }] });
    const task = await createMuxTask([first, second]);
    task.attachmentOptions![1].contentType = 'font/sfnt';
    await exportTask(task);

    expect(await readAttachments(task.outputPath)).toEqual([['shared.ttf', 'font/sfnt', '', 'SHARED'], ['other.ttf', 'font/ttf', '', 'OTHER']]);
  });

  it('changes only the edited one of two attachments that look the same', async () => {
    const twins = workspace.file('twins.mkv');
    const twin = { name: 'same.txt', description: '', mimeType: 'text/plain' };
    await addResources(workspace.file('bare.mkv'), twins, { attachments: [{ ...twin, content: 'FIRST' }, { ...twin, content: 'OTHER' }] });
    const task = await createMuxTask([twins]);
    task.attachmentOptions![1].fileName = 'second.txt';
    await exportTask(task);

    expect(await readAttachments(task.outputPath)).toEqual([
      ['same.txt', 'text/plain', '', 'FIRST'],
      ['second.txt', 'text/plain', '', 'OTHER'],
    ]);
  });
});
