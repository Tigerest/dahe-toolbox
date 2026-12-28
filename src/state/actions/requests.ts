/** Remembers the newest request per task, so answers to superseded or abandoned requests can be ignored. */
export interface RequestTracker {
  /** Supersedes earlier requests for the task. The returned function tells whether this one still counts. */
  begin: (taskId: string) => () => boolean;
  abandon: (taskId: string) => void;
}

export function createRequestTracker(): RequestTracker {
  const newest = new Map<string, symbol>();
  return {
    begin: (taskId) => {
      const request = Symbol(taskId);
      newest.set(taskId, request);
      return () => newest.get(taskId) === request;
    },
    abandon: (taskId) => {
      newest.delete(taskId);
    },
  };
}
