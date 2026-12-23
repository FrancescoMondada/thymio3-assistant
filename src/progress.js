// Turns transformers.js download events (one per file) into one fraction and one line of text.
export function tjsProgress(onProgress) {
  const files = new Map();
  return (e) => {
    if (!e?.file) return;
    if (e.status === 'progress') files.set(e.file, { loaded: e.loaded || 0, total: e.total || 0 });
    else if (e.status === 'done') { const f = files.get(e.file); if (f) f.loaded = f.total; }
    else return;
    let loaded = 0, total = 0;
    for (const f of files.values()) { loaded += f.loaded; total += f.total; }
    if (total > 0) onProgress?.(loaded / total, `${Math.round(loaded / 1e6)} / ${Math.round(total / 1e6)} MB`);
  };
}
