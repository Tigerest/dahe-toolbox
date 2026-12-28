import { describe, expect, it } from 'vitest';
import { conciseError, explainHardwareError } from './messages';

describe('conciseError', () => {
  it('keeps the first two lines that say something', () => {
    expect(conciseError('spawn mpv ENOENT\r\n\r\nerrno -4058\nstack')).toBe('spawn mpv ENOENT errno -4058');
  });

  it('explains an engine that reported nothing', () => {
    expect(conciseError()).toBe('未检测到可用运行环境');
  });
});

describe('explainHardwareError', () => {
  it.each([
    [undefined, '初始化未成功，可展开日志查看原因'],
    ['Frame dimensions 64x64 less than the minimum supported value', '测试画面尺寸不被编码器接受'],
    ['Error creating a MFX session: -9', '未找到可用的 Intel 编码设备或运行环境'],
    ['DLL amfrt64.dll failed to open', '未找到 AMD AMF 运行库'],
    ['No capable devices found', '未找到支持 NVENC 的 NVIDIA 编码设备'],
    ['The minimum required Nvidia driver for nvenc is 570.0 or newer', '驱动版本不满足编码器要求，请查看日志'],
    ['检测超时', '初始化超时，请重新检测'],
    ['Conversion failed!', '初始化失败，请展开日志查看具体原因'],
  ])('%s', (error, explanation) => {
    expect(explainHardwareError(error)).toBe(explanation);
  });
});
