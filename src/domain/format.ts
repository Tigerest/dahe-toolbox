function clock(totalSeconds: number): string {
  return [Math.floor(totalSeconds / 3600), Math.floor((totalSeconds % 3600) / 60), Math.floor(totalSeconds % 60)]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

export function formatEta(seconds?: number): string {
  return seconds == null ? '等待计算' : clock(seconds);
}

export function formatDuration(nanoseconds?: number): string {
  return nanoseconds ? clock(Math.round(nanoseconds / 1_000_000_000)) : '时长未知';
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}
