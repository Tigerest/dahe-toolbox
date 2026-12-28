import { isEncoded } from './codecs';
import { InfoNote } from './InfoNote';
import { SwitchField } from './SwitchField';
import type { TabProps } from './tabProps';

export function FilterTab({ parameters, onChange }: TabProps) {
  return (
    <div className="parameter-grid">
      <SwitchField
        label="反交错"
        description="将隔行扫描画面转换为逐行画面；普通逐行视频不需要开启。"
        checked={parameters.deinterlace}
        disabled={!isEncoded(parameters.videoCodec)}
        onChange={(deinterlace) => onChange({ deinterlace })}
      />
      <InfoNote
        title="尺寸与帧率在“视频”中调整"
        text="流复制模式无法使用画面滤镜，请先选择视频编码器。可视化裁剪、旋转、水印和色调映射暂未提供。"
      />
    </div>
  );
}
