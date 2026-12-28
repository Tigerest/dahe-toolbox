import { HARDWARE_ENCODERS } from '../../../shared/encoders';
import type { FfmpegCapabilities } from '../../../shared/ipc';
import type { TaskParameters } from '../../../shared/types';
import { useWorkspaceState } from '../../state/context';
import { isEncoded } from './codecs';
import { Field } from './Field';
import { SelectField, type SelectOption } from './SelectField';
import type { TabProps } from './tabProps';
import { TextField } from './TextField';

const SOFTWARE_CODECS: SelectOption[] = [
  { value: 'copy', label: '不重新编码' },
  { value: 'disable', label: '不输出视频' },
  { value: 'libx264', label: 'H.264 / x264' },
  { value: 'libx265', label: 'H.265 / x265' },
  { value: 'libsvtav1', label: 'AV1 / SVT-AV1' },
];

const RATE_CONTROLS: SelectOption<TaskParameters['rateControl']>[] = [
  { value: 'CRF', label: '恒定质量 CRF' },
  { value: 'CQP', label: '恒定量化 CQP' },
  { value: 'VBR', label: '可变码率 VBR' },
  { value: 'CBR', label: '固定码率 CBR' },
  { value: 'auto', label: '自动' },
];

const ENCODER_SPEEDS: SelectOption[] = ['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow']
  .map((value) => ({ value, label: value }));

const RESOLUTIONS: SelectOption[] = [
  { value: 'source', label: '保持原始' },
  { value: '3840:2160', label: '3840 × 2160' },
  { value: '2560:1440', label: '2560 × 1440' },
  { value: '1920:1080', label: '1920 × 1080' },
  { value: '1280:720', label: '1280 × 720' },
  { value: '854:480', label: '854 × 480' },
  { value: '720:-2', label: '宽度 720（等比缩放）' },
];

const FRAMERATES: SelectOption[] = [
  { value: 'source', label: '保持原始' },
  ...['60', '50', '30', '25', '24', '23.976', '15'].map((value) => ({ value, label: `${value} fps` })),
];

const PIXEL_FORMATS: SelectOption[] = [
  { value: 'source', label: '自动' },
  { value: 'yuv420p', label: 'yuv420p / 8bit' },
  { value: 'yuv420p10le', label: 'yuv420p10le / 10bit' },
  { value: 'yuv444p', label: 'yuv444p / 4:4:4' },
];

/** Encoders that failed the hardware check stay listed but cannot be chosen. Before the check they are all offered. */
function hardwareCodecs(capabilities: FfmpegCapabilities | undefined): SelectOption[] {
  return HARDWARE_ENCODERS.map(({ id, label }) => {
    const unavailable = capabilities?.hardware[id]?.available === false;
    return { value: id, label: unavailable ? `${label}（不可用）` : label, disabled: unavailable };
  });
}

export function VideoTab({ parameters, onChange }: TabProps) {
  const { capabilities } = useWorkspaceState();
  const disabled = !isEncoded(parameters.videoCodec);
  return (
    <div className="parameter-grid">
      <SelectField
        label="视频编码器"
        description="复制流速度最快；软件编码兼容性稳定；硬件编码速度更快。"
        value={parameters.videoCodec}
        options={[...SOFTWARE_CODECS, ...hardwareCodecs(capabilities)]}
        onChange={(videoCodec) => onChange({ videoCodec, ...(isEncoded(videoCodec) ? {} : { deinterlace: false }) })}
      />
      <SelectField
        label="码率控制"
        description="CRF适合按画质压缩；CBR用于固定码率；硬件编码器可能使用CQP或VBR。"
        value={parameters.rateControl}
        options={RATE_CONTROLS}
        disabled={disabled}
        onChange={(rateControl) => onChange({ rateControl })}
      />
      <Field label={`质量值 ${parameters.quality}`} description="数值越低通常画质越高、文件越大。H.264常用18–28，推荐23。">
        {(control) => (
          <input
            type="range"
            min="0"
            max="51"
            value={parameters.quality}
            disabled={disabled}
            onChange={(event) => onChange({ quality: Number(event.target.value) })}
            {...control}
          />
        )}
      </Field>
      <TextField
        label="视频码率"
        description="使用CBR或VBR时设置，例如 5M；留空交给编码器和质量模式决定。"
        value={parameters.videoBitrate}
        placeholder="自动"
        disabled={disabled}
        onChange={(videoBitrate) => onChange({ videoBitrate })}
      />
      <SelectField
        label="编码速度"
        description="更慢的预设通常能以相同画质生成更小文件，但编码耗时更长。"
        value={parameters.encoderPreset}
        options={ENCODER_SPEEDS}
        disabled={disabled}
        onChange={(encoderPreset) => onChange({ encoderPreset })}
      />
      <SelectField
        label="分辨率"
        description="保持源分辨率最稳妥；缩小画面通常能显著降低文件体积。"
        value={parameters.resolution}
        options={RESOLUTIONS}
        disabled={disabled}
        onChange={(resolution) => onChange({ resolution })}
      />
      <SelectField
        label="输出帧率"
        description="保持原始可避免重复或丢弃帧；降低帧率可以减少动态图像的数据量。"
        value={parameters.framerate}
        options={FRAMERATES}
        disabled={disabled}
        onChange={(framerate) => onChange({ framerate })}
      />
      <SelectField
        label="像素格式"
        description="yuv420p兼容性最好；10bit格式有利于渐变和高质量HEVC，但设备要求更高。"
        value={parameters.pixelFormat}
        options={PIXEL_FORMATS}
        disabled={disabled}
        onChange={(pixelFormat) => onChange({ pixelFormat })}
      />
    </div>
  );
}
