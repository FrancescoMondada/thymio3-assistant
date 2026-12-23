// What is on the disk: the files the libraries kept in the browser's storage (its caches, and the private folder of the voices), grouped
// by model. The same list is used to show the sizes and to "forget" a model: what is shown is what is deleted.

// -> { module: 'stt' | 'llm' | 'tts' | 'tools' | 'other', model }
export function describeFile(url) {
  const u = String(url);
  let m;
  if (/\.(wasm|mjs)(\?|$)/.test(u)) return { module: 'tools', model: 'programmes de calcul' };
  if ((m = /\/Xenova\/(whisper-[a-z]+)\//.exec(u))) return { module: 'stt', model: m[1] };
  if ((m = /\/Xenova\/(mms-tts-[a-z]+)\//.exec(u))) return { module: 'tts', model: `Xenova/${m[1]}` };
  if ((m = /\/onnx-community\/([^/]+)\//.exec(u))) return { module: 'llm', model: m[1] };
  if ((m = /\/mlc-ai\/(.+?)-q4f\d+(?:_1)?-MLC\//.exec(u))) return { module: 'llm', model: m[1] };
  if ((m = /^piper\/(.+?)\.onnx(\.json)?$/.exec(u))) return { module: 'tts', model: m[1] };
  return { module: 'other', model: u.split('/').pop() || u };
}

const sizeOf = async (response) => Number(response.headers.get('content-length')) || (await response.blob()).size;

async function listFiles({ caches, storage }) {
  const files = [];
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (response) files.push({ where: 'cache', cache: name, url: request.url, bytes: await sizeOf(response) });
    }
  }
  try {
    const dir = await (await storage.getDirectory()).getDirectoryHandle('piper');
    for await (const [name, handle] of dir.entries()) if (handle.kind === 'file') files.push({ where: 'voices', url: `piper/${name}`, bytes: (await handle.getFile()).size });
  } catch { /* no voice stored yet */ }
  return files;
}

// -> [{ module, model, bytes, files }]  the biggest first
export async function takeInventory(env = { caches: globalThis.caches, storage: globalThis.navigator?.storage }) {
  const groups = new Map();
  for (const file of await listFiles(env)) {
    const { module, model } = describeFile(file.url);
    const key = `${module}/${model}`;
    if (!groups.has(key)) groups.set(key, { module, model, bytes: 0, files: [] });
    const g = groups.get(key);
    g.bytes += file.bytes;
    g.files.push(file);
  }
  return [...groups.values()].sort((a, b) => b.bytes - a.bytes);
}

export async function forgetFiles(item, env = { caches: globalThis.caches, storage: globalThis.navigator?.storage }) {
  for (const file of item.files) {
    if (file.where === 'cache') await (await env.caches.open(file.cache)).delete(file.url);
    else await (await (await env.storage.getDirectory()).getDirectoryHandle('piper')).removeEntry(file.url.slice('piper/'.length));
  }
}

// The number of numbers of a WebLLM model, from its own list of weights (null: not on the disk).
export async function countWebllmWeights(item, env = { caches: globalThis.caches }) {
  const file = item?.files.find((f) => f.url.endsWith('/tensor-cache.json') || f.url.endsWith('/ndarray-cache.json'));
  if (!file) return null;
  const response = await (await env.caches.open(file.cache)).match(file.url);
  const meta = (await response.json())?.metadata;
  return meta?.ParamBytes && meta?.BitsPerParam ? Math.round(meta.ParamBytes * 8 / meta.BitsPerParam) : null;
}
