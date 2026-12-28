/** Hardware encoders the app can probe and offer, with the software encoder that replaces each one. */
export const HARDWARE_ENCODERS = [
  { id: 'h264_nvenc', vendor: 'NVIDIA', label: 'H.264 / NVIDIA', statusLabel: 'NVIDIA H.264', fallback: 'libx264' },
  { id: 'hevc_nvenc', vendor: 'NVIDIA', label: 'H.265 / NVIDIA', statusLabel: 'NVIDIA H.265', fallback: 'libx265' },
  { id: 'h264_qsv', vendor: 'Intel', label: 'H.264 / Intel QSV', statusLabel: 'Intel H.264', fallback: 'libx264' },
  { id: 'hevc_qsv', vendor: 'Intel', label: 'H.265 / Intel QSV', statusLabel: 'Intel H.265', fallback: 'libx265' },
  { id: 'h264_amf', vendor: 'AMD', label: 'H.264 / AMD AMF', statusLabel: 'AMD H.264', fallback: 'libx264' },
  { id: 'hevc_amf', vendor: 'AMD', label: 'H.265 / AMD AMF', statusLabel: 'AMD H.265', fallback: 'libx265' },
] as const;

export type HardwareEncoderId = (typeof HARDWARE_ENCODERS)[number]['id'];

export const ENCODER_FALLBACKS: Record<string, string> = Object.fromEntries(
  HARDWARE_ENCODERS.map((encoder) => [encoder.id, encoder.fallback]),
);
