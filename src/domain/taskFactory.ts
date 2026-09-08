import type { FeatureDefinition, MediaTask, PresetDefinition, TaskParameters } from './types';

interface CreateTasksOptions {
  feature: FeatureDefinition;
  preset: PresetDefinition;
  parameters?: TaskParameters;
  inputPaths: string[];
  outputDirectory?: string;
  now?: () => Date;
  idFactory?: () => string;
}

function pathParts(filePath: string) {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  const directory = slash >= 0 ? filePath.slice(0, slash) : '';
  const filename = slash >= 0 ? filePath.slice(slash + 1) : filePath;
  const dot = filename.lastIndexOf('.');
  const hasExtension = dot > 0;
  return {
    directory,
    filename,
    basename: hasExtension ? filename.slice(0, dot) : filename,
    extension: hasExtension ? filename.slice(dot + 1) : '',
    separator: filePath.includes('\\') ? '\\' : '/',
  };
}

function joinPath(directory: string, filename: string, separator: string): string {
  if (!directory) return filename;
  return `${directory.replace(/[\\/]$/, '')}${separator}${filename}`;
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

function cloneParameters(parameters: TaskParameters): TaskParameters {
  return structuredClone(parameters);
}

function outputPathFor(
  inputPath: string,
  parameters: TaskParameters,
  explicitDirectory: string | undefined,
  grouped: boolean,
): { outputPath: string; outputDirectory: string } {
  const input = pathParts(inputPath);
  const outputDirectory = explicitDirectory || input.directory;
  const extension = parameters.outputFormat === 'source'
    ? (input.extension || 'bin')
    : parameters.outputFormat.replace(/^\./, '');
  const base = grouped ? `${input.basename || 'output'}${parameters.outputSuffix || '_merged'}` : `${input.basename}${parameters.outputSuffix}`;
  return {
    outputDirectory,
    outputPath: joinPath(outputDirectory, `${base}.${extension}`, input.separator),
  };
}

export function createTasks(options: CreateTasksOptions): MediaTask[] {
  const inputs = uniquePaths(options.inputPaths);
  if (!inputs.length) return [];

  const now = options.now ?? (() => new Date());
  const idFactory = options.idFactory ?? (() => globalThis.crypto.randomUUID());
  const parameters = options.parameters ?? options.preset.parameters;
  const grouped = options.feature.groupMode === 'all-inputs-one-task';
  const taskInputs = grouped ? [inputs] : inputs.map((input) => [input]);

  return taskInputs.map((sources) => {
    const output = outputPathFor(sources[0], parameters, options.outputDirectory, grouped);
    return {
      id: idFactory(),
      featureId: options.feature.id,
      featureName: options.feature.name,
      presetId: options.preset.id,
      presetName: options.preset.name,
      engine: options.feature.engine,
      sources,
      outputPath: output.outputPath,
      outputDirectory: output.outputDirectory,
      parameters: cloneParameters(parameters),
      status: 'queued',
      progress: 0,
      createdAt: now().toISOString(),
      inspectionStatus: options.feature.engine === 'mkvmerge' || options.feature.engine === 'mkvextract' ? 'loading' : undefined,
    };
  });
}

export function filenameOf(filePath: string): string {
  return pathParts(filePath).filename;
}

export function refreshTaskOutput(task: MediaTask, parameters: TaskParameters): Pick<MediaTask, 'parameters' | 'outputPath'> {
  if (task.engine === 'mkvextract') return { parameters: cloneParameters(parameters), outputPath: task.outputPath };
  const grouped = task.sources.length > 1 || task.featureId === 'mkv-workshop' || task.featureId === 'video-merge';
  const output = outputPathFor(task.sources[0], parameters, task.outputDirectory, grouped);
  return { parameters: cloneParameters(parameters), outputPath: output.outputPath };
}
