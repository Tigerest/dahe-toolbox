import assert from 'node:assert/strict';
import { MEDIA } from '../lib/media.mjs';
import { createTask, createWorkspace } from '../lib/workspace.mjs';

const TEXT_FIELD = 'input:not([type="checkbox"])';

export default {
  workspace: ({ file }) => createWorkspace([createTask('mkv', 'resources', [file(MEDIA.resources)])], { featureId: 'mkv-workshop' }),

  async run({ app, page, check, screenshot }) {
    const windows = {};

    await check('Tracks, attachments and chapters are counted, and every track is kept', async () => {
      await page.click('.task-row');
      await page.click('.tabs-scroll button', '输入');
      await page.waitForCount('.track-row.is-selected', 4);
      const tabs = await page.evaluate(() => [...document.querySelectorAll('.resource-tabs button')].map((tab) => tab.textContent));
      assert.deepEqual(tabs, ['轨道 4', '附件 2', '章节 3']);
      windows.tracks = await app.settledWindow();
      await screenshot('tracks');
    });

    await check('Attachments show their name, type and description', async () => {
      await page.click('.resource-tabs button', '附件');
      assert.equal(await page.count('.attachment-row.is-selected'), 2);
      const fields = await page.evaluate(
        (selector) => [...document.querySelectorAll('.attachment-row')].map((row) => [...row.querySelectorAll(selector)].map((input) => input.value)),
        TEXT_FIELD,
      );
      assert.deepEqual(fields, [['DemoFont.ttf', 'font/ttf', '演示字体'], ['readme.txt', 'text/plain', '说明文件']]);
      windows.attachments = await app.settledWindow();
      await screenshot('attachments');
    });

    await check('Attachments can be renamed, described and left out', async () => {
      await page.fill(`.attachment-row:nth-child(1) label:nth-of-type(2) ${TEXT_FIELD}`, 'DemoFont-Renamed.ttf');
      await page.fill(`.attachment-row:nth-child(1) label:nth-of-type(4) ${TEXT_FIELD}`, '由 UI 自动化编辑');
      await page.click('.attachment-row:nth-child(2) input[type="checkbox"]');
      const [font, note] = (await app.savedTask('resources')).attachmentOptions;
      assert.deepEqual([font.fileName, font.contentType, font.description], ['DemoFont-Renamed.ttf', 'font/ttf', '由 UI 自动化编辑']);
      assert.deepEqual([font.selected, note.selected], [true, false]);
    });

    await check('Chapters show their nesting and their titles in every language', async () => {
      await page.click('.resource-tabs button', '章节');
      assert.equal(await page.count('.chapter-edition'), 1);
      const chapters = await page.evaluate(() => [...document.querySelectorAll('.chapter-row')].map((row) => ({
        title: row.querySelector('.chapter-title input').value,
        depth: Number(getComputedStyle(row).getPropertyValue('--chapter-depth')),
      })));
      assert.deepEqual(chapters, [{ title: '序章', depth: 0 }, { title: '嵌套章节', depth: 1 }, { title: '正片', depth: 0 }]);
      assert.equal(await page.value('.chapter-translation input[aria-label="备用章节标题"]'), 'Prologue');
      windows.chapters = await app.settledWindow();
      await screenshot('chapters');
    });

    await check('The window grows with its content and keeps its top left corner', async () => {
      const { tracks, attachments, chapters } = windows;
      const sizes = JSON.stringify(windows);
      assert(tracks.width <= attachments.width && attachments.width <= chapters.width, sizes);
      assert(tracks.height <= chapters.height, sizes);
      for (const { x, y } of [attachments, chapters]) {
        assert(Math.abs(x - tracks.x) <= 1 && Math.abs(y - tracks.y) <= 1, sizes);
      }
    });

    await check('A new chapter language drops the old IETF tag, and the old text brings it back', async () => {
      const readLanguages = async () => (await app.savedTask('resources')).chapterEditions[0].chapters[0].displays.map((title) => [title.language, title.languageIetf]);
      const original = await readLanguages();
      assert(original.length === 2 && original.every(([, tag]) => tag), JSON.stringify(original));
      for (const [index, selector] of ['.chapter-language input', 'input[aria-label="备用章节语言"]'].entries()) {
        await page.evaluate((query) => document.querySelector(query).focus(), selector);
        await page.fill(selector, 'rus');
        assert.deepEqual((await readLanguages())[index], ['rus', undefined]);
        for (const query of ['.chapter-title input', selector]) await page.evaluate((field) => document.querySelector(field).focus(), query);
        await page.fill(selector, original[index][0]);
      }
      assert.deepEqual(await readLanguages(), original);
    });

    await check('Edited chapters and attachments appear in the command', async () => {
      await page.fill('.chapter-title input', 'UI 编辑后的序章');
      await page.click('.tabs-scroll button', '高级');
      const command = await page.text('.command-preview code');
      for (const part of ['--chapters', '运行时生成的章节 XML', '--attachments 1']) assert(command.includes(part), `${part} in ${command}`);
    });

    await check('Motion uses the shared easing curves and almost stops when the system asks for less', async () => {
      const readMotion = () => {
        const root = getComputedStyle(document.documentElement);
        return {
          curves: ['--ease-standard', '--ease-emphasized'].map((name) => root.getPropertyValue(name).trim()),
          seconds: Number.parseFloat(getComputedStyle(document.querySelector('.parameter-content')).animationDuration),
        };
      };
      const usual = await page.evaluate(readMotion);
      usual.curves.forEach((curve) => assert.match(curve, /^cubic-bezier/));
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      const reduced = await page.evaluate(readMotion);
      assert(usual.seconds > 0.05 && reduced.seconds < 0.001, `${usual.seconds} s, reduced to ${reduced.seconds} s`);
    });
  },
};
