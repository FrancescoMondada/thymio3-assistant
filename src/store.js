// A very small observable state, read by React with useSyncExternalStore (as in the sibling apps: plain JavaScript, no React inside).
export function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
      if (next === state) return;
      state = next;
      for (const l of listeners) l();
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
