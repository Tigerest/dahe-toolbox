import { spawn } from 'node:child_process';
import { access, copyFile, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, screen, shell } from 'electron';
import { ExecutionQueue, type ExecutionTask, type ExecutionTools } from './execution';
import { inspectWithMkvmerge } from './mkvInspection';
import { fitWindowBounds, interpolateBounds } from './windowSizing';

const MEDIA_EXTENSIONS = new Set([
  '.3gp', '.aac', '.ac3', '.aiff', '.ape', '.ass', '.avi', '.bmp', '.flac', '.flv', '.gif',
  '.jpeg', '.jpg', '.m2ts', '.m4a', '.m4v', '.mka', '.mkv', '.mov', '.mp3', '.mp4', '.mpeg',
  '.mpg', '.mts', '.ogg', '.opus', '.png', '.srt', '.ssa', '.sup', '.ts', '.vtt', '.wav',
  '.webm', '.webp', '.wmv',
]);

const STATE_FILE = 'task-state.v1.json';
const MAX_STATE_BYTES = 8 * 1024 * 1024;
const MAX_FOLDER_FILES = 5000;
const executionQueue = new ExecutionQueue();
const resizeTimers = new WeakMap<BrowserWindow, NodeJS.Timeout>();

type EngineName = 'ffmpeg' | 'ffprobe' | 'mpv' | 'mkvmerge' | 'mkvextract' | 'mkvpropedit';

interface EngineStatus {
  name: EngineName;
  state: 'ready' | 'missing' | 'error';
  source?: 'bundled' | 'system';
  path?: string;
  version?: string;
  error?: string;
}

function statePath(): string {
  return path.join(app.getPath('userData'), STATE_FILE);
}

function bundledEngineCandidates(name: EngineName): string[] {
  const executable = `${name}.exe`;
  const roots = app.isPackaged
    ? [process.resourcesPath]
    : [path.join(app.getAppPath(), 'resources'), app.getAppPath()];

  const family = name === 'ffmpeg' || name === 'ffprobe'
    ? 'ffmpeg'
    : name === 'mpv'
      ? 'mpv'
      : 'mkvtoolnix';

  return roots.map((root) => path.join(root, 'engines', family, executable));
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function firstLine(value: string): string {
  return value.split(/\r?\n/, 1)[0]?.trim() ?? '';
}

async function runVersion(command: string, name: EngineName): Promise<{ ok: boolean; version?: string; error?: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, name === 'ffmpeg' || name === 'ffprobe' ? ['-version'] : ['--version'], {
      windowsHide: true,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    const limit = 32 * 1024;
    const timer = setTimeout(() => {
      child.kill();
      resolve({ ok: false, error: '版本检测超时' });
    }, 4000);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < limit) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < limit) stderr += chunk.toString('utf8');
    });
    child.once('error', (error) => {
      clearTimeout(timer);
      resolve({ ok: false, error: error.message });
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      const output = firstLine(stdout) || firstLine(stderr);
      resolve(code === 0
        ? { ok: true, version: output || '已检测到' }
        : { ok: false, error: output || `退出码 ${code ?? 'unknown'}` });
    });
  });
}

async function detectEngine(name: EngineName): Promise<EngineStatus> {
  for (const candidate of bundledEngineCandidates(name)) {
    if (!await exists(candidate)) continue;
    const result = await runVersion(candidate, name);
    return result.ok
      ? { name, state: 'ready', source: 'bundled', path: candidate, version: result.version }
      : { name, state: 'error', source: 'bundled', path: candidate, error: result.error };
  }

  const result = await runVersion(name, name);
  return result.ok
    ? { name, state: 'ready', source: 'system', path: name, version: result.version }
    : { name, state: 'missing', error: result.error };
}

async function runCapture(command: string, args: string[], timeoutMs = 8000): Promise<{ code: number | null; stdout: string; stderr: string; error?: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const limit = 2 * 1024 * 1024;
    let settled = false;
    const finish = (value: { code: number | null; stdout: string; stderr: string; error?: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ code: null, stdout, stderr, error: '检测超时' });
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => { if (stdout.length < limit) stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk: Buffer) => { if (stderr.length < limit) stderr += chunk.toString('utf8'); });
    child.once('error', (error) => finish({ code: null, stdout, stderr, error: error.message }));
    child.once('close', (code) => finish({ code, stdout, stderr }));
  });
}

async function detectFfmpegCapabilities() {
  const ffmpeg = await detectEngine('ffmpeg');
  if (ffmpeg.state !== 'ready' || !ffmpeg.path) {
    return { state: 'missing' as const, encoders: [], hardware: {}, error: ffmpeg.error ?? '未检测到 FFmpeg' };
  }

  const listing = await runCapture(ffmpeg.path, ['-hide_banner', '-encoders']);
  if (listing.code !== 0) {
    return { state: 'error' as const, encoders: [], hardware: {}, error: listing.error ?? listing.stderr };
  }
  const encoderOutput = `${listing.stdout}\n${listing.stderr}`;
  const encoders = [...encoderOutput.matchAll(/^\s*[VASFSXBD.]{6}\s+([^\s]+)/gm)]
    .map((match) => match[1])
    .filter((name) => name !== '=');
  const hardwareNames = ['h264_nvenc', 'hevc_nvenc', 'h264_qsv', 'hevc_qsv', 'h264_amf', 'hevc_amf'];
  const hardware: Record<string, { compiled: boolean; available: boolean; error?: string }> = {};

  for (const encoder of hardwareNames) {
    const compiled = encoders.includes(encoder);
    if (!compiled) {
      hardware[encoder] = { compiled: false, available: false, error: '当前 FFmpeg 构建未包含此编码器' };
      continue;
    }
    const probe = await runCapture(ffmpeg.path, [
      '-hide_banner', '-loglevel', 'error',
      // Small frames can be rejected by otherwise healthy hardware encoders.
      '-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=30:d=0.1',
      '-frames:v', '1', '-c:v', encoder, '-f', 'null', '-',
    ], 10000);
    const message = [probe.error, probe.stderr || probe.stdout].filter(Boolean).join('\n').trim().slice(0, 2400);
    hardware[encoder] = { compiled: true, available: probe.code === 0, error: probe.code === 0 ? undefined : message || '硬件初始化失败' };
  }

  return {
    state: 'ready' as const,
    path: ffmpeg.path,
    encoders,
    hardware,
    fallbacks: {
      h264_nvenc: 'libx264', h264_qsv: 'libx264', h264_amf: 'libx264',
      hevc_nvenc: 'libx265', hevc_qsv: 'libx265', hevc_amf: 'libx265',
    },
  };
}

function isExecutionTask(value: unknown): value is ExecutionTask {
  if (!value || typeof value !== 'object') return false;
  const task = value as Partial<ExecutionTask> & { previousOutputs?: string[] };
  if (typeof task.id !== 'string' || task.id.length > 200) return false;
  if (!['ffmpeg', 'mkvmerge', 'mkvextract'].includes(task.engine ?? '')) return false;
  if (!Array.isArray(task.sources) || !task.sources.length || task.sources.length > 200) return false;
  if (!task.sources.every((source) => typeof source === 'string' && path.isAbsolute(source))) return false;
  if (typeof task.outputPath !== 'string' || !path.isAbsolute(task.outputPath)) return false;
  if (task.previousOutputs != null && (!Array.isArray(task.previousOutputs) || task.previousOutputs.length > 20000 || !task.previousOutputs.every((item) => typeof item === 'string' && path.isAbsolute(item)))) return false;
  if (!task.parameters || typeof task.parameters !== 'object') return false;
  if (task.trackOptions != null) {
    if (!Array.isArray(task.trackOptions) || task.trackOptions.length > 1000) return false;
    if (!task.trackOptions.every((track) => {
      if (!track || typeof track !== 'object') return false;
      if (!Number.isInteger(track.sourceIndex) || track.sourceIndex < 0 || track.sourceIndex >= task.sources!.length) return false;
      if (!Number.isInteger(track.id) || track.id < 0 || track.id > 100000) return false;
      if (!['video', 'audio', 'subtitles', 'buttons', 'unknown'].includes(track.type)) return false;
      if (typeof track.selected !== 'boolean' || typeof track.defaultTrack !== 'boolean' || typeof track.forcedTrack !== 'boolean') return false;
      if (typeof track.language !== 'string' || track.language.length > 40) return false;
      if (typeof track.name !== 'string' || track.name.length > 500) return false;
      return track.outputPath == null || (typeof track.outputPath === 'string' && path.isAbsolute(track.outputPath));
    })) return false;
  }
  if (task.attachmentOptions != null) {
    if (!Array.isArray(task.attachmentOptions) || task.attachmentOptions.length > 2000) return false;
    if (!task.attachmentOptions.every((attachment) => {
      if (!attachment || typeof attachment !== 'object') return false;
      if (typeof attachment.key !== 'string' || attachment.key.length > 300) return false;
      if (typeof attachment.selected !== 'boolean' || typeof attachment.isNew !== 'boolean') return false;
      if (typeof attachment.fileName !== 'string' || attachment.fileName.length > 500) return false;
      if (typeof attachment.contentType !== 'string' || attachment.contentType.length > 200) return false;
      if (attachment.description != null && (typeof attachment.description !== 'string' || attachment.description.length > 1000)) return false;
      if (typeof attachment.size !== 'number' || !Number.isFinite(attachment.size) || attachment.size < 0) return false;
      if (attachment.isNew) {
        if (attachment.sourceIndex !== -1 || typeof attachment.externalPath !== 'string' || !path.isAbsolute(attachment.externalPath)) return false;
      } else if (!Number.isInteger(attachment.sourceIndex) || attachment.sourceIndex < 0 || attachment.sourceIndex >= task.sources!.length
        || !Number.isInteger(attachment.id) || attachment.id < 0 || attachment.id > 100000) return false;
      if (attachment.replacementPath != null && (typeof attachment.replacementPath !== 'string' || !path.isAbsolute(attachment.replacementPath))) return false;
      return typeof attachment.originalFileName === 'string' && typeof attachment.originalContentType === 'string'
        && typeof attachment.originalDescription === 'string';
    })) return false;
  }
  if (task.chapterEditions != null && !isSafeChapterEditions(task.chapterEditions, task.sources.length)) return false;
  return true;
}

function isSafeChapterEditions(value: unknown, sourceCount: number): boolean {
  if (!Array.isArray(value) || value.length > 200) return false;
  let atomCount = 0;
  for (const edition of value) {
    if (!edition || typeof edition !== 'object') return false;
    if (typeof edition.key !== 'string' || edition.key.length > 500) return false;
    if (!Number.isInteger(edition.sourceIndex) || edition.sourceIndex < 0 || edition.sourceIndex >= sourceCount) return false;
    if (typeof edition.defaultEdition !== 'boolean' || typeof edition.hidden !== 'boolean' || typeof edition.ordered !== 'boolean') return false;
    if (!Array.isArray(edition.chapters)) return false;
    const queue = edition.chapters.map((atom: unknown) => ({ atom, depth: 0 }));
    while (queue.length) {
      const { atom, depth } = queue.shift()!;
      atomCount += 1;
      if (atomCount > 10000 || depth > 32 || !atom || typeof atom !== 'object') return false;
      const chapter = atom as Record<string, unknown>;
      if (typeof chapter.key !== 'string' || chapter.key.length > 1000) return false;
      if (typeof chapter.start !== 'string' || chapter.start.length > 40 || (chapter.end != null && (typeof chapter.end !== 'string' || chapter.end.length > 40))) return false;
      if (typeof chapter.hidden !== 'boolean' || typeof chapter.enabled !== 'boolean') return false;
      if (!Array.isArray(chapter.displays) || !chapter.displays.length || chapter.displays.length > 100) return false;
      if (!chapter.displays.every((display) => display && typeof display === 'object'
        && typeof display.key === 'string' && display.key.length <= 1200
        && typeof display.title === 'string' && display.title.length <= 1000
        && typeof display.language === 'string' && display.language.length <= 40
        && (display.languageIetf == null || (typeof display.languageIetf === 'string' && display.languageIetf.length <= 40))
        && (display.country == null || (typeof display.country === 'string' && display.country.length <= 8)))) return false;
      if (!Array.isArray(chapter.children) || chapter.children.length > 1000) return false;
      queue.push(...chapter.children.map((child) => ({ atom: child, depth: depth + 1 })));
    }
  }
  return true;
}

async function resolveExecutionTools(): Promise<ExecutionTools> {
  const names: EngineName[] = ['ffmpeg', 'ffprobe', 'mkvmerge', 'mkvextract', 'mkvpropedit'];
  const detected = await Promise.all(names.map(detectEngine));
  return Object.fromEntries(detected.filter((item) => item.state === 'ready' && item.path).map((item) => [item.name, item.path])) as ExecutionTools;
}

async function collectMediaFiles(root: string): Promise<string[]> {
  const result: string[] = [];
  const queue = [root];

  while (queue.length && result.length < MAX_FOLDER_FILES) {
    const current = queue.shift()!;
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) queue.push(fullPath);
      if (entry.isFile() && MEDIA_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        result.push(fullPath);
        if (result.length >= MAX_FOLDER_FILES) break;
      }
    }
  }

  return result;
}

function isSafePersistedState(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { version?: unknown; tasks?: unknown };
  return candidate.version === 1 && Array.isArray(candidate.tasks) && candidate.tasks.length <= 10000;
}

async function saveState(value: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if (!isSafePersistedState(value)) return { ok: false, error: '状态数据结构无效' };
    const content = JSON.stringify(value);
    if (Buffer.byteLength(content, 'utf8') > MAX_STATE_BYTES) {
      return { ok: false, error: '状态数据超过大小限制' };
    }

    const target = statePath();
    const temporary = `${target}.tmp`;
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(temporary, content, 'utf8');
    try {
      await rename(temporary, target);
    } catch {
      await copyFile(temporary, target);
      await unlink(temporary).catch(() => undefined);
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function registerIpc(): void {
  ipcMain.handle('dialog:select-files', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择媒体文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '媒体与字幕文件', extensions: [...MEDIA_EXTENSIONS].map((item) => item.slice(1)) },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle('dialog:select-folder-files', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择媒体文件夹',
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return [];
    return collectMediaFiles(result.filePaths[0]);
  });

  ipcMain.handle('dialog:select-output-directory', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择输出目录',
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? null : result.filePaths[0] ?? null;
  });

  ipcMain.handle('dialog:select-attachments', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择要写入 MKV 的附件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '字体与常见附件', extensions: ['ttf', 'otf', 'ttc', 'woff', 'woff2', 'jpg', 'jpeg', 'png', 'webp', 'xml', 'json', 'txt', 'cue'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    if (result.canceled) return [];
    return Promise.all(result.filePaths.slice(0, 200).map(async (filePath) => ({
      path: filePath,
      size: (await stat(filePath)).size,
    })));
  });

  ipcMain.handle('storage:load-task-state', async () => {
    try {
      const raw = await readFile(statePath(), 'utf8');
      const value: unknown = JSON.parse(raw);
      return isSafePersistedState(value) ? value : null;
    } catch {
      return null;
    }
  });

  ipcMain.handle('storage:save-task-state', (_event, value: unknown) => saveState(value));
  ipcMain.handle('files:existing', async (_event, paths: unknown) => {
    if (!Array.isArray(paths) || paths.length > 2000 || !paths.every((item) => typeof item === 'string' && item.length <= 8192 && path.isAbsolute(item))) throw new Error('文件路径列表无效');
    const checked = await Promise.all(paths.map(async (item: string) => {
      try { await stat(item); return item; }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ENOTDIR') return undefined; throw error; }
    }));
    return checked.filter((item): item is string => item !== undefined);
  });

  ipcMain.handle('engines:detect', async () => {
    const names: EngineName[] = ['ffmpeg', 'ffprobe', 'mpv', 'mkvmerge', 'mkvextract', 'mkvpropedit'];
    return Promise.all(names.map(detectEngine));
  });

  ipcMain.handle('ffmpeg:capabilities', () => detectFfmpegCapabilities());

  ipcMain.handle('media:inspect', async (_event, candidate: unknown) => {
    if (typeof candidate !== 'string' || !path.isAbsolute(candidate)) return { ok: false, error: '媒体文件路径无效' };
    try {
      if (!(await stat(candidate)).isFile()) return { ok: false, error: '识别目标不是文件' };
    } catch {
      return { ok: false, error: '媒体文件不存在或无法读取' };
    }
    const [mkvmerge, mkvextract] = await Promise.all([detectEngine('mkvmerge'), detectEngine('mkvextract')]);
    if (mkvmerge.state !== 'ready' || !mkvmerge.path) {
      return { ok: false, error: '未检测到可用的 mkvmerge 核心' };
    }
    if (mkvextract.state !== 'ready' || !mkvextract.path) {
      return { ok: false, error: '未检测到可用的 mkvextract 核心，无法安全读取章节' };
    }
    try {
      return { ok: true, info: await inspectWithMkvmerge(mkvmerge.path, candidate, mkvextract.path) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('tasks:start', async (event, values: unknown) => {
    if (!Array.isArray(values) || !values.every(isExecutionTask)) {
      return { accepted: false, error: '任务数据无效或包含不安全路径' };
    }
    const tools = await resolveExecutionTools();
    const sender = event.sender;
    return executionQueue.start(values, tools, (taskEvent) => {
      if (!sender.isDestroyed()) sender.send('tasks:event', taskEvent);
    });
  });

  ipcMain.handle('tasks:cancel', (_event, taskId: unknown) => {
    return typeof taskId === 'string' && executionQueue.cancel(taskId);
  });

  ipcMain.handle('media:preview', async (_event, candidate: unknown) => {
    if (typeof candidate !== 'string' || !path.isAbsolute(candidate)) return { ok: false, error: '预览文件路径无效' };
    try {
      if (!(await stat(candidate)).isFile()) return { ok: false, error: '预览目标不是文件' };
    } catch {
      return { ok: false, error: '预览文件不存在或无法读取' };
    }
    const mpv = await detectEngine('mpv');
    if (mpv.state !== 'ready' || !mpv.path) return { ok: false, error: '未检测到可用的 mpv 核心' };

    return new Promise<{ ok: boolean; error?: string }>((resolve) => {
      const child = spawn(mpv.path!, ['--force-window=yes', '--', candidate], {
        detached: true,
        windowsHide: false,
        shell: false,
        stdio: 'ignore',
      });
      child.once('spawn', () => {
        child.unref();
        resolve({ ok: true });
      });
      child.once('error', (error) => resolve({ ok: false, error: `mpv 启动失败：${error.message}` }));
    });
  });

  ipcMain.handle('shell:show-item', async (_event, candidate: unknown) => {
    if (typeof candidate !== 'string' || !path.isAbsolute(candidate)) return false;
    try {
      const info = await stat(candidate);
      if (info.isDirectory()) await shell.openPath(candidate);
      else shell.showItemInFolder(candidate);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('window:fit-content', (event, value: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window || window.isDestroyed()) return { applied: false, reason: 'window-missing' };
    if (!value || typeof value !== 'object') return { applied: false, reason: 'invalid-request' };
    const request = value as { width?: unknown; height?: unknown; reducedMotion?: unknown };
    if (typeof request.width !== 'number' || typeof request.height !== 'number'
      || !Number.isFinite(request.width) || !Number.isFinite(request.height)) return { applied: false, reason: 'invalid-size' };
    if (window.isMaximized() || window.isFullScreen()) return { applied: false, reason: 'managed-window' };
    const from = window.getBounds();
    const display = screen.getDisplayMatching(from);
    const to = fitWindowBounds(from, display.workArea, { width: request.width, height: request.height });
    const previous = resizeTimers.get(window);
    if (previous) clearInterval(previous);
    if (request.reducedMotion === true || (Math.abs(from.width - to.width) < 3 && Math.abs(from.height - to.height) < 3)) {
      window.setBounds(to, false);
      return { applied: true, bounds: to };
    }
    const startedAt = Date.now();
    const duration = 280;
    const timer = setInterval(() => {
      if (window.isDestroyed()) {
        clearInterval(timer);
        return;
      }
      const progress = Math.min(1, (Date.now() - startedAt) / duration);
      window.setBounds(interpolateBounds(from, to, progress), false);
      if (progress >= 1) {
        clearInterval(timer);
        resizeTimers.delete(window);
      }
    }, 16);
    resizeTimers.set(window, timer);
    return { applied: true, bounds: to };
  });
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#0b0f14',
    title: '大河工具箱',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0b0f14',
      symbolColor: '#cbd5e1',
      height: 44,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
    if (isMainFrame) console.error('[renderer] load failed', { errorCode, errorDescription, validatedUrl });
  });
  window.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error('[renderer] preload failed', { preloadPath, error });
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    console.error('[renderer] process gone', details);
  });
  window.webContents.on('console-message', (details) => {
    if (details.level === 'warning' || details.level === 'error') {
      console.error('[renderer] console', {
        level: details.level,
        message: details.message,
        line: details.lineNumber,
        sourceId: details.sourceId,
      });
    }
  });
  window.webContents.on('will-navigate', (event, targetUrl) => {
    const developmentUrl = process.env.VITE_DEV_SERVER_URL;
    if (developmentUrl && targetUrl.startsWith(developmentUrl)) return;
    if (targetUrl.startsWith('file://')) return;
    event.preventDefault();
  });

  const developmentUrl = process.env.VITE_DEV_SERVER_URL;
  if (developmentUrl) {
    void window.loadURL(developmentUrl).catch((error) => console.error('[renderer] loadURL rejected', error));
  } else {
    void window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
      .catch((error) => console.error('[renderer] loadFile rejected', error));
  }

  if (process.env.MEDIA_FORGE_DEVTOOLS === '1') {
    window.webContents.once('did-finish-load', () => window.webContents.openDevTools({ mode: 'detach' }));
  }

  return window;
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
