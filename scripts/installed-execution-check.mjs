import { spawn } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const port = Number(process.argv[2] || 9450);
const output = path.resolve(process.argv[3] || '.artifacts/v12-portable-fixture/resource-demo_edited.mkv');
const screenshotPath = path.resolve(process.argv[4] || '.artifacts/v12-packaged-completed.png');
await mkdir(path.dirname(screenshotPath), { recursive: true });

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(stderr || `${command} 退出码 ${code}`)));
  });
}

const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = pages.find((item) => item.type === 'page' && item.title === '大河工具箱');
if (!page?.webSocketDebuggerUrl) throw new Error('未找到已安装大河工具箱页面');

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
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || '页面脚本执行失败');
  return result.result.value;
}

await send('Page.enable');
await send('Runtime.enable');
let ready = false;
for (let attempt = 0; attempt < 80; attempt += 1) {
  ready = await evaluate(`(() => {
    const button = document.querySelector('.primary-button');
    return document.querySelectorAll('.task-row').length === 1 && button && !button.disabled;
  })()`);
  if (ready) break;
  await new Promise((resolve) => setTimeout(resolve, 250));
}
if (!ready) throw new Error('打包程序未在时限内完成核心与 MKV 资源初始化');

const engines = await evaluate(`window.desktopApi.detectEngines()`);
for (const name of ['ffmpeg', 'ffprobe', 'mkvmerge', 'mkvextract', 'mkvpropedit']) {
  const engine = engines.find((item) => item.name === name);
  if (engine?.state !== 'ready' || engine.source !== 'bundled') throw new Error(`打包程序内置核心异常：${name} ${JSON.stringify(engine)}`);
}
await evaluate(`document.querySelector('.primary-button').click()`);

let terminal;
for (let attempt = 0; attempt < 160; attempt += 1) {
  terminal = await evaluate(`(() => ({
    completed: document.querySelectorAll('.status-badge.status-completed').length,
    failed: document.querySelectorAll('.status-badge.status-failed').length,
    statuses: [...document.querySelectorAll('.status-badge')].map(item => item.textContent?.trim()),
    errors: [...document.querySelectorAll('.scheme-cell small')].map(item => item.textContent?.trim()).filter(value => value?.startsWith('错误')),
  }))()`);
  if (terminal.completed === 1 || terminal.failed > 0) break;
  await new Promise((resolve) => setTimeout(resolve, 250));
}
if (terminal?.completed !== 1) throw new Error(`打包程序任务没有完成：${JSON.stringify(terminal)}`);

const captured = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
await writeFile(screenshotPath, Buffer.from(captured.data, 'base64'));
socket.close();

const outputBytes = (await stat(output)).size;
if (outputBytes <= 0) throw new Error('打包程序生成了空输出');
const mkvmerge = engines.find((item) => item.name === 'mkvmerge').path;
const mkvextract = engines.find((item) => item.name === 'mkvextract').path;
const identified = JSON.parse((await run(mkvmerge, ['-J', output])).stdout);
if (identified.tracks?.length !== 4) throw new Error(`打包程序封装输出轨道数错误：${identified.tracks?.length}`);
if (identified.attachments?.length !== 1) throw new Error(`打包程序附件删除结果错误：${identified.attachments?.length}`);
const attachment = identified.attachments[0];
if (attachment.file_name !== 'DemoFont-Renamed.ttf' || attachment.description !== '由 UI 自动化编辑') {
  throw new Error(`打包程序附件元数据编辑失败：${JSON.stringify(attachment)}`);
}
const chapterXmlPath = `${output}.chapters.xml`;
await run(mkvextract, [output, 'chapters', chapterXmlPath]);
const chapterXml = await readFile(chapterXmlPath, 'utf8');
if (!chapterXml.includes('UI 编辑后的序章') || !chapterXml.includes('Prologue') || !chapterXml.includes('嵌套章节')) {
  throw new Error('打包程序没有写入编辑后的嵌套多语言章节');
}

console.log(JSON.stringify({
  screenshotPath,
  terminal,
  output: { path: output, bytes: outputBytes, tracks: identified.tracks.length, attachments: identified.attachments.length },
  editedAttachment: attachment,
  chapterChecks: ['UI 编辑后的序章', 'Prologue', '嵌套章节'],
  engines: engines.filter((item) => ['ffmpeg', 'ffprobe', 'mkvmerge', 'mkvextract', 'mkvpropedit'].includes(item.name)),
}, null, 2));
