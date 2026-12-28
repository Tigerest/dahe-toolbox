import type { FfmpegCapabilities } from '../../shared/ipc';
import type { MediaTask } from '../../shared/types';

export interface HardwareResolution {
  task: MediaTask;
  fallback?: { from: string; to: string; reason?: string };
  error?: string;
}

export function resolveHardwareEncoder(task: MediaTask, capabilities: FfmpegCapabilities): HardwareResolution {
  if (task.engine !== 'ffmpeg') return { task };
  const codec = task.parameters.videoCodec;
  const hardware = capabilities.hardware[codec];
  if (!hardware || hardware.available) return { task };

  const fallback = capabilities.fallbacks?.[codec];
  if (!fallback || !capabilities.encoders.includes(fallback)) {
    return {
      task,
      error: `${codec} 当前不可用，且 FFmpeg 核心中没有可用的软件降级编码器`,
    };
  }

  return {
    task: {
      ...task,
      parameters: {
        ...task.parameters,
        videoCodec: fallback,
        encoderPreset: 'medium',
      },
    },
    fallback: { from: codec, to: fallback, reason: hardware.error },
  };
}
