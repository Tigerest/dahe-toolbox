import { Activity, ArrowRight, Boxes, CircleAlert, CircleCheck, HelpCircle, Settings2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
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
  appendTrackSources,
  createAttachmentOptions,
  createChapterEditions,
  createNewAttachmentOption,
  createTrackOptions,
  isMkvToolTask,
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
import { FEATURE_GUIDES, type ParameterTab } from './domain/featureGuides';
import { editRestriction, filterTasks, outputPaths, parametersForPreset, relocateTask, reserveTaskOutputs, resetCompletedTasks, retryTask, taskIssue, type TaskFilter } from './domain/workflow';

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

export default function App() {
  const [selectedFeatureId, setSelectedFeatureId] = useState<FeatureId | null>('video-transcode');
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
  const [checkingEngines, setCheckingEngines] = useState(false);
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [query, setQuery] = useState('');
  const [showHelp, setShowHelp] = useState(true);
  const [submittedIds, setSubmittedIds] = useState<Set<string>>(new Set());
  const submittedRef = useRef(new Set<string>());
  const inspectionRequests = useRef(new Map<string, number>());
  const inspectionSequence = useRef(0);
  const trackImports = useRef(new Map<string, symbol>());
  const pendingTrackImports = useRef(new Set<string>());
  const [importingTaskIds, setImportingTaskIds] = useState(new Set<string>());
  const resetRequests = useRef(new Map<string, symbol>());
  const resetPending = useRef(false);
  const [resettingTasks, setResettingTasks] = useState(false);
  const [panelRequest, setPanelRequest] = useState<{ tab: ParameterTab; sequence: number; reveal?: boolean }>({ tab: 'preset', sequence: 0 });
  const [removedTasks, setRemovedTasks] = useState<MediaTask[]>([]);
  const [saveStatus, setSaveStatus] = useState('正在加载工作区…');
  const toastTimer = useRef<number | undefined>(undefined);
  const [panelLayout, setPanelLayout] = useState<{ resourceView: ResourceView; panelExpanded: boolean; mkvEditor: boolean }>({
    resourceView: 'tracks', panelExpanded: true, mkvEditor: false,
  });
  const dragDepth = useRef(0);
  const mainRef = useRef<HTMLElement>(null);
  const saveFailureShown = useRef(false);

  const feature = getFeature(selectedFeatureId);
  const presetId = feature ? selectedPresetByFeature[feature.id] : undefined;
  const preset = feature ? getPreset(feature, presetId) : undefined;
  const selectedTasks = useMemo(() => tasks.filter((task) => selectedIds.has(task.id)), [tasks, selectedIds]);
  const selectedTask = selectedTasks[0];
  const visibleTasks = useMemo(() => filterTasks(tasks, filter, query), [tasks, filter, query]);
  const restriction = editRestriction(selectedTasks, submittedIds);
  const guide = feature ? FEATURE_GUIDES[feature.id] : undefined;
  const panelFeature = selectedTask ? getFeature(selectedTask.featureId) : feature;
  const panelPreset = panelFeature
    ? getPreset(panelFeature, selectedTask?.presetId ?? selectedPresetByFeature[panelFeature.id])
    : undefined;
  const panelParameters = selectedTask?.parameters
    ?? (feature && preset ? draftsByFeature[feature.id] ?? preset.parameters : DEFAULT_PARAMETERS);

  const notify = useCallback((message: string, kind: 'ok' | 'warning' | 'error' = 'ok') => {
    window.clearTimeout(toastTimer.current);
    setToast({ message, kind });
    toastTimer.current = window.setTimeout(() => setToast(null), kind === 'ok' ? 3500 : 6500);
  }, []);

  const openPanel = (tab: ParameterTab, reveal = true) => setPanelRequest((current) => ({ tab, sequence: current.sequence + 1, reveal }));
  const editDraft = (tab: ParameterTab = guide?.target ?? 'preset') => { setSelectedIds(new Set()); openPanel(tab); };
  const canEditTask = (task: MediaTask) => !editRestriction([task], submittedRef.current);

  const refreshEngines = async () => {
    if (!window.desktopApi || checkingEngines) return;
    setCheckingEngines(true);
    try {
      const [detected, detectedCapabilities] = await Promise.all([window.desktopApi.detectEngines(), window.desktopApi.detectFfmpegCapabilities()]);
      setEngines(detected); setCapabilities(detectedCapabilities);
      notify('核心与硬件检测已更新。');
    } catch (error) { notify(`检测失败：${String(error)}`, 'error'); }
    finally { setCheckingEngines(false); }
  };

  const inspectTasks = useCallback(async (candidates: MediaTask[]) => {
    const inspectable = candidates.filter(isMkvToolTask);
    if (!inspectable.length) return;
    const requests = inspectable.map((candidate) => {
      const sequence = ++inspectionSequence.current;
      inspectionRequests.current.set(candidate.id, sequence);
      return { candidate, sequence };
    });
    setTasks((current) => current.map((task) => inspectable.some((item) => item.id === task.id)
      ? { ...task, inspectionStatus: 'loading', inspectionError: undefined }
      : task));

    await Promise.all(requests.map(async ({ candidate, sequence }) => {
      try {
        if (!window.desktopApi) throw new Error('桌面桥接尚未就绪');
        const results = await Promise.all(candidate.sources.map((source) => window.desktopApi!.inspectMedia(source)));
        const failure = results.find((result) => !result.ok);
        if (failure && !failure.ok) throw new Error(failure.error);
        const sourceInfo = results.map((result) => (result as { ok: true; info: MediaSourceInfo }).info);
        const attachmentOptions = createAttachmentOptions(sourceInfo);
        const chapterEditions = createChapterEditions(sourceInfo);
        setTasks((current) => current.map((task) => {
          if (task.id !== candidate.id || inspectionRequests.current.get(candidate.id) !== sequence || submittedRef.current.has(task.id)) return task;
          const trackOptions = createTrackOptions(task, sourceInfo);
          const firstSelectedOutput = trackOptions.find((track) => track.selected)?.outputPath;
          return reserveTaskOutputs([{
            ...task, sourceInfo, trackOptions, attachmentOptions, chapterEditions,
            outputPath: task.engine === 'mkvextract' && firstSelectedOutput ? firstSelectedOutput : task.outputPath,
            inspectionStatus: 'ready', inspectionError: undefined,
          }], current.filter((item) => item.id !== task.id))[0];
        }));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setTasks((current) => current.map((task) => task.id === candidate.id && inspectionRequests.current.get(candidate.id) === sequence && !submittedRef.current.has(task.id)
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
    void hydrate().catch((error) => {
      if (active) { setHydrated(true); notify(`工作区初始化失败：${String(error)}`, 'error'); }
    });
    return () => { active = false; };
  }, [inspectTasks, notify]);

  useEffect(() => {
    if (!window.desktopApi) return;
    return window.desktopApi.onTaskEvent((event) => {
      if (event.type === 'complete' || event.type === 'failed' || (event.type === 'status' && event.status === 'cancelled')) {
        submittedRef.current.delete(event.taskId);
        setSubmittedIds(new Set(submittedRef.current));
      }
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
          return { ...task, status: event.status, etaSeconds: undefined, error: event.status === 'running' ? undefined : task.error };
        }
        return task;
      }));
      if (event.type === 'failed') notify(event.error ?? '任务执行失败', 'error');
      if (event.type === 'complete') notify('任务处理完成。');
    });
  }, [notify]);

  useEffect(() => {
    if (!hydrated || !window.desktopApi) return;
    setSaveStatus('正在保存…');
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
        setSaveStatus(result.ok ? '工作区已自动保存' : '自动保存失败');
      }).catch((error) => { setSaveStatus('自动保存失败'); notify(`自动保存失败：${String(error)}`, 'error'); });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draftsByFeature, hydrated, notify, outputDirectory, selectedFeatureId, selectedPresetByFeature, tasks]);

  const selectFeature = (id: FeatureId) => {
    const nextFeature = getFeature(id)!;
    const nextPreset = getPreset(nextFeature, selectedPresetByFeature[id]);
    setSelectedFeatureId(id);
    setSelectedIds(new Set());
    setQuery(''); setFilter('all');
    openPanel(FEATURE_GUIDES[id].target, false);
    mainRef.current?.scrollTo({ top: 0 });
    setDraftsByFeature((current) => current[id]
      ? current
      : { ...current, [id]: cloneParameters(nextPreset.parameters) });
  };

  const changePreset = (nextPresetId: string) => {
    if (!feature) return;
    const nextPreset = getPreset(feature, nextPresetId);
    setSelectedPresetByFeature((current) => ({ ...current, [feature.id]: nextPreset.id }));
    setDraftsByFeature((current) => ({ ...current, [feature.id]: parametersForPreset(feature.id, nextPreset.parameters, current[feature.id]) }));
    setSelectedIds(new Set());
  };

  const addInputPaths = useCallback((paths: string[]) => {
    if (!paths.length) return;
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
    setTasks((current) => [...current, ...reserveTaskOutputs(added, current)]);
    setSelectedIds(new Set([added[0].id]));
    setFilter('all');
    setQuery('');
    setPanelRequest((current) => ({ tab: FEATURE_GUIDES[feature.id].target, sequence: current.sequence + 1, reveal: true }));
    void inspectTasks(added);
    notify(`已使用“${preset.name}”创建 ${added.length} 个任务。`);
  }, [draftsByFeature, feature, inspectTasks, notify, outputDirectory, preset]);

  const selectFiles = async () => {
    if (!window.desktopApi) { notify('请在桌面应用中添加本地文件。', 'warning'); return; }
    try { addInputPaths(await window.desktopApi.selectFiles()); } catch (error) { notify(`添加文件失败：${String(error)}`, 'error'); }
  };
  const selectFolder = async () => {
    if (!window.desktopApi) { notify('请在桌面应用中添加本地文件夹。', 'warning'); return; }
    try { const paths = await window.desktopApi.selectFolderFiles(); addInputPaths(paths); } catch (error) { notify(`读取文件夹失败：${String(error)}`, 'error'); }
  };
  const selectOutput = async () => {
    try {
      const selected = await window.desktopApi?.selectOutputDirectory();
      if (selected) setOutputDirectory(selected);
    } catch (error) { notify(`选择目录失败：${String(error)}`, 'error'); }
  };

  const toggleTask = (id: string, additive: boolean) => {
    const target = tasks.find((task) => task.id === id);
    if (!additive && target) { setSelectedFeatureId(target.featureId); openPanel(FEATURE_GUIDES[target.featureId].target); }
    setSelectedIds((current) => {
      if (!additive) return new Set([id]);
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      const allVisibleSelected = visibleTasks.every((task) => current.has(task.id));
      visibleTasks.forEach((task) => { if (allVisibleSelected) next.delete(task.id); else next.add(task.id); });
      return next;
    });
  };

  const changeParameters = (patch: Partial<TaskParameters>) => {
    if (restriction) return;
    if (selectedIds.size) {
      setTasks((current) => current.map((task) => {
        if (!selectedIds.has(task.id) || !canEditTask(task)) return task;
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
    if (!panelPreset || restriction) return;
    if (selectedIds.size) {
      setTasks((current) => {
        const candidates = current.filter((task) => selectedIds.has(task.id) && canEditTask(task)).map((task) => {
          const ownPreset = getPreset(getFeature(task.featureId)!, task.presetId);
          return { ...task, ...refreshTaskOutput(task, task.previousOutputs?.length ? { ...ownPreset.parameters, outputSuffix: task.parameters.outputSuffix, overwrite: false } : ownPreset.parameters) };
        });
        const next = new Map(reserveTaskOutputs(candidates, current.filter((task) => !selectedIds.has(task.id))).map((task) => [task.id, task]));
        return current.map((task) => next.get(task.id) ?? task);
      });
    } else if (feature) {
      setDraftsByFeature((current) => ({ ...current, [feature.id]: cloneParameters(panelPreset.parameters) }));
    }
    notify('已恢复当前预设参数。');
  };

  const changeTrack = (taskId: string, trackKey: string, patch: Partial<MkvTrackOption>) => {
    setTasks((current) => current.map((task) => {
      if (task.id !== taskId || !task.trackOptions || !canEditTask(task)) return task;
      const trackOptions = task.trackOptions.map((track) => track.key === trackKey ? { ...track, ...patch } : track);
      const firstSelectedOutput = trackOptions.find((track) => track.selected)?.outputPath;
      return {
        ...task,
        trackOptions,
        outputPath: task.engine === 'mkvextract' && firstSelectedOutput ? firstSelectedOutput : task.outputPath,
      };
    }));
  };

  const addTaskSources = async (taskId: string, droppedPaths?: string[]) => {
    dragDepth.current = 0; setIsDragging(false);
    const target = tasks.find((task) => task.id === taskId);
    if (!target || pendingTrackImports.current.has(taskId) || !window.desktopApi) return;
    if (!canEditTask(target)) { if (droppedPaths?.length) notify(target.status === 'completed' ? '先点击“重置并编辑”，即可继续添加轨道。' : '当前任务不能编辑，请等待执行结束。', 'warning'); return; }
    if (target.engine !== 'mkvmerge' && target.featureId !== 'video-merge') return;
    const token = Symbol(taskId);
    trackImports.current.set(taskId, token);
    pendingTrackImports.current.add(taskId); setImportingTaskIds(new Set(pendingTrackImports.current));
    try {
      const selected = droppedPaths ?? await window.desktopApi.selectFiles();
      const existing = new Set(target.sources.map((source) => source.replaceAll('/', '\\').toLocaleLowerCase()));
      const paths = selected.filter((source) => {
        const key = source.replaceAll('/', '\\').toLocaleLowerCase();
        if (existing.has(key)) return false;
        existing.add(key); return true;
      });
      if (!paths.length) { if (selected.length) notify('所选文件已在当前任务中，可在列表恢复已移除的轨道。', 'warning'); return; }
      if (paths.length + target.sources.length > 200) throw new Error('单个任务最多添加 200 个输入文件。');
      const infos: MediaSourceInfo[] = [];
      if (target.engine === 'mkvmerge') {
        const results = await Promise.all(paths.map((source) => window.desktopApi!.inspectMedia(source)));
        for (let index = 0; index < results.length; index++) {
          const result = results[index];
          if (!result.ok) throw new Error(`${paths[index].split(/[\\/]/).pop()}：${result.error}`);
          infos.push(result.info);
        }
        appendTrackSources(target, infos); // Validate before committing any part of the import.
      }
      if (trackImports.current.get(taskId) !== token) return;
      setTasks((current) => current.map((task) => {
        if (task.id !== taskId || trackImports.current.get(taskId) !== token || !canEditTask(task)) return task;
        return task.engine === 'mkvmerge' ? appendTrackSources(task, infos) : { ...task, sources: [...task.sources, ...paths] };
      }));
      notify(target.engine === 'mkvmerge' ? `已向当前任务添加 ${infos.reduce((sum, info) => sum + info.tracks.length, 0)} 条轨道。` : `已向合并清单添加 ${paths.length} 个片段。`);
    } catch (error) { if (trackImports.current.get(taskId) === token) notify(`添加失败：${error instanceof Error ? error.message : String(error)}`, 'error'); }
    finally {
      if (trackImports.current.get(taskId) === token) {
        pendingTrackImports.current.delete(taskId); setImportingTaskIds(new Set(pendingTrackImports.current));
      }
    }
  };

  const removeMergeSource = (taskId: string, index: number) => {
    setTasks((current) => current.map((task) => task.id === taskId && task.featureId === 'video-merge' && canEditTask(task) && task.sources.length > 1
      ? { ...task, sources: task.sources.filter((_, sourceIndex) => sourceIndex !== index) } : task));
  };

  const changeAttachment = (taskId: string, attachmentKey: string, patch: Partial<MkvAttachmentOption>) => {
    setTasks((current) => current.map((task) => task.id === taskId && task.attachmentOptions && canEditTask(task)
      ? { ...task, attachmentOptions: task.attachmentOptions.map((attachment) => attachment.key === attachmentKey ? { ...attachment, ...patch } : attachment) }
      : task));
  };

  const addAttachments = async (taskId: string) => {
    const selected = await window.desktopApi?.selectAttachments() ?? [];
    if (!selected.length) return;
    setTasks((current) => current.map((task) => task.id === taskId && canEditTask(task)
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
    setTasks((current) => current.map((task) => task.id === taskId && task.attachmentOptions && canEditTask(task)
      ? { ...task, attachmentOptions: task.attachmentOptions.filter((attachment) => attachment.key !== attachmentKey) }
      : task));
  };

  const changeChapters = (taskId: string, chapterEditions: MkvChapterEdition[]) => {
    setTasks((current) => current.map((task) => task.id === taskId && canEditTask(task) ? { ...task, chapterEditions } : task));
  };

  const removeTasks = (ids: string[]) => {
    const removable = tasks.filter((task) => ids.includes(task.id) && task.status !== 'running' && !submittedRef.current.has(task.id));
    if (!removable.length) return;
    const removed = new Set(removable.map((task) => task.id));
    removed.forEach((id) => inspectionRequests.current.delete(id));
    removed.forEach((id) => { trackImports.current.delete(id); pendingTrackImports.current.delete(id); });
    removed.forEach((id) => resetRequests.current.delete(id));
    setImportingTaskIds(new Set(pendingTrackImports.current));
    setRemovedTasks(removable);
    setTasks((current) => current.filter((task) => !removed.has(task.id)));
    setSelectedIds((current) => new Set([...current].filter((id) => !removed.has(id))));
    notify(`已移除 ${removed.size} 条任务记录，输入和输出文件均保留。`);
  };

  const deleteTask = (id: string) => removeTasks([id]);

  const undoRemoval = () => {
    const restored = removedTasks.filter((task) => !tasks.some((item) => item.id === task.id));
    setTasks((current) => [...current, ...restored]);
    setRemovedTasks([]); setFilter('all'); setQuery('');
    void inspectTasks(restored.filter((task) => isMkvToolTask(task) && task.inspectionStatus !== 'ready'));
    notify('已恢复移除的任务记录。');
  };

  const retryTasks = (ids = [...selectedIds]) => {
    const targets = tasks.filter((task) => ids.includes(task.id) && !submittedRef.current.has(task.id) && ['failed', 'cancelled', 'paused'].includes(task.status));
    if (!targets.length) return;
    const targetIds = new Set(targets.map((task) => task.id));
    setTasks((current) => current.map((task) => targetIds.has(task.id) ? retryTask(task) : task));
    setFilter('all'); setQuery(''); setSelectedIds(targetIds);
    void inspectTasks(targets.filter((task) => isMkvToolTask(task) && task.inspectionStatus !== 'ready'));
    notify(`已将 ${targets.length} 个任务重新排队，点击开始执行。`);
  };

  const resetFinishedTasks = async (ids = [...selectedIds]) => {
    if (resetPending.current || !window.desktopApi) return;
    const targets = tasks.filter((task) => ids.includes(task.id) && task.status === 'completed' && !submittedRef.current.has(task.id));
    if (!targets.length) return;
    const targetIds = new Set(targets.map((task) => task.id));
    const token = Symbol('reset'); targets.forEach((task) => resetRequests.current.set(task.id, token));
    resetPending.current = true; setResettingTasks(true);
    const occupied: string[] = [];
    let snapshot = tasks;
    try {
      for (let attempt = 0; attempt < 1000; attempt++) {
        const validIds = new Set([...targetIds].filter((id) => resetRequests.current.get(id) === token));
        if (!validIds.size) return;
        const proposed = resetCompletedTasks(snapshot, validIds, submittedRef.current, occupied).filter((task) => validIds.has(task.id));
        const paths = proposed.flatMap(outputPaths);
        const conflicts: string[] = [];
        for (let offset = 0; offset < paths.length; offset += 200) conflicts.push(...await window.desktopApi.existingFiles(paths.slice(offset, offset + 200)));
        if (conflicts.length) { occupied.push(...conflicts); continue; }
        const pathKey = (value: string) => value.replaceAll('/', '\\').toLocaleLowerCase();
        const checked = new Set(paths.map(pathKey));
        let retrySnapshot: MediaTask[] | undefined;
        let currentIds = new Set<string>();
        // Commit only filenames checked on disk. Queue edits during IPC can reserve
        // a different name, so synchronously reject that update and check again.
        flushSync(() => setTasks((current) => {
          currentIds = new Set(current.filter((task) => validIds.has(task.id) && resetRequests.current.get(task.id) === token && task.status === 'completed' && !submittedRef.current.has(task.id)).map((task) => task.id));
          if (!currentIds.size) return current;
          const next = resetCompletedTasks(current, currentIds, submittedRef.current, occupied);
          if (next.filter((task) => currentIds.has(task.id)).flatMap(outputPaths).some((target) => !checked.has(pathKey(target)))) {
            retrySnapshot = current; return current;
          }
          return next;
        }));
        if (retrySnapshot) { snapshot = retrySnapshot; continue; }
        if (!currentIds.size) return;
        setSelectedIds(currentIds); setFilter('all'); setQuery('');
        const first = targets.find((task) => currentIds.has(task.id))!;
        setSelectedFeatureId(first.featureId); openPanel(FEATURE_GUIDES[first.featureId].target);
        void inspectTasks(targets.filter((task) => currentIds.has(task.id) && isMkvToolTask(task) && task.inspectionStatus !== 'ready'));
        notify(`已重置 ${currentIds.size} 个任务，可继续编辑。再次导出使用新文件名，保留已有结果。`);
        return;
      }
      throw new Error('同名结果过多，请先更改输出目录。');
    } catch (error) { notify(`重置失败：${error instanceof Error ? error.message : String(error)}`, 'error'); }
    finally { resetPending.current = false; setResettingTasks(false); }
  };

  const changeSelectedOutput = async () => {
    if (!selectedTasks.length || selectedTasks.some((task) => !canEditTask(task))) return;
    try {
      const directory = await window.desktopApi?.selectOutputDirectory();
      if (!directory) return;
      setTasks((current) => {
        const candidates = current.filter((task) => selectedIds.has(task.id) && canEditTask(task)).map((task) => relocateTask(task, directory));
        const next = new Map(reserveTaskOutputs(candidates, current.filter((task) => !selectedIds.has(task.id))).map((task) => [task.id, task]));
        return current.map((task) => next.get(task.id) ?? task);
      });
      notify('已更新所选任务的输出目录。');
    } catch (error) { notify(`更改输出目录失败：${String(error)}`, 'error'); }
  };

  const changeTaskPreset = (id: string) => {
    if (restriction || !panelFeature) return;
    const nextPreset = getPreset(panelFeature, id);
    setTasks((current) => {
      const candidates = current.filter((task) => selectedIds.has(task.id) && canEditTask(task)).map((task) => {
        const parameters = parametersForPreset(task.featureId, nextPreset.parameters, task.parameters);
        if (task.previousOutputs?.length) { parameters.outputSuffix = task.parameters.outputSuffix; parameters.overwrite = false; }
        const updated = { ...task, presetId: nextPreset.id, presetName: nextPreset.name, ...refreshTaskOutput(task, parameters) };
        if (task.engine === 'mkvextract' && task.sourceInfo) {
          const previousPaths = new Map(task.trackOptions?.map((track) => [track.key, track.outputPath]));
          updated.trackOptions = createTrackOptions(updated, task.sourceInfo).map((track) => task.previousOutputs?.length && previousPaths.get(track.key)
            ? { ...track, outputPath: previousPaths.get(track.key) } : track);
          updated.outputPath = updated.trackOptions.find((track) => track.selected)?.outputPath ?? updated.outputPath;
        }
        return updated;
      });
      const next = new Map(reserveTaskOutputs(candidates, current.filter((task) => !selectedIds.has(task.id))).map((task) => [task.id, task]));
      return current.map((task) => next.get(task.id) ?? task);
    });
    notify('已将预设应用到所选任务。');
  };

  const moveSource = (taskId: string, index: number, direction: -1 | 1) => {
    setTasks((current) => current.map((task) => {
      if (task.id !== taskId || !canEditTask(task) || task.featureId !== 'video-merge') return task;
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= task.sources.length) return task;
      const sources = [...task.sources];
      [sources[index], sources[nextIndex]] = [sources[nextIndex], sources[index]];
      return { ...task, sources };
    }));
  };

  const duplicateTask = (id: string) => {
    const source = tasks.find((task) => task.id === id);
    if (!source) return;
    const duplicate: MediaTask = {
      ...structuredClone(source),
      id: globalThis.crypto.randomUUID(),
      status: 'queued',
      progress: 0,
      speed: undefined,
      etaSeconds: undefined,
      error: undefined,
      createdAt: new Date().toISOString(),
    };
    setTasks((current) => [...current, ...reserveTaskOutputs([duplicate], current)]);
    setSelectedIds(new Set([duplicate.id]));
    setFilter('all'); setQuery('');
    if (isMkvToolTask(duplicate) && duplicate.inspectionStatus !== 'ready') void inspectTasks([duplicate]);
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
      if (!submittedRef.current.has(id) && task.status === 'queued') {
        setTasks((current) => current.map((item) => item.id === id ? { ...item, status: 'cancelled' } : item));
      } else if (!accepted) {
        notify('当前任务已经结束，无法取消。', 'warning');
      } else {
        notify('正在取消任务，请等待核心停止。');
      }
    }
  };

  const startAll = async (selectedOnly = false) => {
    const candidates = tasks.filter((task) => task.status === 'queued' && (!selectedOnly || selectedIds.has(task.id)));
    const reason = runBlocker(candidates);
    if (reason || !window.desktopApi || submittedRef.current.size) { if (reason) notify(reason, 'warning'); return; }
    const fallbackMessages: string[] = [];
    const resolutions = candidates.map((task) => capabilities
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
    submittedRef.current = new Set(prepared.map((task) => task.id));
    setSubmittedIds(new Set(submittedRef.current));
    try {
      const result = await window.desktopApi.startTasks(prepared);
      if (!result.accepted) {
        submittedRef.current.clear(); setSubmittedIds(new Set());
        notify(result.error ?? '无法启动任务队列', 'error');
      }
    } catch (error) {
      submittedRef.current.clear(); setSubmittedIds(new Set());
      notify(`启动失败：${String(error)}`, 'error');
    }
  };

  const onDragEnter = (event: React.DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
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

  const currentTask = tasks.find((task) => task.status === 'running');
  const panelCommand = selectedTask ? buildCommandPreview(selectedTask) : undefined;
  const readyEngines = new Map(engines.map((engine) => [engine.name, engine.state === 'ready']));
  const queuedTasks = tasks.filter((task) => task.status === 'queued');
  function runBlocker(candidates: MediaTask[]): string | undefined {
    if (!window.desktopApi) return '请在桌面应用中执行媒体处理。';
    if (!hydrated) return '正在加载工作区并检测处理核心…';
    if (submittedIds.size || tasks.some((task) => task.status === 'running')) return '队列正在运行，请等待本轮结束。';
    if (!candidates.length) return '没有等待中的任务；失败或取消的任务可以重新排队。';
    if (candidates.some((task) => pendingTrackImports.current.has(task.id))) return '正在添加轨道或片段，读取完成后即可开始。';
    const missing = candidates.find((task) => !readyEngines.get(task.engine));
    if (missing) return `缺少 ${missing.engine} 核心，请打开右上角“核心检测”查看。`;
    if (candidates.some((task) => task.engine === 'ffmpeg') && capabilities?.state !== 'ready') return 'FFmpeg 能力检测尚未就绪，请查看核心检测。';
    for (const task of candidates) {
      const issue = taskIssue(task, candidates, tasks);
      if (issue) return `${task.sources[0].split(/[\\/]/).pop()}：${issue}`;
    }
    return undefined;
  }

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
        <button type="button" className="title-settings no-drag" title="核心与硬件检测" onClick={() => setShowDiagnostics(true)}><Settings2 size={16} /><span>核心检测</span></button>
      </header>

      <div className="workspace-layout">
      <FeatureBar selected={selectedFeatureId} onSelect={selectFeature} />
      <main ref={mainRef} className={`workspace-main feature-${selectedFeatureId}`}>
      <section className="workspace-heading">
        <div><h1>{feature?.name}</h1><p>{guide?.intro}</p></div>
        <button className={`soft-button help-toggle ${showHelp ? 'is-active' : ''}`} onClick={() => setShowHelp((value) => !value)} aria-expanded={showHelp}><HelpCircle size={16} />使用说明</button>
      </section>
      {showHelp && guide && <div className="workflow-guide"><div><strong>{guide.steps}</strong><p>{guide.tip}</p></div><button className="text-button" onClick={() => { if (selectedTask?.featureId !== feature?.id) setSelectedIds(new Set()); openPanel(guide.target); }}>{guide.action}<ArrowRight size={14} /></button></div>}
      <CommandBar
        feature={feature}
        presetId={preset?.id}
        outputDirectory={outputDirectory}
        onPresetChange={changePreset}
        onSelectFiles={() => void selectFiles()}
        onSelectFolder={() => void selectFolder()}
        onSelectOutput={() => void selectOutput()}
        onResetOutput={() => setOutputDirectory('')}
        onEditDraft={() => editDraft()}
      />
      {currentTask && <CurrentTaskStrip task={currentTask} onCancel={(id) => void cancelTask(id)} />}
      <div className={`workbench-layout layout-${['mkv-workshop', 'track-extract', 'video-merge'].includes(panelFeature?.id ?? selectedFeatureId ?? '') ? 'composition' : panelFeature?.id === 'video-transcode' ? 'batch' : 'focused'}`}>
      <TaskTable
        presentation={['mkv-workshop', 'track-extract', 'video-merge'].includes(panelFeature?.id ?? selectedFeatureId ?? '') ? 'table' : 'cards'}
        tasks={visibleTasks}
        allTasks={tasks}
        selectedIds={selectedIds}
        submittedIds={submittedIds}
        activeFeature={feature}
        isDragging={isDragging}
        onToggle={toggleTask}
        onToggleAll={toggleAll}
        onDelete={deleteTask}
        onDuplicate={duplicateTask}
        onPreview={(id) => void previewTask(id)}
        onShowOutput={(id) => void showOutput(id)}
        onCancel={(id) => void cancelTask(id)}
        filter={filter}
        query={query}
        onFilter={(value) => { setFilter(value); setSelectedIds(new Set()); }}
        onQuery={(value) => { setQuery(value); setSelectedIds(new Set()); }}
        runReason={runBlocker(queuedTasks)}
        selectedRunReason={runBlocker(selectedTasks.filter((task) => task.status === 'queued'))}
        retryCount={selectedTasks.filter((task) => !submittedIds.has(task.id) && ['failed', 'cancelled', 'paused'].includes(task.status)).length}
        removableCount={selectedTasks.filter((task) => task.status !== 'running' && !submittedIds.has(task.id)).length}
        onClearSelection={() => editDraft()}
        onDeleteSelected={() => removeTasks([...selectedIds])}
        onClearCompleted={() => removeTasks(tasks.filter((task) => task.status === 'completed').map((task) => task.id))}
        onRetry={retryTasks}
        onResetCompleted={(ids) => void resetFinishedTasks(ids)}
        resettingTasks={resettingTasks}
        onStart={(selectedOnly) => void startAll(selectedOnly)}
        onSelectFiles={() => void selectFiles()}
        onSelectedOutput={() => void changeSelectedOutput()}
      />
      <div className="inspector-workspace">
      <ParameterPanel
        parameters={panelParameters}
        modeLabel={selectedTask ? `所选任务 · ${selectedTasks.length} 项${restriction ? ' · 只读' : ''}` : '新任务参数 · 添加文件时生效'}
        presetName={selectedTask?.presetName ?? panelPreset?.name ?? '尚未选择预设'}
        presetDescription={panelPreset?.description ?? '选择功能后显示预设说明。'}
        compatibility={panelPreset?.compatibility ?? '—'}
        commandPreview={panelCommand}
        capabilities={capabilities}
        engine={panelFeature?.engine}
        task={selectedTask}
        multipleTasks={selectedTasks.length > 1}
        feature={panelFeature}
        restriction={restriction}
        completedCount={selectedTasks.filter((task) => task.status === 'completed' && !submittedIds.has(task.id)).length}
        onResetCompleted={() => void resetFinishedTasks()}
        resettingTasks={resettingTasks}
        issue={selectedTask ? (selectedTask.error ?? taskIssue(selectedTask, queuedTasks, tasks)) : undefined}
        panelRequest={panelRequest}
        onEditDraft={() => editDraft()}
        onTaskPresetChange={changeTaskPreset}
        onMoveSource={moveSource}
        onOutputDirectory={() => void (selectedTask ? changeSelectedOutput() : selectOutput())}
        outputDirectory={selectedTask?.outputDirectory ?? outputDirectory}
        onChange={changeParameters}
        onTrackChange={changeTrack}
        onAddSources={(id, paths) => void addTaskSources(id, paths)}
        onRemoveSource={removeMergeSource}
        importingSources={!!selectedTask && importingTaskIds.has(selectedTask.id)}
        onDraftPresetChange={changePreset}
        onSelectFeature={selectFeature}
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
      </div>
      </div>
      </main>
      </div>

      <footer className="status-bar">
        <span><Activity size={13} />任务 {tasks.length}</span>
        <span>等待 {queuedTasks.length}</span>
        <span>完成 {tasks.filter((task) => task.status === 'completed').length}</span>
        <span className="status-spacer" />
        {removedTasks.length > 0 && <button className="text-button" onClick={undoRemoval}>撤销移除 ({removedTasks.length})</button>}
        <span>{window.desktopApi ? saveStatus : '浏览器预览 · 本地处理需桌面应用'}</span>
      </footer>

      {toast && <div role="status" aria-live="polite" className={`toast toast-${toast.kind}`}>{toast.kind === 'ok' ? <CircleCheck size={17} /> : <CircleAlert size={17} />}{toast.message}<button onClick={() => setToast(null)} aria-label="关闭提示"><X size={14} /></button></div>}
      {showDiagnostics && <EngineDiagnostics engines={engines} capabilities={capabilities} checking={checkingEngines} onRefresh={() => void refreshEngines()} onClose={() => setShowDiagnostics(false)} />}
    </div>
  );
}
