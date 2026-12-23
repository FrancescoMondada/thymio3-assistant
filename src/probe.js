// What the page really takes in memory, counted from the inside. It must be imported BEFORE the libraries that load the models.
//  - graphics memory: every GPUBuffer made and destroyed is counted, for the module that is loading (else the one that owns the device:
//    WebLLM asks for its own, the ONNX runtime of Whisper another);
//  - WebAssembly memory (where the models of the processor live): every WebAssembly.Memory the page makes. It can grow, never shrink.
export function installProbe(g = globalThis) {
  if (g.__thymioProbe) return g.__thymioProbe;
  let owner = null;                                  // the module that is loading now
  const gpu = {};                                    // module -> bytes alive
  const records = new WeakMap();                     // buffer -> record
  const byDevice = new WeakMap();                    // device -> Set of records
  const release = (rec) => { if (rec.alive) { rec.alive = false; gpu[rec.owner] -= rec.size; rec.set.delete(rec); } };
  const registry = g.FinalizationRegistry ? new g.FinalizationRegistry(release) : null;     // (a buffer dropped without destroy())

  const A = g.GPUAdapter?.prototype, D = g.GPUDevice?.prototype, B = g.GPUBuffer?.prototype;
  if (A?.requestDevice) {
    const request = A.requestDevice;
    A.requestDevice = async function (...args) {
      const mine = owner;
      const device = await request.apply(this, args);
      device.__thymioOwner = mine ?? 'other';
      return device;
    };
  }
  if (D?.createBuffer) {
    const create = D.createBuffer;
    D.createBuffer = function (descriptor) {
      const buffer = create.call(this, descriptor);
      if (!byDevice.has(this)) byDevice.set(this, new Set());
      const rec = { owner: owner ?? this.__thymioOwner ?? 'other', size: descriptor.size, alive: true, set: byDevice.get(this) };
      gpu[rec.owner] = (gpu[rec.owner] ?? 0) + rec.size;
      rec.set.add(rec);
      records.set(buffer, rec);
      registry?.register(buffer, rec, rec);
      return buffer;
    };
    const destroy = B?.destroy;
    if (destroy) B.destroy = function () {
      const rec = records.get(this);
      if (rec) { release(rec); registry?.unregister(rec); }
      return destroy.call(this);
    };
    const destroyDevice = D.destroy;
    if (destroyDevice) D.destroy = function () {
      for (const rec of [...(byDevice.get(this) ?? [])]) release(rec);
      return destroyDevice.call(this);
    };
  }

  const memories = [];
  const W = g.WebAssembly;
  if (W?.Memory) {
    const Memory = W.Memory, seen = new WeakSet();
    const track = (m) => { if (!seen.has(m)) { seen.add(m); memories.push(new g.WeakRef(m)); } };
    W.Memory = new Proxy(Memory, { construct(target, args, newTarget) { const m = Reflect.construct(target, args, newTarget); track(m); return m; } });
    for (const name of ['instantiate', 'instantiateStreaming']) {
      const make = W[name];
      if (!make) continue;
      W[name] = async function (...args) {
        const result = await make.apply(this, args);
        for (const value of Object.values((result.instance ?? result).exports ?? {})) if (value instanceof Memory) track(value);
        return result;
      };
    }
  }

  const probe = {
    setOwner(name) { const before = owner; owner = name; return () => { owner = before; }; },
    gpuBytes: () => ({ ...gpu }),
    wasmList: () => memories.map((ref) => ref.deref()?.buffer).filter(Boolean).map((b) => ({ bytes: b.byteLength, shared: b.constructor.name === 'SharedArrayBuffer' })),
    wasmBytes: () => memories.reduce((sum, ref) => sum + (ref.deref()?.buffer.byteLength ?? 0), 0),
    countsGpu: !!D?.createBuffer,
  };
  g.__thymioProbe = probe;
  return probe;
}

export const probe = installProbe();
