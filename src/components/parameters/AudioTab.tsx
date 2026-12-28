import { ArrowRight, Info } from 'lucide-react';
import type { FeatureId } from '../../../shared/types';
import { useWorkspaceActions } from '../../state/context';
import { audioToolCodecPatch, isEncoded } from './codecs';
import { SelectField, type SelectOption } from './SelectField';
import { SwitchField } from './SwitchField';
import type { TabProps } from './tabProps';
import { TextField } from './TextField';

const CODECS: SelectOption[] = [
  { value: 'copy', label: '不重新编码' },
  { value: 'disable', label: '不输出音频' },
  { value: 'aac', label: 'AAC' },
  { value: 'libopus', label: 'Opus' },
  { value: 'libmp3lame', label: 'MP3' },
  { value: 'flac', label: 'FLAC' },
  { value: 'pcm_s16le', label: 'PCM 16bit' },
];

const AUDIO_TOOL_CODECS = CODECS.filter((codec) => codec.value !== 'disable');

const LOSSLESS_CODECS = ['flac', 'pcm_s16le'];

const SAMPLE_RATES: SelectOption[] = [
  { value: 'source', label: '保持原始' },
  { value: '48000', label: '48000 Hz' },
  { value: '44100', label: '44100 Hz' },
  { value: '32000', label: '32000 Hz' },
];

const CHANNEL_LAYOUTS: SelectOption[] = [
  { value: 'source', label: '保持原始' },
  { value: '1', label: '单声道' },
  { value: '2', label: '立体声' },
  { value: '6', label: '5.1 声道' },
  { value: '8', label: '7.1 声道' },
];

function TrackChoiceNotice({ allTracks }: { allTracks: boolean }) {
  const { selectFeature } = useWorkspaceActions();
  return (
    <div className="parameter-notice">
      <Info size={15} />
      <div>
        <strong>{allTracks ? '导出全部音轨到一个 MKA 文件' : '导出输入文件的第一条音轨'}</strong>
        <div>FLAC、MP3、WAV 每个文件保存一条音轨。需要指定其他 MKV 音轨时，先使用轨道提取，再转换格式。</div>
        <button type="button" className="text-button" onClick={() => selectFeature('track-extract')}>
          前往轨道提取<ArrowRight size={13} />
        </button>
      </div>
    </div>
  );
}

export function AudioTab({ parameters, onChange, featureId }: TabProps & { featureId: FeatureId }) {
  const isAudioTool = featureId === 'audio-tools';
  const disabled = !isEncoded(parameters.audioCodec);

  const changeCodec = (audioCodec: string) => onChange({
    ...(isAudioTool ? audioToolCodecPatch(audioCodec) : { audioCodec }),
    ...(isEncoded(audioCodec) ? {} : { audioNormalize: false }),
  });

  return (
    <>
      {isAudioTool && <TrackChoiceNotice allTracks={parameters.outputFormat === 'mka'} />}
      <div className="parameter-grid">
        <SelectField
          label="音频编码器"
          description="复制流不会损失音质；AAC兼容性好；FLAC适合无损保存。"
          value={parameters.audioCodec}
          options={isAudioTool ? AUDIO_TOOL_CODECS : CODECS}
          onChange={changeCodec}
        />
        <TextField
          label="音频码率"
          description="AAC常用128k–256k；多声道音频通常需要更高码率。"
          value={parameters.audioBitrate}
          placeholder="自动"
          disabled={disabled || LOSSLESS_CODECS.includes(parameters.audioCodec)}
          onChange={(audioBitrate) => onChange({ audioBitrate })}
        />
        <SelectField
          label="采样率"
          description="保持原始可避免额外重采样；音乐常见44100 Hz，视频常见48000 Hz。"
          value={parameters.sampleRate}
          options={SAMPLE_RATES}
          disabled={disabled}
          onChange={(sampleRate) => onChange({ sampleRate })}
        />
        <SelectField
          label="声道布局"
          description="立体声兼容性最好；保持原始可保留5.1或7.1环绕声。"
          value={parameters.channelLayout}
          options={CHANNEL_LAYOUTS}
          disabled={disabled}
          onChange={(channelLayout) => onChange({ channelLayout })}
        />
        <SwitchField
          label="响度标准化"
          description="分析并调整整体响度，适合对白、播客以及音量差异较大的批量素材。"
          checked={parameters.audioNormalize}
          disabled={disabled}
          onChange={(audioNormalize) => onChange({ audioNormalize })}
        />
      </div>
    </>
  );
}
