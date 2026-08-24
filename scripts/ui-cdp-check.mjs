import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const port = Number(process.argv[2] || 9444);
const screenshotDirectory = path.resolve(process.argv[3] || '.artifacts/v12-ui-check');
await mkdir(screenshotDirectory, { recursive: true });

const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = pages.find((item) => item.type === 'page' && item.title === '大河工具箱');
if (!page?.webSocketDebuggerUrl) throw new Error('未找到大河工具箱 DevTools 页面');

const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let nextId = 0;
const pending = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const callbacks = pending.get(message.id);
  pending.delete(message.id);
  if (message.error) callbacks.reject(new Error(message.error.message));
  else callbacks.resolve(message.result);
});

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || '页面脚本执行失败');
  }
  return result.result.value;
}

async function wait(milliseconds) {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function screenshot(name) {
  const target = path.join(screenshotDirectory, `${name}.png`);
  const captured = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  await writeFile(target, Buffer.from(captured.data, 'base64'));
  return target;
}

await send('Page.enable');
await send('Runtime.enable');
await wait(600);

const engines = await evaluate(`window.desktopApi.detectEngines()`);
for (const name of ['ffmpeg', 'ffprobe', 'mkvmerge', 'mkvextract', 'mkvpropedit']) {
  const engine = engines.find((item) => item.name === name);
  if (engine?.state !== 'ready' || engine.source !== 'bundled') {
    throw new Error(`未正确加载内置 ${name}：${JSON.stringify(engine)}`);
  }
}

const taskReady = await evaluate(`(() => {
  const task = document.querySelector('.task-row');
  task?.click();
  const inputTab = [...document.querySelectorAll('.tabs-scroll button')].find(button => button.textContent?.includes('输入'));
  inputTab?.click();
  return Boolean(task && inputTab);
})()`);
if (!taskReady) throw new Error('没有找到资源演示任务或输入页签');
await wait(250);
await evaluate(`[...document.querySelectorAll('.resource-tabs button')].find(button => button.textContent?.includes('轨道'))?.click()`);
await wait(500);

const tracks = await evaluate(`(() => {
  const root = getComputedStyle(document.documentElement);
  return {
    tabs: [...document.querySelectorAll('.resource-tabs button')].map(button => button.textContent?.replace(/\\s+/g, ' ').trim()),
    rows: document.querySelectorAll('.track-row').length,
    selected: document.querySelectorAll('.track-row.is-selected').length,
    x: screenX,
    y: screenY,
    width: outerWidth,
    height: outerHeight,
    easeStandard: root.getPropertyValue('--ease-standard').trim(),
    easeEmphasized: root.getPropertyValue('--ease-emphasized').trim(),
    animation: getComputedStyle(document.querySelector('.parameter-content')).animationTimingFunction,
  };
})()`);
if (tracks.tabs.join('|') !== '轨道 4|附件 2|章节 3') throw new Error(`资源页签统计错误：${tracks.tabs.join('|')}`);
if (tracks.rows !== 4 || tracks.selected !== 4) throw new Error(`轨道列表状态错误：${JSON.stringify(tracks)}`);
if (!tracks.easeStandard.startsWith('cubic-bezier') || !tracks.easeEmphasized.startsWith('cubic-bezier')) {
  throw new Error('没有读取到统一的贝塞尔曲线变量');
}
const tracksScreenshot = await screenshot('tracks');

await evaluate(`[...document.querySelectorAll('.resource-tabs button')].find(button => button.textContent?.includes('附件'))?.click()`);
await wait(600);
const attachments = await evaluate(`(() => {
  const rows = [...document.querySelectorAll('.attachment-row')];
  return {
    rows: rows.length,
    selected: document.querySelectorAll('.attachment-row.is-selected').length,
    values: rows.map(row => [...row.querySelectorAll('input:not([type="checkbox"])')].map(input => input.value)),
    x: screenX,
    y: screenY,
    width: outerWidth,
    height: outerHeight,
    panelHeight: document.querySelector('.parameter-panel')?.getBoundingClientRect().height,
  };
})()`);
if (attachments.rows !== 2 || attachments.selected !== 2) throw new Error(`附件列表状态错误：${JSON.stringify(attachments)}`);
if (!attachments.values.some((values) => values.includes('DemoFont.ttf') && values.includes('font/ttf') && values.includes('演示字体'))) {
  throw new Error(`附件元数据没有完整显示：${JSON.stringify(attachments.values)}`);
}
const attachmentsScreenshot = await screenshot('attachments');

await evaluate(`(() => {
  const setValue = (input, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const rows = [...document.querySelectorAll('.attachment-row')];
  const firstFields = rows[0]?.querySelectorAll('input:not([type="checkbox"])');
  setValue(firstFields?.[0], 'DemoFont-Renamed.ttf');
  setValue(firstFields?.[2], '由 UI 自动化编辑');
  rows[1]?.querySelector('input[type="checkbox"]')?.click();
})()`);
await wait(250);

await evaluate(`[...document.querySelectorAll('.resource-tabs button')].find(button => button.textContent?.includes('章节'))?.click()`);
await wait(650);
const chapters = await evaluate(`(() => {
  const rows = [...document.querySelectorAll('.chapter-row')];
  return {
    editions: document.querySelectorAll('.chapter-edition').length,
    rows: rows.length,
    translations: document.querySelectorAll('.chapter-translation').length,
    levels: rows.map(row => Number(getComputedStyle(row).getPropertyValue('--chapter-depth'))),
    titles: [...document.querySelectorAll('.chapter-title input')].map(input => input.value),
    x: screenX,
    y: screenY,
    width: outerWidth,
    height: outerHeight,
    panelHeight: document.querySelector('.parameter-panel')?.getBoundingClientRect().height,
  };
})()`);
if (chapters.editions !== 1 || chapters.rows !== 3 || chapters.translations !== 1) {
  throw new Error(`章节树状态错误：${JSON.stringify(chapters)}`);
}
if (!chapters.titles.includes('序章') || !chapters.titles.includes('嵌套章节') || !chapters.levels.includes(1)) {
  throw new Error(`嵌套或多语言章节没有完整显示：${JSON.stringify(chapters)}`);
}
if (attachments.width < tracks.width || chapters.width < attachments.width || chapters.height < tracks.height) {
  throw new Error(`窗口没有随内容量展开：${JSON.stringify({ tracks, attachments, chapters })}`);
}
if (Math.abs(attachments.x - tracks.x) > 1 || Math.abs(attachments.y - tracks.y) > 1
  || Math.abs(chapters.x - tracks.x) > 1 || Math.abs(chapters.y - tracks.y) > 1) {
  throw new Error(`窗口切页时左上角发生漂移：${JSON.stringify({ tracks, attachments, chapters })}`);
}
const chaptersScreenshot = await screenshot('chapters');

await evaluate(`(() => {
  const input = document.querySelector('.chapter-title input');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, 'UI 编辑后的序章');
  input?.dispatchEvent(new Event('input', { bubbles: true }));
})()`);
await wait(250);
await evaluate(`[...document.querySelectorAll('.tabs-scroll button')].find(button => button.textContent?.includes('高级'))?.click()`);
await wait(450);
const command = await evaluate(`document.querySelector('.command-preview code')?.textContent ?? ''`);
if (!command.includes('--chapters') || !command.includes('运行时生成的章节 XML') || !command.includes('--attachments 1')) {
  throw new Error(`附件/章节编辑没有同步到命令预览：${command}`);
}

await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await wait(100);
await evaluate(`[...document.querySelectorAll('.tabs-scroll button')].find(button => button.textContent?.includes('输入'))?.click()`);
await wait(150);
const reducedMotion = await evaluate(`(() => ({
  matches: matchMedia('(prefers-reduced-motion: reduce)').matches,
  animationDuration: getComputedStyle(document.querySelector('.parameter-content')).animationDuration,
}))()`);
if (!reducedMotion.matches) throw new Error('减少动态效果媒体查询没有生效');
if (!reducedMotion.animationDuration.includes('1e-05') && reducedMotion.animationDuration !== '0.00001s') {
  throw new Error(`减少动态效果降级时长异常：${reducedMotion.animationDuration}`);
}

socket.close();
console.log(JSON.stringify({
  screenshots: { tracksScreenshot, attachmentsScreenshot, chaptersScreenshot },
  tracks,
  attachments,
  chapters,
  reducedMotion,
  editedCommand: command,
  engines: engines.filter((item) => ['ffmpeg', 'ffprobe', 'mkvmerge', 'mkvextract', 'mkvpropedit'].includes(item.name)),
}, null, 2));
