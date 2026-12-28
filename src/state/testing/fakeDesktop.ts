import type { DesktopApi, EngineStatus, FfmpegCapabilities, TaskExecutionEvent } from '../../../shared/ipc';
import type { MediaSourceInfo, MediaTrackInfo } from '../../../shared/types';

export const READY_ENGINES: EngineStatus[] = (['ffmpeg', 'ffprobe', 'mpv', 'mkvmerge', 'mkvextract', 'mkvpropedit'] as const)
  .map((name) => ({ name, state: 'ready', source: 'bundled', path: `C:\\engines\\${name}.exe`, version: '1.0' }));

export const READY_CAPABILITIES: FfmpegCapabilities = {
  state: 'ready',
  encoders: ['libx264', 'libx265', 'h264_nvenc'],
  hardware: { h264_nvenc: { compiled: true, available: false, error: '驱动初始化失败' } },
  fallbacks: { h264_nvenc: 'libx264' },
};

function track(id: number, type: MediaTrackInfo['type'], codec: string, codecId: string): MediaTrackInfo {
  return { id, type, codec, codecId, language: 'und', name: '', defaultTrack: id === 0, forcedTrack: false, enabledTrack: true };
}

/** A file with a video, an audio and a subtitle track, one font and one chapter. */
export function mediaInfo(sourcePath: string): MediaSourceInfo {
  return {
    sourcePath,
    containerType: 'Matroska',
    tracks: [
      track(0, 'video', 'AVC/H.264', 'V_MPEG4/ISO/AVC'),
      track(1, 'audio', 'AAC', 'A_AAC'),
      track(2, 'subtitles', 'SubRip/SRT', 'S_TEXT/UTF8'),
    ],
    attachments: [{ id: 1, fileName: 'font.ttf', contentType: 'font/ttf', size: 100 }],
    chapterEntries: 1,
    chapterEditions: [{
      key: 'edition',
      sourceIndex: 0,
      defaultEdition: true,
      hidden: false,
      ordered: false,
      chapters: [{
        key: 'chapter',
        start: '00:00:00.000',
        hidden: false,
        enabled: true,
        displays: [{ key: 'display', title: '序章', language: 'chi' }],
        children: [],
      }],
    }],
  };
}

export interface FakeDesktop extends DesktopApi {
  /** Sends a task event to every current listener. */
  emit(event: TaskExecutionEvent): void;
  listenerCount(): number;
}

/** A desktop where every request succeeds at once and every dialog is cancelled, unless a test overrides it. */
export function createFakeDesktop(overrides: Partial<DesktopApi> = {}): FakeDesktop {
  const listeners = new Set<(event: TaskExecutionEvent) => void>();
  return {
    selectFiles: async () => [],
    selectFolderFiles: async () => [],
    selectOutputDirectory: async () => null,
    selectAttachments: async () => [],
    existingFiles: async () => [],
    loadTaskState: async () => null,
    saveTaskState: async () => ({ ok: true }),
    detectEngines: async () => READY_ENGINES,
    detectFfmpegCapabilities: async () => READY_CAPABILITIES,
    inspectMedia: async (filePath) => ({ ok: true, info: mediaInfo(filePath) }),
    previewMedia: async () => ({ ok: true }),
    startTasks: async () => ({ accepted: true }),
    cancelTask: async () => true,
    showItem: async () => true,
    fitWindow: async () => ({ applied: true }),
    getPathForFile: (file) => file.name,
    onTaskEvent: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    ...overrides,
    emit: (event) => listeners.forEach((listener) => listener(event)),
    listenerCount: () => listeners.size,
  };
}

export interface Deferred<Value> {
  promise: Promise<Value>;
  resolve(value: Value): void;
  reject(error: unknown): void;
}

/** A request the test answers by hand, to act while it is still pending. */
export function deferred<Value>(): Deferred<Value> {
  let resolve!: Deferred<Value>['resolve'];
  let reject!: Deferred<Value>['reject'];
  const promise = new Promise<Value>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}
