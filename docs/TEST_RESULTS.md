# 大河工具箱 1.2.1 验收记录

验收日期：2026-08-24（Asia/Shanghai）

## 结论

大河工具箱 1.2.1 的源码构建、单元测试、真实媒体集成、Electron UI 和 Windows 打包全部通过。1.2.1 修复了动态调整尺寸时窗口位置向下漂移的问题；最终便携版已在真实 Electron 窗口中验证左上角坐标稳定。媒体核心、附件和章节编辑结果继续沿用 1.2.0 的完整验收。

## 自动化与构建

- `npm audit --omit=dev`：生产依赖 0 个已知漏洞。
- `npm test`：8 个测试文件、36 项测试全部通过。
- `npm run typecheck`、`npm run build:electron`、Vite production build：通过。
- `scripts/fetch-engines.ps1`：实际下载固定上游发行包，校验压缩包和 4 个 MKVToolNix 可执行文件哈希，并成功恢复 6 个核心。
- Electron Builder：Windows x64 NSIS 安装目标与 portable 目标均构建成功。

36 项单元测试覆盖 FFmpeg 参数、硬件编码降级、自定义参数安全拆分、任务创建/快照、MKV JSON/XML 识别、完整章节树序列化、附件元数据判断、逐源 mkvmerge 参数、mkvextract 语法、原生窗口边界限制、稳定左上角锚点及贝塞尔插值等关键路径。

## 真实媒体集成

测试直接使用内置核心生成并回读媒体：

- FFmpeg H.264 + AAC 转码输出 1,041,030 字节，并收到结构化进度与完成事件。
- 五轨 MKV 正确识别 5 条轨道；选择 3 轨重新封装输出 1,240,298 字节。
- 附件工作流验证：修改元数据、删除、替换二进制内容、添加新附件；输出回读为预期的 3 个附件，替换与新增内容逐字节一致。
- 章节工作流验证：3 个章节、嵌套子章节、多语言标题、时间与标记序列化后重新提取 XML，结构和文本一致。
- 选择轨道提取：AAC 108,137 字节、SRT 61 字节；字幕内容正确。
- GIF 294,086 字节；绝对时间剪切 327,755 字节。
- 运行中取消进入 `cancelled`，不完整输出被清理；缺失输入进入 `failed` 并返回可读错误。

## UI、自适应窗口与动画

开发构建、便携版和安装版均通过 DevTools Protocol 自动化及真实窗口视觉检查：

- 资源页签显示 4 条轨道、2 个附件、3 个章节。
- 附件表单完整显示文件名、MIME、大小和说明；取消附件及修改元数据后，命令预览同步生成 `--attachments 1`。
- 章节编辑器显示 1 个版本、3 个章节、1 个嵌套层级和 1 个额外语言标题；编辑后命令预览包含运行时章节 XML。
- 1.2.1 便携版窗口随内容变化：轨道 1455×909、附件 1465×900、章节 1525×924；三次测得左上角均为 `(553,245)`，尺寸变化时没有向下或横向漂移。
- 窗口靠近显示器边缘时只进行保持可见所需的最小位置纠正，不会在页面缩小时重新居中。
- CSS 标准曲线 `cubic-bezier(.2,.8,.2,1)` 与强调曲线 `cubic-bezier(.16,1,.3,1)` 均生效。
- 模拟 `prefers-reduced-motion: reduce` 后动画时长降为 `0.00001s`。

验收截图保存在本地 `.artifacts/v12-portable-ui-check/`、`.artifacts/v12-installed-ui-check/` 和 `.artifacts/v12-installed-completed.png`。

## 最终打包程序执行

便携版与安装版分别执行同一 UI 编辑后的任务，二者结果一致：

- 任务终态：1 个已完成，0 个失败。
- 输出 MKV：1,331,396 字节、4 条轨道、1 个附件。
- 删除第二个附件成功；保留附件写入新文件名 `DemoFont-Renamed.ttf` 与说明“由 UI 自动化编辑”。
- 重新提取章节 XML 后同时找到“UI 编辑后的序章”、“Prologue”和嵌套章节。
- FFmpeg、FFprobe、mkvmerge、mkvextract、mkvpropedit 均识别为 `bundled`；MKVToolNix 报告 v100.0 64-bit。

## 安装与许可文件

- NSIS 静默安装到工作区隔离目录，退出码 0。
- 安装目录包含 FFmpeg、FFprobe、mkvmerge、mkvextract、mkvpropedit、mkvinfo、各自许可和来源说明。
- MKVToolNix 对应完整源码 `mkvtoolnix-100.0.tar.xz` 及上游签名存在；源码 SHA-256 为 `74480D07A261BEEAA8BAF898248E668ECC56335E2527BBFFA841EF056DC028A1`。
- 官方卸载器静默退出码 0，隔离安装目录已移除。
- 没有包含 MKVToolNix GUI，也未复制或派生 FFBox 源码。

## 发布产物

| 产物 | 大小 | SHA-256 |
|---|---:|---|
| `Dahe-Toolbox-1.2.1-x64-setup.exe` | 191,471,642 字节 | `77D64122BF7E4056A73D3794EC66021268A26E68879C7CCA6B20F8D673CECFC4` |
| `Dahe-Toolbox-1.2.1-x64-portable.exe` | 191,262,013 字节 | `18D4DD17CC4BE6063422DD2ACF4413C9CFB0F84C89D5F2FC0B7EDA20B9DC0D91` |

## 已知限制

- 仅发布 Windows x64，尚未代码签名，可能触发 SmartScreen。
- mpv 未内置；视频预览调用系统 mpv，没有 mpv 不影响其它功能。
- 章节编辑器尚未表单化跨文件 Segment UID、Chapter Process 等少见 Matroska 高级字段。
- 外置字幕自动配对/烧录、水印和可视化滤镜链尚未实现。
- VobSub 提取会生成配对的 `.idx` + `.sub`，界面以 `.idx` 作为代表文件。
- 无损合并要求输入流规格一致；硬件编码仍取决于显卡、驱动和接口版本，不可用时使用安全软件降级。
