import { Activity, Boxes, CircleAlert, CircleCheck, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CommandBar } from './components/CommandBar';
import { CurrentTaskStrip } from './components/CurrentTaskStrip';
import { EngineDiagnostics } from './components/EngineDiagnostics';
import { FeatureBar } from './components/FeatureBar';
import { ParameterPanel } from './components/ParameterPanel';
import { TaskTable } from './components/TaskTable';
import { buildCommandPreview } from './domain/commandBuilder';
import { DEFAULT_PARAMETERS, FEATURES, getFeature, getPreset } from './domain/features';
import { resolveHardwareEncoder } from './domain/hardware';
import {
  countChapterAtoms,
  createAttachmentOptions,
  createChapterEditions,
  createNewAttachmentOption,
  createTrackOptions,
  isMkvToolTask,
  selectedTrackCount,
} from './domain/mkv';
import { createTasks, refreshTaskOutput } from './domain/taskFactory';
import type {
  FeatureId,
  MediaSourceInfo,
  MediaTask,
  MkvAttachmentOption,
  MkvChapterEdition,
  MkvTrackOption,
  PersistedTaskState,
  TaskParameters,
} from './domain/types';
import { preferredWindowSize, type ResourceView } from './domain/windowSizing';

type DraftMap = Partial<Record<FeatureId, TaskParameters>>;
type PresetMap = Partial<Record<FeatureId, string>>;

function cloneParameters(parameters: TaskParameters): TaskParameters {
  return structuredClone(parameters);
}

function defaultPresetMap(): PresetMap {
  return Object.fromEntries(FEATURES.map((feature) => [feature.id, feature.presets[0].id])) as PresetMap;
}

function isTask(value: unknown): value is MediaTask {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<MediaTask>;
  const validStatuses = new Set(['queued', 'running', 'paused', 'completed', 'failed', 'cancelled']);
  return typeof candidate.id === 'string'
    && typeof candidate.featureId === 'string' && !!getFeature(candidate.featureId)
    && typeof candidate.featureName === 'string'
    && typeof candidate.presetId === 'string'
    && typeof candidate.presetName === 'string'
    && ['ffmpeg', 'mkvmerge', 'mkvextract'].includes(candidate.engine ?? '')
    && Array.isArray(candidate.sources) && candidate.sources.length > 0 && candidate.sources.length <= 200
    && candidate.sources.every((source) => typeof source === 'string')
    && typeof candidate.outputPath === 'string'
    && typeof candidate.outputDirectory === 'string'
    && !!candidate.parameters
    && typeof candidate.parameters === 'object'
    && typeof candidate.status === 'string' && validStatuses.has(candidate.status)
    && typeof candidate.progress === 'number' && Number.isFinite(candidate.progress)
    && typeof candidate.createdAt === 'string';
}

function insertCopySuffix(filePath: string): string {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  const dot = filePath.lastIndexOf('.');
  return dot > slash ? `${filePath.slice(0, dot)}_copy${filePath.slice(dot)}` : `${filePath}_copy`;
}

export default function App() {
  const [selectedFeatureId, setSelectedFeatureId] = useState<FeatureId | null>(null);
  const [selectedPresetByFeature, setSelectedPresetByFeature] = useState<PresetMap>(defaultPresetMap);
  const [draftsByFeature, setDraftsByFeature] = useState<DraftMap>({});
  const [outputDirectory, setOutputDirectory] = useState('');
  const [tasks, setTasks] = useState<MediaTask[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [engines, setEngines] = useState<DesktopEngineStatus[]>([]);
  const [capabilities, setCapabilities] = useState<FfmpegCapabilities>();
  const [hydrated, setHydrated] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'warning' | 'error' } | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [panelLayout, setPanelLayout] = useState<{ resourceView: ResourceView; panelExpanded: boolean; mkvEditor: boolean }>({
    resourceView: 'tracks', panelExpanded: true, mkvEditor: false,
  });
  const dragDepth = useRef(0);
  const saveFailureShown = useRef(false);

  const feature = getFeature(selectedFeatureId);
  const presetId = feature ? selectedPresetByFeature[feature.id] : undefined;
  const preset = feature ? getPreset(feature, presetId) : undefined;
  const selectedTasks = useMemo(() => tasks.filter((task) => selectedIds.has(task.id)), [tasks, selectedIds]);
  const selectedTask = selectedTasks[0];
  const panelFeature = selectedTask ? getFeature(selectedTask.featureId) : feature;
  const panelPreset = panelFeature
    ? getPreset(panelFeature, selectedTask?.presetId ?? selectedPresetByFeature[panelFeature.id])
    : undefined;
  const panelParameters = selectedTask?.parameters
    ?? (feature && preset ? draftsByFeature[feature.id] ?? preset.parameters : DEFAULT_PARAMETERS);

  const notify = useCallback((message: string, kind: 'ok' | 'warning' | 'error' = 'ok') => {
    setToast({ message, kind });
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const inspectTasks = useCallback(async (candidates: MediaTask[]) => {
    const inspectable = candidates.filter(isMkvToolTask);
    if (!inspectable.length) return;
    setTasks((current) => current.map((task) => inspectable.some((item) => item.id === task.id)
      ? { ...task, inspectionStatus: 'loading', inspectionError: undefined }
      : task));

    await Promise.all(inspectable.map(async (candidate) => {
      try {
        if (!window.desktopApi) throw new Error('桌面桥接尚未就绪');
        const results = await Promise.all(candidate.sources.map((source) => window.desktopApi!.inspectMedia(source)));
        const failure = results.find((result) => !result.ok);
        if (failure && !failure.ok) throw new Error(failure.error);
        const sourceInfo = results.map((result) => (result as { ok: true; info: MediaSourceInfo }).info);
        const trackOptions = createTrackOptions(candidate, sourceInfo);
        const attachmentOptions = createAttachmentOptions(sourceInfo);
        const chapterEditions = createChapterEditions(sourceInfo);
        const firstSelectedOutput = trackOptions.find((track) => track.selected)?.outputPath;
        setTasks((current) => current.map((task) => task.id === candidate.id ? {
          ...task,
          sourceInfo,
          trackOptions,
          attachmentOptions,
          chapterEditions,
          outputPath: task.engine === 'mkvextract' && firstSelectedOutput ? firstSelectedOutput : task.outputPath,
          inspectionStatus: 'ready',
          inspectionError: undefined,
        } : task));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setTasks((current) => current.map((task) => task.id === candidate.id
          ? { ...task, inspectionStatus: 'error', inspectionError: message }
          : task));
      }
    }));
  }, []);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      const saved = await window.desktopApi?.loadTaskState();
      if (active && saved && typeof saved === 'object') {
        const state = saved as Partial<PersistedTaskState>;
        if (Array.isArray(state.tasks)) {
          const restored = state.tasks.filter(isTask).map((task) => {
            const currentFeature = getFeature(task.featureId);
            const normalized = {
              ...task,
              engine: currentFeature?.engine ?? task.engine,
              parameters: { ...DEFAULT_PARAMETERS, ...task.parameters },
            };
            return normalized.status === 'running'
              ? { ...normalized, status: 'queued', progress: 0, error: '上次运行被中断，已恢复为等待状态' }
              : normalized;
          }) as MediaTask[];
          const migrated = restored.map((task) => isMkvToolTask(task) && (
            !Array.isArray(task.sourceInfo) || !task.sourceInfo.length || !Array.isArray(task.trackOptions)
            || (task.engine === 'mkvmerge' && (!Array.isArray(task.attachmentOptions) || !Array.isArray(task.chapterEditions)))
          )
            ? { ...task, inspectionStatus: 'loading' as const, trackOptions: undefined, sourceInfo: undefined }
            : task);
          setTasks(migrated);
          void inspectTasks(migrated.filter((task) => task.inspectionStatus === 'loading'));
        }
        if (state.selectedFeatureId && getFeature(state.selectedFeatureId)) setSelectedFeatureId(state.selectedFeatureId);
        if (state.selectedPresetByFeature && typeof state.selectedPresetByFeature === 'object') {
          setSelectedPresetByFeature({ ...defaultPresetMap(), ...state.selectedPresetByFeature });
        }
        if (state.draftsByFeature && typeof state.draftsByFeature === 'object') setDraftsByFeature(state.draftsByFeature);
        if (typeof state.outputDirectory === 'string') setOutputDirectory(state.outputDirectory);
      }
      const [detected, ffmpegCapabilities] = await Promise.all([
        window.desktopApi?.detectEngines(),
        window.desktopApi?.detectFfmpegCapabilities(),
      ]);
      if (active && Array.isArray(detected)) setEngines(detected);
      if (active && ffmpegCapabilities) setCapabilities(ffmpegCapabilities);
      if (active) setHydrated(true);
    };
    void hydrate();
    return () => { active = false; };
  }, [inspectTasks]);

  useEffect(() => {
    if (!window.desktopApi) return;
    return window.desktopApi.onTaskEvent((event) => {
      setTasks((current) => current.map((task) => {
        if (task.id !== event.taskId) return task;
        if (event.type === 'progress') {
          return {
            ...task,
            progress: event.progress ?? task.progress,
            speed: event.speed ?? task.speed,
            etaSeconds: event.etaSeconds,
          };
        }
        if (event.type === 'complete') {
          return { ...task, status: 'completed', progress: 100, etaSeconds: 0, error: undefined };
        }
        if (event.type === 'failed') {
          return { ...task, status: 'failed', error: event.error ?? '任务执行失败', etaSeconds: undefined };
        }
        if (event.type === 'status' && event.status) {
          return { ...task, status: event.status, error: event.status === 'running' ? undefined : task.error };
        }
        return task;
      }));
      if (event.type === 'failed') notify(event.error ?? '任务执行失败', 'error');
      if (event.type === 'complete') notify('任务处理完成。');
    });
  }, [notify]);

  useEffect(() => {
    if (!hydrated || !window.desktopApi) return;
    const timer = window.setTimeout(() => {
      const state: PersistedTaskState = {
        version: 1,
        tasks,
        selectedFeatureId,
        selectedPresetByFeature,
        draftsByFeature,
        outputDirectory,
      };
      void window.desktopApi?.saveTaskState(state).then((result) => {
        if (!result.ok && !saveFailureShown.current) {
          saveFailureShown.current = true;
          notify(`任务状态保存失败：${result.error ?? '未知错误'}`, 'error');
        }
        if (result.ok) saveFailureShown.current = false;
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draftsByFeature, hydrated, notify, outputDirectory, selectedFeatureId, selectedPresetByFeature, tasks]);

  const selectFeature = (id: FeatureId) => {
    const nextFeature = getFeature(id)!;
    const nextPreset = getPreset(nextFeature, selectedPresetByFeature[id]);
    setSelectedFeatureId(id);
    setSelectedIds(new Set());
    setDraftsByFeature((current) => current[id]
      ? current
      : { ...current, [id]: cloneParameters(nextPreset.parameters) });
  };

  const changePreset = (nextPresetId: string) => {
    if (!feature) return;
    const nextPreset = getPreset(feature, nextPresetId);
    setSelectedPresetByFeature((current) => ({ ...current, [feature.id]: nextPreset.id }));
    setDraftsByFeature((current) => ({ ...current, [feature.id]: cloneParameters(nextPreset.parameters) }));
    setSelectedIds(new Set());
  };

  const addInputPaths = useCallback((paths: string[]) => {
    if (!feature || !preset) {
      notify('请先选择处理功能和预设。', 'warning');
      return;
    }
    const parameters = draftsByFeature[feature.id] ?? preset.parameters;
    const added = createTasks({ feature, preset, parameters, inputPaths: paths, outputDirectory });
    if (!added.length) {
      notify('没有识别到可以加入的文件。', 'warning');
      return;
    }
    setTasks((current) => [...current, ...added]);
    setSelectedIds(new Set(added.map((task) => task.id)));
    void inspectTasks(added);
    notify(`已使用“${preset.name}”创建 ${added.length} 个任务。`);
  }, [draftsByFeature, feature, inspectTasks, notify, outputDirectory, preset]);

  const selectFiles = async () => addInputPaths(await window.desktopApi?.selectFiles() ?? []);
  const selectFolder = async () => addInputPaths(await window.desktopApi?.selectFolderFiles() ?? []);
  const selectOutput = async () => {
    const selected = await window.desktopApi?.selectOutputDirectory();
    if (selected) setOutputDirectory(selected);
  };

  const toggleTask = (id: string, additive: boolean) => {
    setSelectedIds((current) => {
      if (!additive) return new Set([id]);
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds((current) => current.size === tasks.length ? new Set() : new Set(tasks.map((task) => task.id)));
  };

  const changeParameters = (patch: Partial<TaskParameters>) => {
    if (selectedIds.size) {
      setTasks((current) => current.map((task) => {
        if (!selectedIds.has(task.id)) return task;
        const nextParameters = { ...task.parameters, ...patch };
        return { ...task, ...refreshTaskOutput(task, nextParameters) };
      }));
      return;
    }
    if (!feature || !preset) return;
    setDraftsByFeature((current) => ({
      ...current,
      [feature.id]: { ...(current[feature.id] ?? preset.parameters), ...patch },
    }));
  };

  const resetParameters = () => {
    if (!panelPreset) return;
    if (selectedIds.size) {
      setTasks((current) => current.map((task) => selectedIds.has(task.id)
        ? { ...task, ...refreshTaskOutput(task, panelPreset.parameters), presetId: panelPreset.id, presetName: panelPreset.name }
        : task));
    } else if (feature) {
      setDraftsByFeature((current) => ({ ...current, [feature.id]: cloneParameters(panelPreset.parameters) }));
    }
    notify('已恢复当前预设参数。');
  };

  const changeTrack = (taskId: string, trackKey: string, patch: Partial<MkvTrackOption>) => {
    setTasks((current) => current.map((task) => {
      if (task.id !== taskId || !task.trackOptions) return task;
      const trackOptions = task.trackOptions.map((track) => track.key === trackKey ? { ...track, ...patch } : track);
      const firstSelectedOutput = trackOptions.find((track) => track.selected)?.outputPath;
      return {
        ...task,
        trackOptions,
        outputPath: task.engine === 'mkvextract' && firstSelectedOutput ? firstSelectedOutput : task.outputPath,
      };
    }));
  };

  const changeAttachment = (taskId: string, attachmentKey: string, patch: Partial<MkvAttachmentOption>) => {
    setTasks((current) => current.map((task) => task.id === taskId && task.attachmentOptions
      ? { ...task, attachmentOptions: task.attachmentOptions.map((attachment) => attachment.key === attachmentKey ? { ...attachment, ...patch } : attachment) }
      : task));
  };

  const addAttachments = async (taskId: string) => {
    const selected = await window.desktopApi?.selectAttachments() ?? [];
    if (!selected.length) return;
    setTasks((current) => current.map((task) => task.id === taskId
      ? { ...task, attachmentOptions: [...(task.attachmentOptions ?? []), ...selected.map((item) => createNewAttachmentOption(item.path, item.size))] }
      : task));
    notify(`已添加 ${selected.length} 个附件，执行任务时写入新 MKV。`);
  };

  const replaceAttachment = async (taskId: string, attachmentKey: string) => {
    const selected = await window.desktopApi?.selectAttachments() ?? [];
    const replacement = selected[0];
    if (!replacement) return;
    changeAttachment(taskId, attachmentKey, { replacementPath: replacement.path, selected: true });
    notify('已选择替换内容；附件名称、MIME 与说明仍可单独编辑。');
  };

  const removeNewAttachment = (taskId: string, attachmentKey: string) => {
    setTasks((current) => current.map((task) => task.id === taskId && task.attachmentOptions
      ? { ...task, attachmentOptions: task.attachmentOptions.filter((attachment) => attachment.key !== attachmentKey) }
      : task));
  };

  const changeChapters = (taskId: string, chapterEditions: MkvChapterEdition[]) => {
    setTasks((current) => current.map((task) => task.id === taskId ? { ...task, chapterEditions } : task));
  };

  const deleteTask = (id: string) => {
    setTasks((current) => current.filter((task) => task.id !== id));
    setSelectedIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  };

  const duplicateTask = (id: string) => {
    const source = tasks.find((task) => task.id === id);
    if (!source) return;
    const duplicate: MediaTask = {
      ...structuredClone(source),
      id: globalThis.crypto.randomUUID(),
      outputPath: insertCopySuffix(source.outputPath),
      status: 'queued',
      progress: 0,
      speed: undefined,
      etaSeconds: undefined,
      createdAt: new Date().toISOString(),
    };
    setTasks((current) => [...current, duplicate]);
    setSelectedIds(new Set([duplicate.id]));
    notify('已复制任务。');
  };

  const previewTask = async (id: string) => {
    const task = tasks.find((item) => item.id === id);
    if (!task) return;
    setSelectedIds(new Set([id]));
    const result = await window.desktopApi?.previewMedia(task.sources[0]);
    if (result?.ok) notify('已使用 mpv 打开输入文件。');
    else notify(result?.error ?? '尚未检测到可用的 mpv 核心。', 'warning');
  };

  const showOutput = async (id: string) => {
    const task = tasks.find((item) => item.id === id);
    if (task) await window.desktopApi?.showItem(task.outputDirectory || task.outputPath);
  };

  const cancelTask = async (id: string) => {
    const task = tasks.find((item) => item.id === id);
    if (!task) return;
    if (task.status === 'running' || task.status === 'queued') {
      const accepted = await window.desktopApi?.cancelTask(id);
      if (accepted || task.status === 'queued') {
        setTasks((current) => current.map((item) => item.id === id ? { ...item, status: 'cancelled' } : item));
      } else {
        notify('当前任务已经结束，无法取消。', 'warning');
      }
    }
  };

  const startAll = async () => {
    if (!queuedTasks.length || !window.desktopApi) return;
    const fallbackMessages: string[] = [];
    const resolutions = queuedTasks.map((task) => capabilities
      ? resolveHardwareEncoder(task, capabilities)
      : { task });
    const blocked = resolutions.find((resolution) => resolution.error);
    if (blocked?.error) {
      notify(blocked.error, 'error');
      return;
    }
    const prepared = resolutions.map((resolution) => {
      if (resolution.fallback) fallbackMessages.push(`${resolution.fallback.from} → ${resolution.fallback.to}`);
      return resolution.task;
    });

    if (fallbackMessages.length) {
      const unique = [...new Set(fallbackMessages)];
      notify(`硬件编码不可用，已降级：${unique.join('、')}`, 'warning');
    }
    const preparedById = new Map(prepared.map((task) => [task.id, task]));
    setTasks((current) => current.map((task) => preparedById.get(task.id) ?? task));
    const result = await window.desktopApi.startTasks(prepared);
    if (!result.accepted) notify(result.error ?? '无法启动任务队列', 'error');
  };

  const onDragEnter = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current += 1;
    setIsDragging(true);
  };
  const onDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current -= 1;
    if (dragDepth.current <= 0) setIsDragging(false);
  };
  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);
    const paths = [...event.dataTransfer.files].map((file) => {
      try { return window.desktopApi?.getPathForFile(file) ?? file.name; }
      catch { return file.name; }
    });
    addInputPaths(paths);
  };

  const currentTask = tasks.find((task) => task.status === 'running') ?? tasks.find((task) => task.status === 'queued');
  const panelCommand = selectedTask ? buildCommandPreview(selectedTask) : undefined;
  const readyEngines = new Map(engines.map((engine) => [engine.name, engine.state === 'ready']));
  const queuedTasks = tasks.filter((task) => task.status === 'queued');
  const canRun = queuedTasks.length > 0
    && !tasks.some((task) => task.status === 'running')
    && queuedTasks.every((task) => readyEngines.get(task.engine))
    && queuedTasks.every((task) => !isMkvToolTask(task) || (task.inspectionStatus === 'ready' && selectedTrackCount(task) > 0))
    && (!queuedTasks.some((task) => task.engine === 'ffmpeg') || capabilities?.state === 'ready');

  useEffect(() => {
    if (!hydrated || !window.desktopApi) return;
    const resourceCount = panelLayout.resourceView === 'attachments'
      ? selectedTask?.attachmentOptions?.length ?? 0
      : panelLayout.resourceView === 'chapters'
        ? countChapterAtoms(selectedTask?.chapterEditions)
        : selectedTask?.trackOptions?.length ?? 0;
    const preferred = preferredWindowSize({
      taskCount: tasks.length,
      resourceView: panelLayout.resourceView,
      resourceCount,
      panelExpanded: panelLayout.panelExpanded,
      diagnosticsOpen: showDiagnostics,
      mkvEditor: panelLayout.mkvEditor,
    });
    const timer = window.setTimeout(() => {
      void window.desktopApi?.fitWindow({
        ...preferred,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [hydrated, panelLayout, selectedTask?.attachmentOptions?.length, selectedTask?.chapterEditions, selectedTask?.trackOptions?.length, showDiagnostics, tasks.length]);

  return (
    <div
      className="app-shell"
      onDragEnter={onDragEnter}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="app-titlebar">
        <div className="brand-mark"><Boxes size={19} /></div>
        <div className="brand-copy"><strong>大河工具箱</strong><span>Dahe Toolbox</span></div>
        <div className="titlebar-spacer" />
        <div className="engine-summary no-drag">
          {(['ffmpeg', 'mpv', 'mkvmerge'] as const).map((name) => {
            const engine = engines.find((item) => item.name === name);
            const ready = engine?.state === 'ready';
            return <span key={name} className={ready ? 'is-ready' : ''} title={engine?.version ?? engine?.error ?? '检测中'}>{ready ? <CircleCheck size={13} /> : <CircleAlert size={13} />}{name}</span>;
          })}
        </div>
        <button type="button" className="title-settings no-drag" title="核心与硬件检测" onClick={() => setShowDiagnostics(true)}><Settings2 size={17} /></button>
      </header>

      <FeatureBar selected={selectedFeatureId} onSelect={selectFeature} />
      <CommandBar
        feature={feature}
        presetId={preset?.id}
        outputDirectory={outputDirectory}
        taskCount={queuedTasks.length}
        canRun={canRun}
        onPresetChange={changePreset}
        onSelectFiles={() => void selectFiles()}
        onSelectFolder={() => void selectFolder()}
        onSelectOutput={() => void selectOutput()}
        onStartAll={() => void startAll()}
      />
      <CurrentTaskStrip task={currentTask} onCancel={(id) => void cancelTask(id)} />
      <TaskTable
        tasks={tasks}
        selectedIds={selectedIds}
        activeFeature={feature}
        isDragging={isDragging}
        onToggle={toggleTask}
        onToggleAll={toggleAll}
        onDelete={deleteTask}
        onDuplicate={duplicateTask}
        onPreview={(id) => void previewTask(id)}
        onShowOutput={(id) => void showOutput(id)}
        onCancel={(id) => void cancelTask(id)}
      />
      <ParameterPanel
        parameters={panelParameters}
        modeLabel={selectedTask ? `正在编辑 ${selectedTasks.length} 个任务` : '用于之后创建的新任务'}
        presetName={selectedTask?.presetName ?? panelPreset?.name ?? '尚未选择预设'}
        presetDescription={panelPreset?.description ?? '选择功能后显示预设说明。'}
        compatibility={panelPreset?.compatibility ?? '—'}
        commandPreview={panelCommand}
        capabilities={capabilities}
        engine={panelFeature?.engine}
        task={selectedTask}
        multipleTasks={selectedTasks.length > 1}
        onChange={changeParameters}
        onTrackChange={changeTrack}
        onAttachmentChange={changeAttachment}
        onAddAttachments={(id) => void addAttachments(id)}
        onReplaceAttachment={(id, key) => void replaceAttachment(id, key)}
        onRemoveNewAttachment={removeNewAttachment}
        onChaptersChange={changeChapters}
        onLayoutChange={setPanelLayout}
        onRetryInspection={(id) => {
          const target = tasks.find((task) => task.id === id);
          if (target) void inspectTasks([target]);
        }}
        onReset={resetParameters}
      />

      <footer className="status-bar">
        <span><Activity size={13} />任务 {tasks.length}</span>
        <span>等待 {queuedTasks.length}</span>
        <span>完成 {tasks.filter((task) => task.status === 'completed').length}</span>
        <span className="status-spacer" />
        <span>{hydrated ? '状态已加载并自动保存' : '正在加载工作区状态…'}</span>
      </footer>

      {toast && <div className={`toast toast-${toast.kind}`}>{toast.kind === 'ok' ? <CircleCheck size={17} /> : <CircleAlert size={17} />}{toast.message}</div>}
      {showDiagnostics && <EngineDiagnostics engines={engines} capabilities={capabilities} onClose={() => setShowDiagnostics(false)} />}
    </div>
  );
}
