import type { FeatureId } from '../../shared/types';

export type ParameterTab = 'preset' | 'input' | 'video' | 'audio' | 'subtitle' | 'filter' | 'output' | 'advanced';

/**
 * `batch`: queue beside the encoding panel. `focused`: editor first, queue beside it.
 * `composition`: compact queue above a tall resource editor.
 */
export type WorkspaceLayout = 'batch' | 'focused' | 'composition';

export interface FeatureUi {
  navLabel: string;
  /** Starts a new group in the sidebar. */
  navGroup?: string;
  editorTitle: string;
  layout: WorkspaceLayout;
  tabs: ParameterTab[];
  /** Overrides the name of the input tab. */
  inputTabLabel?: string;
  guide: {
    intro: string;
    steps: string;
    tip: string;
    /** The tab that holds this feature's most used settings. */
    target: ParameterTab;
    action: string;
  };
}

export const TAB_LABELS: Record<ParameterTab, string> = {
  preset: '概览 / 预设',
  input: '输入 / 剪辑',
  video: '视频',
  audio: '音频',
  subtitle: '字幕',
  filter: '滤镜',
  output: '输出 / 封装',
  advanced: '高级',
};

/** Everything the interface needs to know about a feature, in one place. */
export const FEATURE_UI: Record<FeatureId, FeatureUi> = {
  'video-transcode': {
    navLabel: '转码压缩',
    navGroup: '视频处理',
    editorTitle: '编码与画质',
    layout: 'batch',
    tabs: ['preset', 'input', 'video', 'audio', 'subtitle', 'filter', 'output', 'advanced'],
    guide: {
      intro: '转换视频格式，平衡画质与文件大小。',
      steps: '选择编码预设 → 添加文件 → 检查参数并开始',
      tip: '通用 H.264 适合播放和分享；H.265 更适合节省存储。需要只换容器时选择“快速重新封装”。',
      target: 'video',
      action: '调整画质与编码',
    },
  },
  'lossless-trim': {
    navLabel: '无损剪切',
    editorTitle: '片段剪辑',
    layout: 'focused',
    tabs: ['preset', 'input', 'video', 'audio', 'subtitle', 'output', 'advanced'],
    inputTabLabel: '剪辑范围',
    guide: {
      intro: '按起止时间截取需要的片段。',
      steps: '添加文件 → 设置剪辑起点与终点 → 开始剪切',
      tip: '关键帧快速剪切不会重新编码，切点可能有偏差。需要准确切点时选择“精确剪切”。',
      target: 'input',
      action: '设置剪辑时间',
    },
  },
  'video-merge': {
    navLabel: '视频合并',
    editorTitle: '片段编排',
    layout: 'composition',
    tabs: ['preset', 'input', 'output', 'advanced'],
    inputTabLabel: '输入 / 顺序',
    guide: {
      intro: '将多个片段按指定顺序连接成一个视频。',
      steps: '一次添加多个文件 → 检查并调整顺序 → 开始合并',
      tip: '无损合并要求编码、分辨率、帧率和音频参数一致。在“输入 / 顺序”中可以调整片段先后。',
      target: 'input',
      action: '查看合并顺序',
    },
  },
  'audio-tools': {
    navLabel: '音频工具',
    navGroup: '音频与字幕',
    editorTitle: '音频处理',
    layout: 'focused',
    tabs: ['preset', 'input', 'audio', 'output', 'advanced'],
    guide: {
      intro: '提取音频、转换音频格式或统一响度。',
      steps: '选择音频预设 → 添加视频或音频 → 检查音质并开始',
      tip: 'FLAC、MP3 导出第一条音轨；全部音轨可保存为 MKA。响度标准化在“音频”中开启。需要指定其他音轨时先使用“轨道提取”。',
      target: 'audio',
      action: '设置音质与响度',
    },
  },
  'subtitle-watermark': {
    navLabel: '字幕封装',
    editorTitle: '字幕保留',
    layout: 'focused',
    tabs: ['preset', 'input', 'subtitle', 'output', 'advanced'],
    guide: {
      intro: '保留视频中已有的字幕，重新封装为 MKV。',
      steps: '添加含字幕的视频 → 检查字幕保留设置 → 开始封装',
      tip: '需要把外置字幕加入视频？使用左侧“MKV 封装编辑”，同时添加视频和字幕文件。当前功能保留内嵌软字幕，暂不支持烧录或水印。',
      target: 'subtitle',
      action: '查看字幕设置',
    },
  },
  'mkv-workshop': {
    navLabel: 'MKV 封装编辑',
    navGroup: 'MKV 工具',
    editorTitle: 'MKV 资源编辑',
    layout: 'composition',
    tabs: ['preset', 'input', 'output', 'advanced'],
    inputTabLabel: '输入 / 资源',
    guide: {
      intro: '管理 MKV 的轨道、附件和章节，保持原始编码。',
      steps: '添加媒体文件 → 选择任务 → 添加、移除轨道或编辑资源',
      tip: '在轨道页添加外置音频、字幕；移除后可以恢复。字体等附件与章节有独立页签。输出为新的 MKV 文件，原文件不变。',
      target: 'input',
      action: '打开轨道、附件与章节',
    },
  },
  'track-extract': {
    navLabel: '轨道提取',
    editorTitle: '轨道导出',
    layout: 'composition',
    tabs: ['preset', 'input', 'output', 'advanced'],
    inputTabLabel: '输入 / 资源',
    guide: {
      intro: '把 MKV 中的音频或字幕按原编码单独导出。',
      steps: '选择提取预设 → 添加 MKV → 勾选需要导出的轨道',
      tip: '每条选中的轨道生成一个文件。扩展名由原始编码决定；需要转为 MP3 或 FLAC 时使用“音频工具”。',
      target: 'input',
      action: '选择提取轨道',
    },
  },
  'gif-image': {
    navLabel: 'GIF 图片',
    navGroup: '图片工具',
    editorTitle: '画面导出',
    layout: 'focused',
    tabs: ['preset', 'input', 'output', 'advanced'],
    inputTabLabel: '画面与尺寸',
    guide: {
      intro: '生成动图或从视频中导出一张截图。',
      steps: '选择 GIF 或截图预设 → 设置时间、尺寸 → 开始导出',
      tip: 'GIF 建议截取短片段并降低尺寸和帧率，避免文件过大。截图使用“剪辑起点”指定画面时间。',
      target: 'input',
      action: '设置片段或截图时间',
    },
  },
};
