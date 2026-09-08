import type { FeatureId } from './types';

export type ParameterTab = 'preset' | 'input' | 'video' | 'audio' | 'subtitle' | 'filter' | 'output' | 'advanced';

export const FEATURE_GUIDES: Record<FeatureId, { intro: string; steps: string; tip: string; target: ParameterTab; action: string }> = {
  'video-transcode': { intro: '转换视频格式，平衡画质与文件大小。', steps: '选择编码预设 → 添加文件 → 检查参数并开始', tip: '通用 H.264 适合播放和分享；H.265 更适合节省存储。需要只换容器时选择“快速重新封装”。', target: 'video', action: '调整画质与编码' },
  'lossless-trim': { intro: '按起止时间截取需要的片段。', steps: '添加文件 → 设置剪辑起点与终点 → 开始剪切', tip: '关键帧快速剪切不会重新编码，切点可能有偏差。需要准确切点时选择“精确剪切”。', target: 'input', action: '设置剪辑时间' },
  'video-merge': { intro: '将多个片段按指定顺序连接成一个视频。', steps: '一次添加多个文件 → 检查并调整顺序 → 开始合并', tip: '无损合并要求编码、分辨率、帧率和音频参数一致。在“输入 / 顺序”中可以调整片段先后。', target: 'input', action: '查看合并顺序' },
  'audio-tools': { intro: '提取音频、转换音频格式或统一响度。', steps: '选择音频预设 → 添加视频或音频 → 检查音质并开始', tip: 'FLAC、MP3 导出第一条音轨；全部音轨可保存为 MKA。响度标准化在“音频”中开启。需要指定其他音轨时先使用“轨道提取”。', target: 'audio', action: '设置音质与响度' },
  'subtitle-watermark': { intro: '保留视频中已有的字幕，重新封装为 MKV。', steps: '添加含字幕的视频 → 检查字幕保留设置 → 开始封装', tip: '需要把外置字幕加入视频？使用左侧“MKV 封装编辑”，同时添加视频和字幕文件。当前功能保留内嵌软字幕，暂不支持烧录或水印。', target: 'subtitle', action: '查看字幕设置' },
  'mkv-workshop': { intro: '管理 MKV 的轨道、附件和章节，保持原始编码。', steps: '添加媒体文件 → 选择任务 → 添加、移除轨道或编辑资源', tip: '在轨道页添加外置音频、字幕；移除后可以恢复。字体等附件与章节有独立页签。输出为新的 MKV 文件，原文件不变。', target: 'input', action: '打开轨道、附件与章节' },
  'track-extract': { intro: '把 MKV 中的音频或字幕按原编码单独导出。', steps: '选择提取预设 → 添加 MKV → 勾选需要导出的轨道', tip: '每条选中的轨道生成一个文件。扩展名由原始编码决定；需要转为 MP3 或 FLAC 时使用“音频工具”。', target: 'input', action: '选择提取轨道' },
  'gif-image': { intro: '生成动图或从视频中导出一张截图。', steps: '选择 GIF 或截图预设 → 设置时间、尺寸 → 开始导出', tip: 'GIF 建议截取短片段并降低尺寸和帧率，避免文件过大。截图使用“剪辑起点”指定画面时间。', target: 'input', action: '设置片段或截图时间' },
};
