export interface Store<State> {
  getState(): State;
  setState(update: Partial<State> | ((current: State) => Partial<State>)): void;
  subscribe(listener: () => void): () => void;
}

/**
 * A minimal external store. `getState()` is always current, including after an
 * `await`, so actions never work from the stale values a React closure would hold.
 */
export function createStore<State extends object>(initial: State): Store<State> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    setState: (update) => {
      const patch = typeof update === 'function' ? update(state) : update;
      if (Object.entries(patch).every(([key, value]) => Object.is(state[key as keyof State], value))) return;
      state = { ...state, ...patch };
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
