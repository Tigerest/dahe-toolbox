/** Turns what the engines print into something a user can act on. */

export const NO_RUNTIME_MESSAGE = '未检测到可用运行环境';

export function conciseError(value?: string): string {
  if (!value) return NO_RUNTIME_MESSAGE;
  return value.split(/\r?\n/).filter(Boolean).slice(0, 2).join(' ');
}

/** First match wins. */
const HARDWARE_CAUSES: Array<[RegExp, string]> = [
  [/dimensions?.*(minimum|less than)|width.*height.*not supported/i, '测试画面尺寸不被编码器接受'],
  [/MFX session|mfx implementation/i, '未找到可用的 Intel 编码设备或运行环境'],
  [/amfrt.*(failed|cannot)|AMF.*DLL|DLL amfrt/i, '未找到 AMD AMF 运行库'],
  [/No capable devices|No NVENC capable/i, '未找到支持 NVENC 的 NVIDIA 编码设备'],
  [/driver.*(required|minimum|support)|required.*driver/i, '驱动版本不满足编码器要求，请查看日志'],
  [/检测超时/, '初始化超时，请重新检测'],
];

export function explainHardwareError(error?: string): string {
  if (!error) return '初始化未成功，可展开日志查看原因';
  return HARDWARE_CAUSES.find(([pattern]) => pattern.test(error))?.[1] ?? '初始化失败，请展开日志查看具体原因';
}
