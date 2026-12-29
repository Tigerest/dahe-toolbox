# 代码结构

给要改这个项目的人看：每部分负责什么，一次操作怎么走完全程，改某类东西该去哪里。

## 总览

```text
shared/      两个进程共用：类型、IPC 契约、限制值、路径与时间、命令行参数的生成
electron/    主进程：窗口、文件、媒体核心
src/         界面（渲染进程）
tests/       集成测试（真实核心）和界面测试（真实 Electron）
scripts/     下载核心、清理构建目录
```

依赖只有一个方向：`electron/` 和 `src/` 都可以引用 `shared/`，彼此不引用，`shared/` 不引用它们。（测试文件例外，会借用 `src/domain` 的预设。）

命令行参数在 `shared/commands/` 里生成。界面“高级”页显示的命令和实际执行的命令出自同一个函数，不会不一致。运行时才生成的合并列表和章节文件用说明文字代替；修改已有附件的名称等信息由 mkvpropedit 另外完成，不在显示的命令里。

## 主进程 `electron/`

| 目录 | 负责什么 |
| --- | --- |
| `main.ts` | 应用的启动与退出顺序 |
| `preload.ts` | 把 `shared/ipc.ts` 里的接口暴露给界面。沙箱里不能加载其它模块，所以契约只有类型 |
| `ipc/` | 注册各个通道，检查界面传来的每个字段 |
| `services/` | 核心检测、硬件编码检测、读取媒体信息、对话框、保存工作区 |
| `execution/` | 任务队列，以及 FFmpeg、mkvmerge、mkvextract 三种任务 |
| `mkv/` | 解析 mkvmerge 的 JSON，导出、读写章节 XML |
| `process/` | 启动子进程、限制并发、临时目录 |
| `window/` | 创建窗口、尺寸动画、导航限制 |

- 媒体核心都通过 `process/runProcess.ts` 启动，它不会抛出异常，超时、取消和启动失败写在结果里。唯一的例外是 `services/preview.ts` 里的 mpv：它独立运行，退出本程序后仍保持打开。
- 输出文件统一由 `execution/outputs.ts` 处理：建目录、检查覆盖、复制时间戳、清理失败留下的文件。
- 要替换已有文件时，`execution/replacement.ts` 让核心先写进输出目录里的临时文件夹 `.dahe-xxxxxx`，成功后再换上去，所以失败或取消不影响原来的文件。原来的文件被其它程序占用、换不上去时，新文件另存为 `原名_new`，任务报告失败并写明位置。VobSub 的 `.idx` 和 `.sub` 要么一起换，要么都不换。
- 程序只运行一份（`main.ts`）：任务记录只有一个文件，两份程序会互相覆盖。再次启动时，已经打开的窗口会回到前面；如果它正在退出，就在退出后重新打开。
- 便携版每次启动都解压到自己的临时文件夹，关闭时删除。没来得及删除的，超过一天后，下次启动便携版时由 `services/portableCopies.ts` 清理。
- MKVToolNix 的参数过长，或有以 `@` 开头的文字时，`execution/mkvtoolnix.ts` 改用 JSON 选项文件传递，内容与预览相同。
- 用户没有改过章节时，`execution/mkvmergeJob.ts` 直接使用原文件导出的章节 XML；改过才用编辑器里的内容重新生成。
- 退出时先取消正在运行的任务、写完尚未落盘的工作区，再结束进程，最多等 5 秒。

## 界面 `src/`

| 目录 | 负责什么 |
| --- | --- |
| `domain/` | 纯函数：功能与预设、任务、输出命名、启动前检查、章节编辑、窗口尺寸 |
| `state/` | 唯一的状态容器和全部操作 |
| `components/` | `layout` 外框、`queue` 队列、`parameters` 参数面板、`resources` 轨道/附件/章节、`diagnostics` 核心检测 |
| `hooks/` | 文件拖放、窗口跟随内容、编辑区高度 |
| `styles/` | 每个区域一个文件，`index.css` 决定先后顺序，颜色和动效曲线在 `tokens.css` |

- 组件用 `useWorkspaceState(选择函数)` 读状态，用 `useWorkspaceActions()` 调用操作，不自己保存业务数据。
- `state/createWorkspace.ts` 不依赖 React，测试可以直接创建一个工作区来跑。
- 异步操作（读取媒体、追加轨道、重置）都带一个请求记录。任务被移除，或有了更新的请求之后，迟到的结果会被丢弃。

## 一次导出的过程

1. 点击“开始”。`state/actions/run.ts` 记下已提交的任务，调用 `desktopApi.startTasks`。
2. `ipc/validation.ts` 检查任务，交给 `execution/queue.ts` 逐个执行。
3. 对应的任务文件用 `shared/commands/` 生成参数，启动核心，并解析进度。
4. 进度、完成、失败、取消以 `TaskExecutionEvent` 发回界面，`state/taskEvents.ts` 更新任务。
5. 状态变化 350 毫秒后自动保存到 `%APPDATA%\dahe-toolbox\task-state.v1.json`；关闭窗口时立即保存。

## 常见改动

- **新增或调整预设**：`src/domain/features.ts`。`electron/ipc/validation.test.ts` 会检查主进程是否接受所有预设。
- **新增参数**：依次改 `shared/types.ts`、`src/domain/features.ts` 的默认值、`electron/ipc/validation.ts`、`shared/commands/ffmpeg.ts`，最后是 `src/components/parameters/` 里对应的页签。旧存档缺少的字段会自动补默认值。
- **新增一个主进程接口**：先写进 `shared/ipc.ts`，类型检查会指出 `preload.ts` 和 `ipc/registerHandlers.ts` 还缺什么。
- **改存档格式**：读取和修复在 `src/state/persistence.ts`，1.3.0 存下的章节由 `src/state/savedChapters.ts` 修正。1.2.0 以来的存档都要能继续打开。
- **更新核心版本**：`scripts/fetch-engines.ps1` 里的地址和 SHA-256。

## 测试

| 命令 | 内容 | 用时参考 |
| --- | --- | --- |
| `npm run typecheck` | 界面、主进程和测试的类型检查 | 约 2 秒 |
| `npm test` | 单元测试 | 约 3 秒 |
| `npm run test:integration` | 用内置核心真实导出并回读 | 约 15 秒 |
| `npm run test:ui` | 构建后启动真实的 Electron 操作界面 | 约 15 秒 |

```powershell
# 只跑一个界面场景
node tests/ui/run.mjs --only mkv-export

# 检查打包后的程序
node tests/ui/run.mjs --app release/win-unpacked/大河工具箱.exe

# 改动只涉及代码结构或样式时，与旧构建逐状态比较
node tests/ui/compare.mjs --before ../旧版本目录 --after .
```

界面测试使用独立的数据目录，不会碰日常使用的任务记录。截图和日志在 `.artifacts/ui/`。
