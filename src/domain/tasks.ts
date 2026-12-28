import { joinPath, splitPath } from '../../shared/paths';
import type { FeatureDefinition, MediaTask, PresetDefinition, TaskParameters } from '../../shared/types';

interface CreateTasksOptions {
  feature: FeatureDefinition;
  preset: PresetDefinition;
  parameters?: TaskParameters;
  inputPaths: string[];
  outputDirectory?: string;
  now?: () => Date;
  idFactory?: () => string;
}

function uniquePaths(paths: string[]): string[] {
  const seen = new Set<string>();
  return paths.filter((candidate) => {
    const key = candidate.trim().toLocaleLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function outputPathFor(inputPath: string, parameters: TaskParameters, directory: string, grouped: boolean): string {
  const input = splitPath(inputPath);
  const extension = parameters.outputFormat === 'source' ? input.extension || 'bin' : parameters.outputFormat.replace(/^\./, '');
  const suffix = parameters.outputSuffix || (grouped ? '_merged' : '');
  const baseName = grouped ? input.baseName || 'output' : input.baseName;
  return joinPath(directory, `${baseName}${suffix}.${extension}`, input.separator);
}

export function isMkvTask(task: MediaTask): boolean {
  return task.engine !== 'ffmpeg';
}

export function createTasks(options: CreateTasksOptions): MediaTask[] {
  const { feature, preset } = options;
  const inputs = uniquePaths(options.inputPaths);
  if (!inputs.length) return [];

  const now = options.now ?? (() => new Date());
  const idFactory = options.idFactory ?? (() => globalThis.crypto.randomUUID());
  const parameters = options.parameters ?? preset.parameters;
  const grouped = feature.groupMode === 'all-inputs-one-task';

  return (grouped ? [inputs] : inputs.map((input) => [input])).map((sources) => {
    const outputDirectory = options.outputDirectory || splitPath(sources[0]).directory;
    return {
      id: idFactory(),
      featureId: feature.id,
      featureName: feature.name,
      presetId: preset.id,
      presetName: preset.name,
      engine: feature.engine,
      sources,
      outputPath: outputPathFor(sources[0], parameters, outputDirectory, grouped),
      outputDirectory,
      parameters: structuredClone(parameters),
      status: 'queued',
      progress: 0,
      createdAt: now().toISOString(),
      inspectionStatus: feature.engine === 'ffmpeg' ? undefined : 'loading',
    };
  });
}

/** Replaces the parameters and the output name that follows from them. Extraction names come from the tracks instead. */
export function withParameters(task: MediaTask, parameters: TaskParameters): MediaTask {
  const next = { ...task, parameters: structuredClone(parameters) };
  if (task.engine === 'mkvextract') return next;
  const grouped = task.sources.length > 1 || task.featureId === 'mkv-workshop' || task.featureId === 'video-merge';
  return { ...next, outputPath: outputPathFor(task.sources[0], parameters, task.outputDirectory || splitPath(task.sources[0]).directory, grouped) };
}
