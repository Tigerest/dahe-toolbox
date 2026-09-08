# 大河工具箱 Dahe Toolbox 1.3.0

大河工具箱是一款面向 Windows x64 的任务式 FFmpeg / MKVToolNix 图形界面。工作流遵循“先选择功能和预设，再拖入文件”，主页面集中显示任务、进度与错误；视频预览只在需要时交给 mpv，不占用主工作区。

## 1.3.0 工作区交互更新

这一版按功能重新整理工作区，并完善反复编辑、导出的流程：

- 分组侧栏固定显示全部八项功能；每项功能提供使用步骤、能力说明和常用设置的直达入口。
- 转码采用批量队列与编码面板，剪切/音频/字幕/图片采用编辑为主的工作区，合并/MKV/轨道提取采用紧凑队列与大编辑器。
- 编辑区高度支持拖动、键盘调整和恢复默认，按功能记忆；大屏幕下不再让队列占满资源编辑空间。
- MKV 任务可直接添加外置音频、字幕等轨道，整个轨道列表支持拖入并显示落点提示，也可移除和恢复轨道；保持原文件、已有附件与章节。
- 明确区分“新任务参数”与“所选任务参数”；点击任务查看其设置，点击“返回新任务参数”继续配置导入。
- 队列支持搜索、状态筛选、开始所选、批量修改输出目录、失败/取消任务重新排队、清理已完成记录和撤销移除。
- 合并任务可追加、移除片段并调整顺序；剪切方式切换保留时间范围；图片页直接设置时间、尺寸与帧率。
- 音频格式与编码器联动：FLAC/MP3/WAV 导出第一条音轨，MKA 可保存全部音轨；音频和 GIF 输出自动排除字幕。
- 启动前解释无效剪辑时间、缺少轨道、核心未就绪和路径冲突；运行中的任务禁止修改，已完成任务可重置并继续编辑，重新导出时避开以前的结果和磁盘上同名文件。
- 硬件检测使用 720p 视频帧实际启动编码器，失败项显示原因并可展开日志；修复过小测试帧导致 NVIDIA 编码器误判不可用的问题。
- 复制、重复添加和更换预设时自动为队列中的同名输出编号。磁盘上已有文件仍遵循“允许覆盖”设置。

详见 [工作区使用说明](docs/WORKSPACE_GUIDE.md)。

[下载最新版本](https://github.com/Tigerest/dahe-toolbox/releases/latest) · [查看完整测试记录](docs/TEST_RESULTS.md)

## v1 功能

- 视频转码与压缩：H.264、H.265、AV1，支持质量、码率、尺寸、帧率、像素格式与常见硬件编码器。
- 无损剪切、相同流规格文件合并、音频提取/转换、响度标准化、软字幕封装、GIF 和 JPEG 截图。
- 任务队列：参数快照、逐任务进度、速度、ETA、取消、复制、删除、输出定位、可读错误和异常退出恢复。
- 核心诊断：检测内置或系统核心，并真实初始化 NVENC、QSV、AMF；不可用时提供 libx264/libx265 软件降级。
- MKV 轨道：预览编码、尺寸、声道、语言、名称和默认/强制标记；逐轨选择、无损重封装与按原编码提取。
- MKV 附件：预览文件名、MIME、大小和说明；支持保留、删除、替换内容、修改元数据及添加新附件。
- MKV 章节：完整读取章节版本、嵌套层级和多语言标题；支持编辑时间、标题、语言、IETF 标签、默认/隐藏/启用/有序标记，并可增删章节、子章节、译名和版本。
- 参数解释：每组参数均说明实际效果；高级页可检查将执行的 FFmpeg 或 MKVToolNix 命令。

## 自适应窗口与动效

应用根据任务数量、当前参数页、轨道/附件/章节数量和诊断信息计算可读尺寸，再把窗口限制在当前显示器工作区内。轨道、附件、章节等信息密度不同的页面会使用原生窗口贝塞尔动画平滑展开或收拢；内容进入、页签、按钮、进度和弹窗共享统一的 `cubic-bezier` 动效体系。

Windows 开启“减少动态效果”时，窗口与页面动画会近乎即时完成，不影响功能或布局。

## 下载与使用

GitHub Release 提供：

- `Dahe-Toolbox-1.3.0-x64-setup.exe`：NSIS 安装版。
- `Dahe-Toolbox-1.3.0-x64-portable.exe`：无需安装的便携版。

两种版本都内置 FFmpeg、FFprobe 9.0.1，以及 MKVToolNix 100.0 的 `mkvmerge`、`mkvextract`、`mkvpropedit` 和 `mkvinfo`，不依赖系统 PATH。软件尚未代码签名，Windows 可能显示 SmartScreen 提示；请在 Release 中核对 SHA-256。

## 从源码运行

仓库不直接提交超过 GitHub 文件限制的第三方可执行文件。首次构建先下载并校验固定版本核心：

```powershell
npm install
pwsh -File scripts/fetch-engines.ps1
npm run dev
```

测试和发布命令：

```powershell
npm test
npm run test:integration
npm run test:ui
npm run build
npm run dist:win -- --publish never
```

`fetch-engines.ps1` 会验证上游发行包及 MKVToolNix 可执行文件的 SHA-256。`npm run test:integration` 使用真实核心生成媒体，回读并验证转码、剪切、GIF、轨道提取、附件增删改替换、嵌套多语言章节、取消、错误和不完整输出清理。

`npm run test:ui` 在 Windows 上启动独立的 Electron 测试实例，以真实拖放、媒体处理和界面操作检查完整工作流。测试素材、独立状态和截图写入 `.artifacts/workflow-check-*`，不使用日常应用的任务数据。

构建后可用 `node scripts/ui-workflow-check.mjs release/Dahe-Toolbox-1.3.0-x64-portable.exe` 对实际便携版运行同一套流程检查。

## 架构与安全边界

- Electron Renderer 开启 `contextIsolation` 与沙箱，关闭 Node 集成；文件和进程能力只通过受限 IPC 暴露。
- IPC 校验绝对路径、任务结构、附件和章节字段；所有媒体核心均使用结构化参数数组启动，不经过 shell。
- 默认禁止覆盖已有输出；状态文件限制结构、任务数量和总大小。
- 本项目是独立实现，只参考任务式媒体工具的一般交互思路；未复制、修改或派生 FFBox 的受限制源码。

## 许可与第三方核心

本仓库自行编写的 GUI 源码使用 [MIT License](LICENSE)。随 Release 分发的第三方命令行程序保留各自许可：

- FFmpeg 9.0.1 Gyan.dev Essentials Build 使用 GPLv3；构建信息、许可和来源位于 `resources/engines/ffmpeg/`。
- MKVToolNix 100.0 CLI 使用 GPLv2；许可、上游文档、逐文件哈希、对应完整源码压缩包和签名位于 `resources/engines/mkvtoolnix/`。

GUI 仅把这些未修改的命令行程序作为独立进程运行，不包含 MKVToolNix GUI。

## 已知限制

- 当前只发布 Windows x64，尚未代码签名。
- mpv 未内置；预览使用系统 mpv。没有 mpv 不影响转码、MKV 封装、附件/章节编辑或轨道提取。
- 章节编辑器覆盖常用层级、时间、多语言和标记；Matroska 的跨文件 Segment UID、Chapter Process 等少见高级字段尚未提供表单。
- 外置字幕自动配对/烧录、文字或图片水印及可视化滤镜链尚未实现。
- VobSub 提取会产生配对的 `.idx` + `.sub`，界面以 `.idx` 为代表文件。
- 无损合并要求输入流规格一致；硬件编码可用性取决于显卡、驱动与 FFmpeg 接口版本。
