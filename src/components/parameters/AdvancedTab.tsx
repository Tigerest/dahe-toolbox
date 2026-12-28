import type { ReactNode } from 'react';
import { InfoNote } from './InfoNote';
import type { TabProps } from './tabProps';
import { TextField } from './TextField';

interface AdvancedTabProps extends TabProps {
  isMkvTool: boolean;
  /** The command preview, shown beside the custom parameters. */
  children: ReactNode;
}

export function AdvancedTab({ parameters, onChange, isMkvTool, children }: AdvancedTabProps) {
  if (isMkvTool) {
    return (
      <div className="mkv-command-layout">
        <InfoNote
          title="结构化 MKVToolNix 命令"
          text="所有轨道参数都由界面生成并以参数数组执行，不经过命令行 shell；高级自定义参数不会混入 MKV 任务。"
        />
        {children}
      </div>
    );
  }
  return (
    <div className="advanced-layout">
      <div className="parameter-grid advanced-fields">
        <TextField
          label="输入前参数"
          description="放在输入文件之前，例如探测、硬件解码或读取相关参数。"
          value={parameters.customInputArgs}
          placeholder="高级用户可填写"
          onChange={(customInputArgs) => onChange({ customInputArgs })}
          wide
        />
        <TextField
          label="视频附加参数"
          description="放在视频编码参数区域，不会自动检查第三方编码器私有选项。"
          value={parameters.customVideoArgs}
          placeholder="例如 -tune animation"
          onChange={(customVideoArgs) => onChange({ customVideoArgs })}
          wide
        />
        <TextField
          label="音频附加参数"
          description="放在音频编码参数区域。"
          value={parameters.customAudioArgs}
          placeholder="高级用户可填写"
          onChange={(customAudioArgs) => onChange({ customAudioArgs })}
          wide
        />
        <TextField
          label="输出前参数"
          description="放在最终输出路径之前，例如元数据或封装器参数。"
          value={parameters.customOutputArgs}
          placeholder="例如 -map_metadata 0"
          onChange={(customOutputArgs) => onChange({ customOutputArgs })}
          wide
        />
      </div>
      {children}
    </div>
  );
}
