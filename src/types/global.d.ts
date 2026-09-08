import type { MediaSourceInfo } from '../domain/types';

declare global {
  interface DesktopEngineStatus {
    name: 'ffmpeg' | 'ffprobe' | 'mpv' | 'mkvmerge' | 'mkvextract' | 'mkvpropedit';
    state: 'ready' | 'missing' | 'error';
    source?: 'bundled' | 'system';
    path?: string;
    version?: string;
    error?: string;
  }

  interface DesktopApi {
    selectFiles(): Promise<string[]>;
    selectFolderFiles(): Promise<string[]>;
    selectOutputDirectory(): Promise<string | null>;
    selectAttachments(): Promise<Array<{ path: string; size: number }>>;
    getPathForFile(file: File): string;
    existingFiles(paths: string[]): Promise<string[]>;
    loadTaskState(): Promise<unknown>;
    saveTaskState(value: unknown): Promise<{ ok: boolean; error?: string }>;
    detectEngines(): Promise<DesktopEngineStatus[]>;
    detectFfmpegCapabilities(): Promise<FfmpegCapabilities>;
    inspectMedia(filePath: string): Promise<{ ok: true; info: MediaSourceInfo } | { ok: false; error: string }>;
    startTasks(tasks: unknown[]): Promise<{ accepted: boolean; error?: string }>;
    cancelTask(taskId: string): Promise<boolean>;
    previewMedia(filePath: string): Promise<{ ok: boolean; error?: string }>;
    onTaskEvent(listener: (event: TaskExecutionEvent) => void): () => void;
    showItem(filePath: string): Promise<boolean>;
    fitWindow(request: { width: number; height: number; reducedMotion: boolean }): Promise<{ applied: boolean; reason?: string; bounds?: { x: number; y: number; width: number; height: number } }>;
  }

  interface FfmpegCapabilities {
    state: 'ready' | 'missing' | 'error';
    path?: string;
    encoders: string[];
    hardware: Record<string, { compiled: boolean; available: boolean; error?: string }>;
    fallbacks?: Record<string, string>;
    error?: string;
  }

  interface TaskExecutionEvent {
    taskId: string;
    type: 'status' | 'progress' | 'log' | 'complete' | 'failed';
    status?: 'running' | 'completed' | 'failed' | 'cancelled';
    progress?: number;
    speed?: string;
    fps?: string;
    etaSeconds?: number;
    outputBytes?: number;
    message?: string;
    error?: string;
  }

  interface Window {
    desktopApi?: DesktopApi;
  }
}

export {};
