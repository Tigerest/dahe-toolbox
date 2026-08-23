# 大河工具箱 v1.2.0

首个可安装运行的公开 v1 版本。它把 FFmpeg 转码、MKVToolNix 资源编辑和任务队列整合到一个面向日常批处理的 Windows GUI 中。

## 本版重点

- 完成 MKV 附件编辑：查看、保留、删除、替换、新增，编辑文件名、MIME 和说明。
- 完成 MKV 章节编辑：章节版本、嵌套章节、多语言标题、时间、语言与常用标记。
- 根据任务数量和当前内容密度自动调整窗口尺寸，并使用贝塞尔动画平滑过渡。
- 支持 Windows“减少动态效果”。
- 内置 FFmpeg/FFprobe 9.0.1 与 MKVToolNix 100.0 CLI。
- 支持任务进度、ETA、取消、错误回传、状态恢复和硬件编码检测/软件降级。

## 下载

- `Dahe-Toolbox-1.2.0-x64-setup.exe`：安装版。
- `Dahe-Toolbox-1.2.0-x64-portable.exe`：便携版。
- `SHA256SUMS.txt`：下载后完整性校验。

软件尚未代码签名，Windows 可能显示 SmartScreen 提示。完整测试结果和已知限制见仓库中的 `docs/TEST_RESULTS.md`。

## 第三方许可

发布包中的 FFmpeg 使用 GPLv3，MKVToolNix CLI 使用 GPLv2；许可、构建信息、来源、MKVToolNix 对应源码与签名均随包提供。大河工具箱 GUI 为独立实现，没有复制或派生 FFBox 源码。
