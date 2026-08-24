# 大河工具箱 Dahe Toolbox 1.2.1

大河工具箱是一款面向 Windows x64 的任务式 FFmpeg / MKVToolNix 图形界面。工作流遵循“先选择功能和预设，再拖入文件”，主页面集中显示任务、进度与错误；视频预览只在需要时交给 mpv，不占用主工作区。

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

- `Dahe-Toolbox-1.2.1-x64-setup.exe`：NSIS 安装版。
- `Dahe-Toolbox-1.2.1-x64-portable.exe`：无需安装的便携版。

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
npm run build
npm run dist:win
```

`fetch-engines.ps1` 会验证上游发行包及 MKVToolNix 可执行文件的 SHA-256。`npm run test:integration` 使用真实核心生成媒体，回读并验证转码、剪切、GIF、轨道提取、附件增删改替换、嵌套多语言章节、取消、错误和不完整输出清理。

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
