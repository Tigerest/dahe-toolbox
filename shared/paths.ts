/**
 * String-only path helpers. The sandboxed renderer has no `node:path`, and saved
 * tasks may hold either separator, so both processes use these for media paths.
 */

export interface PathParts {
  directory: string;
  fileName: string;
  baseName: string;
  extension: string;
  separator: '\\' | '/';
}

function lastSeparator(filePath: string): number {
  return Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
}

export function splitPath(filePath: string): PathParts {
  const slash = lastSeparator(filePath);
  const fileName = filePath.slice(slash + 1);
  const dot = fileName.lastIndexOf('.');
  const hasExtension = dot > 0;
  return {
    directory: slash >= 0 ? filePath.slice(0, slash) : '',
    fileName,
    baseName: hasExtension ? fileName.slice(0, dot) : fileName,
    extension: hasExtension ? fileName.slice(dot + 1) : '',
    separator: filePath.includes('\\') ? '\\' : '/',
  };
}

export function fileNameOf(filePath: string): string {
  return splitPath(filePath).fileName;
}

export function joinPath(directory: string, fileName: string, separator: '\\' | '/'): string {
  return directory ? `${directory.replace(/[\\/]$/, '')}${separator}${fileName}` : fileName;
}

/** Comparison key for Windows paths, which ignore case and separator style. */
export function pathKey(filePath: string): string {
  return filePath.replaceAll('/', '\\').toLocaleLowerCase();
}

/** `clip.mkv` + `_2` → `clip_2.mkv`. */
export function appendToBaseName(filePath: string, suffix: string): string {
  const dot = filePath.lastIndexOf('.');
  return dot > lastSeparator(filePath)
    ? `${filePath.slice(0, dot)}${suffix}${filePath.slice(dot)}`
    : `${filePath}${suffix}`;
}

/** VobSub extraction writes a `.sub` file beside the `.idx` that represents it. */
export function withCompanionFiles(outputPath: string): string[] {
  return /\.idx$/i.test(outputPath) ? [outputPath, outputPath.replace(/\.idx$/i, '.sub')] : [outputPath];
}
