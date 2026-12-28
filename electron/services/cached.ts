/**
 * Remembers one asynchronous result. Callers share a load that is under way, and a
 * refresh joins it as well: its answer is still to come, so a second load would only repeat the work.
 */
export function cached<Value>(load: () => Promise<Value>): (refresh?: boolean) => Promise<Value> {
  let result: Promise<Value> | undefined;
  let loading = false;
  return (refresh = false) => {
    if (!result || (refresh && !loading)) {
      loading = true;
      result = load().finally(() => { loading = false; });
    }
    return result;
  };
}
