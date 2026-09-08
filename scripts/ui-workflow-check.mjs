/** Real Electron UI regression. All fixtures and state are isolated under .artifacts. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';

const root = path.resolve('.artifacts', `workflow-check-${Date.now()}`);
const profile = path.join(root, 'profile');
const fixture = path.join(root, 'media');
await mkdir(root, { recursive: true });
const run = (command, args) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  child.once('error', reject);
  child.once('close', code => code === 0 ? resolve(output) : reject(Error(output)));
});
await run(process.execPath, ['scripts/prepare-v12-ui-fixture.mjs', fixture, profile]);
const fixtureState = JSON.parse(await readFile(path.join(profile, 'task-state.v1.json'), 'utf8'));
const emptyState = { ...fixtureState, tasks: [], selectedFeatureId: 'video-transcode' };
await writeFile(path.join(profile, 'task-state.v1.json'), JSON.stringify(emptyState));
const port = await new Promise(resolve => {
  const server = net.createServer(); server.listen(0, '127.0.0.1', () => { const value = server.address().port; server.close(() => resolve(value)); });
});
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
const packagedExecutable = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
const app = spawn(packagedExecutable ?? path.resolve('node_modules/electron/dist/electron.exe'), [...(packagedExecutable ? [] : ['.']), `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`], { windowsHide: true, env, stdio: ['ignore', 'ignore', 'pipe'] });
let stderr = ''; app.stderr.on('data', chunk => { stderr += chunk; });
let socket;
let closeTestWindow = async () => {};
let captureFailure = async () => {};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const checks = [];
const pageErrors = [];
async function waitFor(check, message, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { try { if (await check()) return; } catch {} await sleep(100); }
  throw Error(`Timed out: ${message}`);
}
try {
  let page;
  await waitFor(async () => { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); page = pages.find(item => item.type === 'page'); return page?.webSocketDebuggerUrl; }, 'Electron launch', packagedExecutable ? 60000 : 15000);
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') pageErrors.push(message.params.exceptionDetails.text);
    if (!message.id) return;
    const callback = pending.get(message.id); pending.delete(message.id);
    if (message.error) callback?.reject(Error(message.error.message)); else callback?.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++nextId; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  closeTestWindow = async () => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ id: ++nextId, method: 'Page.close' }));
    if (app.exitCode === null) await Promise.race([new Promise(resolve => app.once('exit', resolve)), sleep(3000)]);
  };
  const evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value; };
  const click = async (selector, text) => {
    await waitFor(() => evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(item => ${text ? `item.textContent.includes(${JSON.stringify(text)})` : 'true'}); return !!el && !el.disabled; })()`), `enabled ${selector} ${text || ''}`);
    const found = await evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(item => ${text ? `item.textContent.includes(${JSON.stringify(text)})` : 'true'}); if (!el || el.disabled) return false; el.click(); return true; })()`);
    assert(found, `Clickable ${selector} ${text || ''}`); await sleep(100);
  };
  const setValue = async (selector, value) => {
    await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el || el.matches(':disabled')) throw Error('Missing/enabled input: ' + ${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`);
    await sleep(100);
  };
  const screenshot = async name => { await sleep(350); const result = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(path.join(root, `${name}.png`), Buffer.from(result.data, 'base64')); };
  captureFailure = async () => {
    await screenshot('failure');
    await writeFile(path.join(root, 'failure-ui.txt'), await evaluate('document.body.innerText'));
  };
  const state = () => evaluate('window.desktopApi.loadTaskState()');
  const settledState = async () => {
    await sleep(500);
    await waitFor(() => evaluate(`document.querySelector('.status-bar')?.innerText.includes('工作区已自动保存')`), 'workspace auto-save settled');
    return state();
  };
  const row = index => `.task-row:nth-child(${index + 1})`;
  await send('Runtime.enable'); await send('Page.enable');
  // Keep animation frames running when another user window covers this test app.
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await waitFor(() => evaluate(`document.querySelector('.status-bar')?.innerText.includes('已自动保存')`), 'engine detection and hydration', 45000);
  const hardwareResult = await evaluate('window.desktopApi.detectFfmpegCapabilities()');
  const engineResult = await evaluate('window.desktopApi.detectEngines()');
  for (const name of ['ffmpeg', 'ffprobe', 'mkvmerge', 'mkvextract', 'mkvpropedit']) {
    assert(engineResult.some(engine => engine.name === name && engine.state === 'ready' && engine.source === 'bundled'), `bundled ${name} is ready`);
  }
  await writeFile(path.join(root, 'engines.json'), JSON.stringify(engineResult, null, 2));
  for (const encoder of ['h264_nvenc', 'hevc_nvenc']) {
    let baselineAvailable = false;
    try { await run(path.resolve('resources/engines/ffmpeg/ffmpeg.exe'), ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=30:d=0.1', '-frames:v', '1', '-c:v', encoder, '-f', 'null', '-']); baselineAvailable = true; } catch {}
    assert.equal(hardwareResult.hardware[encoder]?.available, baselineAvailable, `${encoder} detection agrees with real 720p initialization`);
  }
  await writeFile(path.join(root, 'hardware.json'), JSON.stringify(hardwareResult, null, 2));
  checks.push('Hardware detection agrees with real 720p NVENC initialization');
  assert.equal(await evaluate(`document.querySelectorAll('.feature-button').length`), 8);
  await screenshot('01-home');
  const emptyVisible = await evaluate(`(() => { const el = document.querySelector('.empty-state'); const box = el.getBoundingClientRect(); const viewport = el.parentElement.getBoundingClientRect(); return box.bottom <= viewport.bottom + 1; })()`);
  assert(emptyVisible, 'empty state fits its queue viewport');
  checks.push('Empty workspace and visible guidance');

  for (const label of ['转码压缩', '无损剪切', '视频合并', '音频工具', '字幕封装', 'MKV 封装编辑', '轨道提取', 'GIF 图片']) {
    await click('.feature-button', label);
    assert(await evaluate(`document.querySelector('.workflow-guide p').textContent.length > 15`));
    await click('.workflow-guide button');
    assert(await evaluate(`document.querySelector('.parameter-content') !== null`));
    await evaluate(`document.querySelector('.workspace-main').scrollTop = 0`);
    await screenshot(`page-${label}`);
    const expectedLayout = ['视频合并', 'MKV 封装编辑', '轨道提取'].includes(label) ? 'composition' : label === '转码压缩' ? 'batch' : 'focused';
    assert(await evaluate(`document.querySelector('.workbench-layout').classList.contains('layout-${expectedLayout}')`));
    if (label === '无损剪切') {
      assert(await evaluate(`document.querySelector('.time-editor') !== null`));
      await setValue('input[aria-label="剪辑起点"]', '00:00:01');
      await setValue('input[aria-label="剪辑终点"]', '00:00:03');
      await click('.feature-preset-choices button', '精确剪切');
      assert.equal(await evaluate(`document.querySelector('input[aria-label="剪辑起点"]').value`), '00:00:01');
      assert.equal(await evaluate(`document.querySelector('input[aria-label="剪辑终点"]').value`), '00:00:03');
    }
    if (label === '音频工具') {
      await click('.tabs-scroll button', '输出');
      await setValue('.parameter-field select', 'mp3');
      await click('.tabs-scroll button', '音频');
      assert.equal(await evaluate(`document.querySelector('.parameter-field select').value`), 'libmp3lame');
      await click('.parameter-field input[type="checkbox"]');
      await setValue('.parameter-field select', 'copy');
      assert.equal(await evaluate(`document.querySelector('.parameter-field input[type="checkbox"]').checked`), false);
      assert(await evaluate(`document.querySelector('.parameter-notice').textContent.includes('全部音轨')`));
      await click('.tabs-scroll button', '输出');
      assert.equal(await evaluate(`document.querySelector('.parameter-field select').value`), 'mka');
    }
    if (label === 'GIF 图片') {
      assert(await evaluate(`document.querySelector('select[aria-label="动图帧率"]') !== null`));
      await click('.feature-preset-choices button', '视频截图');
      assert(await evaluate(`document.querySelector('.editor-section-heading').textContent.includes('截图时刻') && !document.querySelector('select[aria-label="动图帧率"]')`));
    }
  }
  checks.push('All eight features have working guidance shortcuts');
  await click('.feature-button', '转码压缩');
  const source = path.join(fixture, 'base.mkv');
  const drop = async () => {
    await evaluate(`document.querySelector('.task-table-shell').scrollIntoView({ block: 'center' })`);
    const point = await evaluate(`(() => { const r = document.querySelector('.task-table-shell').getBoundingClientRect(); return {x:r.x + 100,y:r.y + 100}; })()`);
    const data = { items: [], files: [source], dragOperationsMask: 1 };
    await send('Input.dispatchDragEvent', { type: 'dragEnter', ...point, data });
    await send('Input.dispatchDragEvent', { type: 'dragOver', ...point, data });
    await send('Input.dispatchDragEvent', { type: 'drop', ...point, data });
    await sleep(500);
  };
  await drop(); await drop();
  const imported = await settledState();
  assert.equal(imported.tasks.length, 2, 'native file drop creates tasks');
  assert.notEqual(imported.tasks[0].outputPath, imported.tasks[1].outputPath, 'repeated import reserves new names');
  assert.equal(await evaluate(`document.querySelectorAll('.task-row.is-selected').length`), 1);
  checks.push('Real drag/drop import and collision-free repeated imports');

  const base = fixtureState.tasks[0];
  const make = (id, status = 'queued', overrides = {}) => ({ ...base, id, featureId: 'video-transcode', featureName: '视频转码与压缩', engine: 'ffmpeg', presetId: 'stream-copy', presetName: '快速重新封装', sources: [source], outputPath: path.join(fixture, `${id}.mkv`), status, progress: status === 'completed' ? 100 : 0, inspectionStatus: undefined, parameters: { ...base.parameters, overwrite: false, outputSuffix: `_${id}`, customInputArgs: id === 'run-a' ? '-re' : '' }, ...overrides });
  const fixtures = [make('run-a'), make('run-b'), make('audio-failed', 'failed', { featureId: 'audio-tools', featureName: '音频转换与提取', presetId: 'audio-flac', presetName: '无损 FLAC', error: '测试：上一次执行失败', progress: 42, speed: '2x' }), make('done', 'completed'), { ...base, parameters: { ...base.parameters, overwrite: false } }, make('merge', 'queued', { featureId: 'video-merge', featureName: '视频合并', presetId: 'merge-copy', presetName: '同规格无损合并', sources: [source, path.join(fixture, 'resource-demo.mkv')] })];
  await evaluate(`window.desktopApi.saveTaskState(${JSON.stringify({ ...emptyState, tasks: fixtures })})`);
  await send('Page.reload');
  await waitFor(() => evaluate(`document.querySelectorAll('.task-row').length === 6 && document.querySelector('.status-bar').innerText.includes('已自动保存')`), 'fixture hydration', 45000);

  await click(`${row(0)} input`); await click(`${row(2)} input`);
  assert(await evaluate(`document.querySelector('.parameter-notice').textContent.includes('不同功能')`));
  assert(await evaluate(`document.querySelector('.parameter-fields').disabled`));
  await click('.parameter-scope button');
  await click(`${row(0)} input`); await click(`${row(1)} input`);
  assert.equal(await evaluate(`document.querySelectorAll('.task-row.is-selected').length`), 2, 'two tasks selected for batch edit');
  await click('.tabs-scroll button', '视频');
  await setValue('.parameter-field select', 'libx264');
  await setValue('.parameter-field input[type="range"]', '18');
  assert.equal(await evaluate(`document.querySelector('.parameter-field input[type="range"]').value`), '18', 'quality edit reflected in renderer');
  await waitFor(async () => (await state()).tasks[0].parameters.quality === 18, 'batch parameters persisted');
  const batch = await settledState();
  assert.equal(batch.tasks[0].parameters.quality, 18); assert.equal(batch.tasks[1].parameters.quality, 18); assert.equal(batch.tasks[2].parameters.quality, 23);
  checks.push('Mixed features blocked; same-feature edits apply only to selected tasks');

  await setValue('.task-search input', 'audio-failed');
  await waitFor(() => evaluate(`document.querySelectorAll('.task-row').length === 1`), 'search results');
  await click('.task-row button[aria-label="重试任务"]');
  const retried = await settledState();
  const retry = retried.tasks.find(task => task.id === 'audio-failed');
  assert.equal(retry.status, 'queued'); assert.equal(retry.progress, 0); assert.equal(retry.error, undefined); assert.equal(retry.speed, undefined);
  await click('.queue-actions button', '移除所选');
  assert.equal((await settledState()).tasks.length, 5);
  await click('.status-bar button', '撤销移除');
  assert.equal((await settledState()).tasks.length, 6);
  checks.push('Search, retry cleanup, batch removal and undo');

  await setValue('.task-search input', 'done.mkv');
  await click('.task-row');
  assert(await evaluate(`document.querySelector('.parameter-notice').textContent.includes('已完成')`));
  await setValue('.task-search input', '同规格无损合并');
  await click('.task-row');
  assert(await evaluate(`document.querySelector('.input-source-heading').textContent.includes('合并顺序')`));
  await click('.input-source-row button[title="向后移动"]');
  assert.equal((await settledState()).tasks.find(task => task.id === 'merge').sources[0], path.join(fixture, 'resource-demo.mkv'));
  checks.push('Completed task protection and merge input reordering');

  await setValue('.task-search input', 'MKV 封装与轨道');
  await click('.task-row');
  await waitFor(() => evaluate(`document.querySelectorAll('.track-row').length === 4`), 'MKV inspection');
  await click('.resource-tabs button', '附件');
  assert.equal(await evaluate(`document.querySelectorAll('.attachment-row').length`), 2);
  await screenshot('02-mkv-attachments');
  await click('.resource-tabs button', '章节');
  assert.equal(await evaluate(`document.querySelectorAll('.chapter-row').length`), 3);
  await screenshot('03-mkv-chapters');
  checks.push('MKV tracks, attachments and nested chapters remain reachable');

  await click('.resource-tabs button', '轨道');
  assert(await evaluate(`!![...document.querySelectorAll('.track-import-toolbar button')].find(el => el.textContent.includes('添加轨道'))`));
  const originalMkv = (await settledState()).tasks.find(task => task.engine === 'mkvmerge');
  const subtitlePath = path.join(fixture, 'subtitle.srt');
  const dropTracks = async () => {
    await evaluate(`document.querySelector('.track-row').scrollIntoView({ block: 'center' })`);
    const point = await evaluate(`(() => { const r = document.querySelector('.track-row').getBoundingClientRect(); return {x:r.x + 120,y:r.y + 20}; })()`);
    const data = { items: [], files: [subtitlePath], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver']) await send('Input.dispatchDragEvent', { type, ...point, data });
    await waitFor(() => evaluate(`!!document.querySelector('.track-drop-overlay')`), 'track drop feedback visible across track rows');
    await screenshot('11-track-drop-feedback');
    await send('Input.dispatchDragEvent', { type: 'drop', ...point, data });
    await sleep(500);
  };
  await dropTracks();
  await waitFor(() => evaluate(`document.querySelectorAll('.track-row').length === 5`), 'appended subtitle track');
  await dropTracks();
  assert.equal(await evaluate(`document.querySelectorAll('.track-row').length`), 5, 'duplicate append is ignored');
  assert.equal((await settledState()).tasks.length, 6, 'track drop modifies current task without creating a queue item');
  await click('button[aria-label="移除轨道 0:2"]');
  assert(await evaluate(`!!document.querySelector('button[aria-label="恢复轨道 0:2"]')`));
  await click('button[aria-label="恢复轨道 0:2"]');
  await click('button[aria-label="移除轨道 0:2"]');
  const appended = (await settledState()).tasks.find(task => task.engine === 'mkvmerge');
  assert.equal(appended.sources.length, 2);
  assert.equal(appended.trackOptions.filter(track => track.selected).length, 4);
  assert.deepEqual(appended.chapterEditions, originalMkv.chapterEditions);
  assert.deepEqual(appended.attachmentOptions, originalMkv.attachmentOptions);
  checks.push('Append external subtitle to current task, deduplicate, remove and restore tracks');

  await evaluate(`document.querySelector('.panel-resize-handle').scrollIntoView({ block: 'center' })`);
  const beforeResize = await evaluate(`document.querySelector('.parameter-panel').getBoundingClientRect().height`);
  const grip = await evaluate(`(() => { const r = document.querySelector('.panel-resize-handle').getBoundingClientRect(); return {x:r.x + r.width / 2,y:r.y + r.height / 2}; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...grip, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: grip.x, y: grip.y - 120, button: 'left', buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: grip.x, y: grip.y - 120, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(250);
  const draggedHeight = await evaluate(`document.querySelector('.parameter-panel').getBoundingClientRect().height`);
  assert(draggedHeight >= beforeResize + 115, 'drag expands editor');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 });
  await sleep(300);
  const resizedHeight = await evaluate(`document.querySelector('.parameter-panel').getBoundingClientRect().height`);
  assert(resizedHeight > draggedHeight, 'keyboard expands editor');
  await screenshot('09-expanded-track-editor');
  await send('Page.reload');
  await waitFor(() => evaluate(`document.querySelector('.parameter-panel')?.dataset.feature === 'mkv-workshop' && document.querySelectorAll('.task-row').length === 6`), 'resize persistence after reload');
  assert.equal(await evaluate(`document.querySelector('.parameter-panel').getBoundingClientRect().height`), resizedHeight);
  await setValue('.task-search input', 'MKV 封装与轨道'); await click('.task-row');
  await waitFor(() => evaluate(`document.querySelectorAll('.track-row').length === 5`), 'appended tracks persist after reload');
  await click('.panel-resize-toolbar button', '默认高度');
  await sleep(250);
  assert(await evaluate(`document.querySelector('.parameter-panel').getBoundingClientRect().height`) < resizedHeight);
  checks.push('Pointer and keyboard resizing, saved per-feature height and reset');

  await click('.queue-actions button', '开始所选');
  await waitFor(async () => (await state()).tasks.find(task => task.id === originalMkv.id).status === 'completed', 'real MKV append/remove execution');
  const muxedInfo = await evaluate(`window.desktopApi.inspectMedia(${JSON.stringify(appended.outputPath)})`);
  assert(muxedInfo.ok);
  assert.equal(muxedInfo.info.tracks.filter(track => track.type === 'audio').length, 1);
  assert.equal(muxedInfo.info.tracks.filter(track => track.type === 'subtitles').length, 2);
  assert.equal(muxedInfo.info.attachments.length, 2);
  assert.equal(muxedInfo.info.chapterEditions.length, originalMkv.chapterEditions.length);
  const sourceInfo = await evaluate(`window.desktopApi.inspectMedia(${JSON.stringify(originalMkv.sources[0])})`);
  assert(sourceInfo.ok); assert.equal(sourceInfo.info.tracks.length, 4);
  checks.push('Real MKV output contains appended subtitle, excludes removed audio and preserves original resources');

  const firstMuxBytes = await readFile(appended.outputPath);
  const occupiedMuxPath = appended.outputPath.replace(/\.mkv$/i, '_2.mkv');
  const occupiedMuxBytes = Buffer.from('An existing export must not be overwritten.');
  await writeFile(occupiedMuxPath, occupiedMuxBytes);
  assert.deepEqual(await evaluate(`window.desktopApi.existingFiles(${JSON.stringify([occupiedMuxPath])})`), [occupiedMuxPath]);
  await click('.completed-edit-notice button', '重置并编辑');
  await waitFor(async () => (await state()).tasks.find(task => task.id === originalMkv.id).status === 'queued', 'reset output name checked on disk');
  const resetMux = (await settledState()).tasks.find(task => task.id === originalMkv.id);
  assert.equal(resetMux.status, 'queued'); assert.equal(resetMux.progress, 0);
  assert.notEqual(resetMux.outputPath, appended.outputPath);
  assert.notEqual(resetMux.outputPath, occupiedMuxPath);
  assert.equal(resetMux.parameters.overwrite, false);
  assert(resetMux.previousOutputs.includes(appended.outputPath));
  assert.deepEqual(resetMux.trackOptions, appended.trackOptions);
  assert.deepEqual(resetMux.chapterEditions, appended.chapterEditions);
  await click('button[aria-label="恢复当前预设参数"]');
  assert.equal((await settledState()).tasks.find(task => task.id === originalMkv.id).outputPath, resetMux.outputPath, 'restoring preset keeps the checked new filename');
  await send('Page.reload');
  await waitFor(() => evaluate(`document.querySelectorAll('.task-row').length === 6`), 'reset task persisted');
  await setValue('.task-search input', 'MKV 封装与轨道'); await click('.task-row');
  await waitFor(() => evaluate(`document.querySelectorAll('.track-row').length === 5`), 'reset resources restored');
  assert.deepEqual((await settledState()).tasks.find(task => task.id === originalMkv.id).previousOutputs, resetMux.previousOutputs);
  await setValue('.track-name input', '重置后继续编辑');
  await click('.queue-actions button', '开始所选');
  await waitFor(async () => (await state()).tasks.find(task => task.id === originalMkv.id).status === 'completed', 'reset MKV re-export');
  const secondMux = await evaluate(`window.desktopApi.inspectMedia(${JSON.stringify(resetMux.outputPath)})`);
  assert(secondMux.ok); assert(secondMux.info.tracks.some(track => track.name === '重置后继续编辑'));
  assert.deepEqual(await readFile(appended.outputPath), firstMuxBytes, 'reset and re-export preserves previous output file');
  assert.deepEqual(await readFile(occupiedMuxPath), occupiedMuxBytes, 'reset skips disk collisions and preserves unrelated output');
  checks.push('Completed MKV reset retains resources and output history after reload, skips disk collisions and re-exports after preset reset without replacing previous files');

  await setValue('.task-search input', 'run-a');
  await click('.task-row');
  await click('.queue-actions button', '开始所选');
  await waitFor(() => evaluate(`document.querySelector('.status-running') !== null`), 'real FFmpeg start');
  assert(await evaluate(`document.querySelector('.parameter-notice').textContent.includes('执行队列')`));
  assert(await evaluate(`document.querySelector('.parameter-fields').disabled`));
  await click('.task-row button[aria-label="取消任务"]');
  await waitFor(async () => (await state()).tasks.find(task => task.id === 'run-a').status === 'cancelled', 'real FFmpeg cancellation');
  await screenshot('04-cancelled');
  checks.push('Selected-only execution, immutable running parameters and cancellation');

  await setValue('.task-search input', 'run-b'); await click('.task-row');
  await click('.queue-actions button', '开始所选');
  await waitFor(async () => (await state()).tasks.find(task => task.id === 'run-b').status === 'completed', 'real FFmpeg completion');
  const finalState = await settledState();
  const completed = finalState.tasks.find(task => task.id === 'run-b');
  assert((await stat(completed.outputPath)).size > 0);
  assert.equal(finalState.tasks.find(task => task.id === 'merge').status, 'queued');
  checks.push('Real selected-only completion and output file verification');
  await click('.task-row.is-selected button[aria-label="重置并编辑"]');
  await waitFor(async () => (await state()).tasks.find(task => task.id === 'run-b').status === 'queued', 'video reset');
  const resetVideo = (await settledState()).tasks.find(task => task.id === 'run-b');
  assert.equal(resetVideo.status, 'queued'); assert.equal(resetVideo.parameters.quality, completed.parameters.quality);
  assert.notEqual(resetVideo.outputPath, completed.outputPath);
  assert(await evaluate(`!document.querySelector('.parameter-fields').disabled`));
  checks.push('Completed video row exposes reset and unlocks its existing parameters');

  await setValue('.task-search input', '');
  await click('.feature-button', '轨道提取');
  await drop();
  await waitFor(() => evaluate(`document.querySelectorAll('.track-row').length === 4`), 'extraction inspection');
  await click('.task-row.is-selected button[aria-label="复制任务"]');
  await click('.task-row:nth-last-child(2) input');
  await click('.tabs-scroll button', '概览');
  await setValue('.task-preset-picker select', 'extract-subtitle-all');
  const extractions = (await settledState()).tasks.filter(task => task.engine === 'mkvextract');
  assert.equal(extractions.length, 2);
  assert.notEqual(extractions[0].outputPath, extractions[1].outputPath);
  assert(extractions.every(task => task.trackOptions.filter(track => track.selected).every(track => track.type === 'subtitles')));
  checks.push('Changing copied extraction presets preserves unique output names');

  await click('.queue-actions button', '开始所选');
  await waitFor(async () => (await state()).tasks.filter(task => task.engine === 'mkvextract').every(task => task.status === 'completed'), 'real subtitle extraction before batch reset');
  let occupiedExtractionPath;
  for (let index = 2; !occupiedExtractionPath; index++) {
    const candidate = extractions[0].outputPath.replace(/(\.[^.]+)$/, `_${index}$1`);
    if (!extractions.some(task => task.outputPath === candidate)) occupiedExtractionPath = candidate;
  }
  const occupiedExtractionBytes = Buffer.from('An existing extracted subtitle must be preserved.');
  await writeFile(occupiedExtractionPath, occupiedExtractionBytes);
  await click('.queue-actions button', '重置已完成');
  await waitFor(async () => (await state()).tasks.filter(task => task.engine === 'mkvextract').every(task => task.status === 'queued'), 'batch extraction reset');
  const resetExtractions = (await settledState()).tasks.filter(task => task.engine === 'mkvextract');
  assert(resetExtractions.every(task => task.outputPath !== occupiedExtractionPath));
  await click('.tabs-scroll button', '概览');
  await setValue('.task-preset-picker select', 'extract-audio-all');
  await setValue('.task-preset-picker select', 'extract-subtitle-all');
  assert.deepEqual((await settledState()).tasks.filter(task => task.engine === 'mkvextract').map(task => task.outputPath), resetExtractions.map(task => task.outputPath), 'switching extraction presets keeps disk-checked output paths');
  await click('.queue-actions button', '开始所选');
  await waitFor(async () => (await state()).tasks.filter(task => task.engine === 'mkvextract').every(task => task.status === 'completed'), 'extraction re-export after switching presets');
  assert.deepEqual(await readFile(occupiedExtractionPath), occupiedExtractionBytes);
  checks.push('Batch extraction reset skips existing files and preserves its paths across preset changes and real re-export');

  await setValue('.task-search input', '');
  await click('.feature-button', '转码压缩');
  await send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 680, deviceScaleFactor: 1, mobile: false });
  await evaluate(`document.querySelector('.workspace-main').scrollTop = 0`);
  assert(await evaluate(`document.documentElement.scrollWidth <= innerWidth`));
  await screenshot('05-compact-queue');
  await evaluate(`document.querySelector('.parameter-panel').scrollIntoView({ block: 'end' })`);
  await click('.tabs-scroll button', '输出');
  assert(await evaluate(`(() => { const r = document.querySelector('.panel-output-location button').getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight; })()`));
  await screenshot('06-compact-parameters');
  await click('.feature-button', '无损剪切');
  await click('.workflow-guide button');
  await waitFor(() => evaluate(`(() => { const r = document.querySelector('.parameter-panel').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`), 'shortcut scrolls parameters into view');
  await send('Emulation.clearDeviceMetricsOverride');
  await click('.feature-button', 'MKV 封装编辑');
  await send('Emulation.setDeviceMetricsOverride', { width: 3840, height: 2088, deviceScaleFactor: 1, mobile: false });
  await evaluate(`document.querySelector('.workspace-main').scrollTop = 0`);
  await sleep(300);
  assert(await evaluate(`document.querySelector('.parameter-panel').getBoundingClientRect().height > 1300`), 'large display gives resources most space');
  assert(await evaluate(`document.querySelector('.task-table-shell').getBoundingClientRect().height < 260`), 'composition queue stays compact on large displays');
  await screenshot('10-large-resource-workspace');
  await send('Emulation.clearDeviceMetricsOverride');
  await evaluate(`document.querySelector('.workspace-main').scrollTop = 0`);
  await click('.title-settings');
  assert.equal(await evaluate(`document.activeElement.getAttribute('aria-label')`), '关闭核心检测');
  await screenshot('07-diagnostics');
  const failedCard = await evaluate(`document.querySelector('.hardware-details summary') !== null`);
  if (failedCard) { await click('.hardware-details summary'); assert(await evaluate(`document.querySelector('.hardware-details[open] pre').textContent.length > 10`)); }
  await click('.diagnostics-help button');
  await waitFor(() => evaluate(`!document.querySelector('.diagnostics-help button').disabled`), 'manual engine refresh', 45000);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await waitFor(() => evaluate(`!document.querySelector('[role="dialog"]')`), 'diagnostic Escape');
  checks.push('1080 × 680 layout, output controls and diagnostics');
  await click('.feature-button', '转码压缩');
  assert.deepEqual(pageErrors, []);
  await screenshot('08-final-workspace');
  await writeFile(path.join(root, 'results.json'), JSON.stringify({ checks, pageErrors, root }, null, 2));
  console.log(JSON.stringify({ passed: checks.length, checks, artifacts: root }, null, 2));
} catch (error) {
  await captureFailure().catch(() => {});
  await writeFile(path.join(root, 'failure.log'), `${error.stack}\n${stderr}`);
  console.error(`UI verification artifacts: ${root}`);
  throw error;
} finally {
  await closeTestWindow().catch(() => {}); socket?.close(); if (app.exitCode === null) app.kill();
}
