import { readFile, writeFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { inspectMedia } from '../../electron/mkv/identification';
import type { MkvChapterAtom, MkvChapterEdition } from '../../shared/types';
import { addChildChapter, changeChapter, patchDisplay } from '../../src/domain/chapters';
import { describeWithEngines, ENGINES, runEngine } from './support/engines';
import { addResources, makeClip } from './support/media';
import { probe } from './support/probe';
import { exportTask } from './support/queue';
import { createMuxTask } from './support/tasks';
import { useWorkspace } from './support/workspace';

/** Everything here except the times, the titles and the first language is unknown to the editor. */
const LINKED_CHAPTERS = `<?xml version="1.0"?><Chapters><EditionEntry><EditionFlagOrdered>1</EditionFlagOrdered><EditionFlagDefault>1</EditionFlagDefault>
<EditionDisplay><EditionString>导演剪辑版</EditionString><EditionLanguageIETF>zh</EditionLanguageIETF></EditionDisplay>
<ChapterAtom><ChapterTimeStart>00:00:00</ChapterTimeStart><ChapterTimeEnd>00:00:01</ChapterTimeEnd>
<ChapterSegmentUID format="hex">00112233445566778899aabbccddeeff</ChapterSegmentUID>
<ChapterDisplay><ChapterString>OP</ChapterString><ChapterLanguage>jpn</ChapterLanguage><ChapterLanguage>eng</ChapterLanguage></ChapterDisplay></ChapterAtom>
<ChapterAtom><ChapterTimeStart>00:00:01</ChapterTimeStart><ChapterTimeEnd>00:00:04</ChapterTimeEnd>
<ChapterDisplay><ChapterString>正片</ChapterString><ChapterLanguage>chi</ChapterLanguage></ChapterDisplay></ChapterAtom></EditionEntry></Chapters>`;

const SPECIAL_TITLES = [
  `汤姆 & "杰瑞" <第1话> 'A' > B`,
  'typed by hand: &amp; &lt;b&gt; &#65;',
];

describeWithEngines('chapters', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    const bare = workspace.file('bare.mkv');
    source = workspace.file('episode.mkv');
    await makeClip(bare, 4);
    await addResources(bare, source, {
      chapters: [
        { start: '00:00:00.000', end: '00:00:02.000', title: '原始开场' },
        { start: '00:00:02.000', title: '正片' },
      ],
    });
  });

  /** Exports a source with edited chapters and returns the new file. */
  async function exportChapters(input: string, edit: (editions: MkvChapterEdition[]) => MkvChapterEdition[]): Promise<string> {
    const task = await createMuxTask([input]);
    await exportTask({ ...task, chapterEditions: edit(task.chapterEditions ?? []) });
    return task.outputPath;
  }

  async function readChapters(filePath: string): Promise<MkvChapterAtom[]> {
    return (await inspectMedia(ENGINES, filePath)).chapterEditions[0].chapters;
  }

  async function titlesSeenByPlayers(filePath: string): Promise<Array<string | undefined>> {
    return (await probe(filePath)).chapters.map((chapter) => chapter.tags?.title);
  }

  it('reads the chapters of a source', async () => {
    const info = await inspectMedia(ENGINES, source);

    expect(info.chapterEntries).toBe(2);
    expect(info.chapterEditions).toHaveLength(1);
    expect(info.chapterEditions[0]).toMatchObject({
      defaultEdition: true,
      chapters: [
        { start: '00:00:00.000000000', end: '00:00:02.000000000', displays: [{ title: '原始开场', language: 'chi' }], children: [] },
        { start: '00:00:02.000000000', displays: [{ title: '正片', language: 'chi' }], children: [] },
      ],
    });
  });

  it('writes edited, translated and nested chapters', async () => {
    const edited = await exportChapters(source, (editions) => {
      const opening = editions[0].chapters[0];
      return changeChapter(editions, opening.key, (chapter) => {
        const renamed = addChildChapter(patchDisplay(chapter, chapter.displays[0].key, { title: '编辑后的开场' }));
        const nested = { ...renamed.children[0], start: '00:00:01.000', end: '00:00:01.500', hidden: true };
        return {
          ...renamed,
          displays: [...renamed.displays, { key: 'english', title: 'Edited Opening', language: 'eng' }],
          children: [patchDisplay(nested, nested.displays[0].key, { title: '嵌套段落', language: 'chi' })],
        };
      });
    });

    expect((await inspectMedia(ENGINES, edited)).chapterEntries).toBe(3);
    const [opening, feature] = await readChapters(edited);
    expect(opening.displays.map(({ title, language }) => [title, language])).toEqual([['编辑后的开场', 'chi'], ['Edited Opening', 'eng']]);
    expect(opening.children).toMatchObject([
      { start: '00:00:01.000000000', end: '00:00:01.500000000', hidden: true, enabled: true, displays: [{ title: '嵌套段落', language: 'chi' }] },
    ]);
    expect(feature.displays[0].title).toBe('正片');
  });

  it('keeps special characters in titles through two edits of the same film', async () => {
    const first = await exportChapters(source, (editions) => [{
      ...editions[0],
      chapters: editions[0].chapters.map((chapter, index) => patchDisplay(chapter, chapter.displays[0].key, { title: SPECIAL_TITLES[index] })),
    }]);
    expect(await titlesSeenByPlayers(first)).toEqual(SPECIAL_TITLES);

    const second = await exportChapters(first, (editions) => editions);
    expect((await readChapters(second)).map((chapter) => chapter.displays[0].title)).toEqual(SPECIAL_TITLES);
    expect(await titlesSeenByPlayers(second)).toEqual(SPECIAL_TITLES);
  });

  describe('of a source with linked segments', () => {
    let linked = '';

    async function chapterXmlOf(filePath: string): Promise<string> {
      const target = `${filePath}.xml`;
      await runEngine('mkvextract', [filePath, 'chapters', target]);
      return readFile(target, 'utf8');
    }

    beforeAll(async () => {
      linked = workspace.file('linked.mkv');
      const chapterFile = workspace.file('linked.xml');
      await writeFile(chapterFile, LINKED_CHAPTERS);
      await runEngine('mkvmerge', ['--output', linked, '--chapters', chapterFile, workspace.file('bare.mkv')]);
    });

    it('are written unchanged when the user leaves them alone', async () => {
      const exported = await chapterXmlOf(await exportChapters(linked, (editions) => editions));
      expect(exported).toBe(await chapterXmlOf(linked));
      for (const text of ['00112233445566778899aabbccddeeff', '导演剪辑版', '<ChapterLanguage>eng<']) expect(exported).toContain(text);
    });

    it('take the edits of the user', async () => {
      const edited = await exportChapters(linked, (editions) => changeChapter(editions, editions[0].chapters[0].key, (chapter) => (
        patchDisplay(chapter, chapter.displays[0].key, { title: '片头' })
      )));
      expect(await titlesSeenByPlayers(edited)).toContain('片头');
    });
  });

  it.each(['mp4', 'mov'])('reads and writes the chapters of an %s file', async (extension) => {
    const converted = workspace.file(`episode.${extension}`);
    await runEngine('ffmpeg', ['-v', 'error', '-i', source, '-map', '0:v', '-map', '0:a', '-c', 'copy', converted]);
    expect((await readChapters(converted)).map((chapter) => chapter.displays[0].title)).toEqual(['原始开场', '正片']);
    const renamed = await exportChapters(converted, (editions) => changeChapter(editions, editions[0].chapters[1].key, (chapter) => (
      patchDisplay(chapter, chapter.displays[0].key, { title: '第二段' })
    )));
    expect(await titlesSeenByPlayers(renamed)).toEqual(['原始开场', '第二段']);
  });

  it('reads and writes the chapters of an Opus file', async () => {
    const audio = workspace.file('book.opus');
    await runEngine('ffmpeg', ['-v', 'error', '-i', source, '-map', '0:a', '-c:a', 'libopus', audio]);
    expect((await readChapters(audio)).map((chapter) => chapter.displays[0].title)).toEqual(['原始开场', '正片']);
    expect(await titlesSeenByPlayers(await exportChapters(audio, (editions) => editions))).toEqual(['原始开场', '正片']);
  });

  /** Copies a file and replaces every occurrence of some bytes, to get what other programs write. */
  async function withBytes(original: string, target: string, before: Buffer, after: Buffer): Promise<string> {
    const content = await readFile(original);
    expect(content.includes(before)).toBe(true);
    for (let at = content.indexOf(before); at >= 0; at = content.indexOf(before, at + 1)) after.copy(content, at);
    await writeFile(target, content);
    return target;
  }

  it('reads the titles of an MP4 file in GBK', async () => {
    const [marked, plain] = [workspace.file('marked.mkv'), workspace.file('marked.mp4')];
    await addResources(workspace.file('bare.mkv'), marked, { chapters: [{ start: '00:00:00.000', title: 'ABCDEF' }] });
    await runEngine('ffmpeg', ['-v', 'error', '-i', marked, '-map', '0:v', '-c', 'copy', plain]);
    const gbk = await withBytes(plain, workspace.file('gbk.mp4'), Buffer.from('ABCDEF'), Buffer.from('b5dad2bbd5c2', 'hex'));
    expect((await readChapters(gbk)).map((chapter) => chapter.displays[0].title)).toEqual(['第一章']);
  });

  it('reads each title for itself when one was cut inside a character', async () => {
    const long = `ab${'一二三四五六七八九十'.repeat(12)}`;
    const [marked, cut] = [workspace.file('long.mkv'), workspace.file('long.mp4')];
    const chapters = ['开头', long, '结尾'].map((title, index) => ({ start: `00:00:0${index}.000`, title }));
    await addResources(workspace.file('bare.mkv'), marked, { chapters });
    await runEngine('ffmpeg', ['-v', 'error', '-i', marked, '-map', '0:v', '-c', 'copy', cut]);
    const titles = (await readChapters(cut)).map((chapter) => chapter.displays[0].title);
    expect([titles[0], titles[2]]).toEqual(['开头', '结尾']);
    expect(long.startsWith(titles[1])).toBe(true);
    expect(titles[1].length).toBeGreaterThan(80);
  });

  it('exports untouched chapters with a value that mkvmerge would refuse', async () => {
    const chapterFile = workspace.file('country.xml');
    const country = workspace.file('country.mkv');
    await writeFile(chapterFile, LINKED_CHAPTERS.replace('<ChapterLanguage>chi</ChapterLanguage>', '$&<ChapterCountry>cn</ChapterCountry>'));
    await runEngine('mkvmerge', ['--output', country, '--chapters', chapterFile, workspace.file('bare.mkv')]);
    const refused = await withBytes(country, workspace.file('refused.mkv'), Buffer.from('437e82636e', 'hex'), Buffer.from('437e827a7a', 'hex'));
    expect(await titlesSeenByPlayers(await exportChapters(refused, (editions) => editions))).toContain('正片');
  });

  it('exports a chapter without a length', async () => {
    const empty = workspace.file('empty-chapter.mkv');
    await addResources(workspace.file('bare.mkv'), empty, { chapters: [{ start: '00:00:01.000', end: '00:00:01.000', title: '标记' }] });
    expect((await readChapters(await exportChapters(empty, (editions) => editions)))[0].displays[0].title).toBe('标记');
  });

  it('removes all chapters when none are left in the editor', async () => {
    expect((await probe(await exportChapters(source, () => []))).chapters).toEqual([]);
  });
});
