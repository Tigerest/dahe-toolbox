import { describe, expect, it } from 'vitest';
import { resolveHardwareEncoder } from './hardware';
import type { FfmpegCapabilities } from '../../shared/ipc';
import type { MediaTask } from '../../shared/types';
import { DEFAULT_PARAMETERS } from './features';

const task: MediaTask = {
  id: 'hardware-task', featureId: 'video-transcode', featureName: '视频转码与压缩',
  presetId: 'test', presetName: 'test', engine: 'ffmpeg', sources: ['C:\\input.mkv'],
  outputPath: 'C:\\output.mp4', outputDirectory: 'C:\\',
  parameters: { ...DEFAULT_PARAMETERS, videoCodec: 'h264_nvenc' },
  status: 'queued', progress: 0, createdAt: '2026-01-01T00:00:00.000Z',
};

function capabilities(overrides: Partial<FfmpegCapabilities> = {}): FfmpegCapabilities {
  return {
    state: 'ready', encoders: ['h264_nvenc', 'libx264'],
    hardware: { h264_nvenc: { compiled: true, available: false, error: '驱动初始化失败' } },
    fallbacks: { h264_nvenc: 'libx264' },
    ...overrides,
  };
}

describe('hardware encoder fallback', () => {
  it('replaces an unavailable hardware encoder with the declared software encoder', () => {
    const resolved = resolveHardwareEncoder(task, capabilities());
    expect(resolved.task.parameters.videoCodec).toBe('libx264');
    expect(resolved.fallback).toMatchObject({ from: 'h264_nvenc', to: 'libx264' });
    expect(task.parameters.videoCodec).toBe('h264_nvenc');
  });

  it('keeps an available hardware encoder', () => {
    const resolved = resolveHardwareEncoder(task, capabilities({
      hardware: { h264_nvenc: { compiled: true, available: true } },
    }));
    expect(resolved.task).toBe(task);
    expect(resolved.fallback).toBeUndefined();
  });

  it('blocks execution when no safe software encoder exists', () => {
    const resolved = resolveHardwareEncoder(task, capabilities({ encoders: ['h264_nvenc'] }));
    expect(resolved.error).toMatch(/没有可用的软件降级编码器/);
  });
});
