// What the machine is: the numbers that explain the timings (GPU, memory, threads), not a fingerprint of the person.

export async function getEnvironment() {
  const env = {
    userAgent: navigator.userAgent,
    cores: navigator.hardwareConcurrency || null,
    memoryGB: navigator.deviceMemory || null, // capped at 8 by the browser
    crossOriginIsolated: !!self.crossOriginIsolated, // false: WebAssembly runs on ONE thread, CPU numbers are pessimistic
    webBluetooth: 'bluetooth' in navigator,
    gpu: null,
  };
  try {
    if (navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        const info = adapter.info || (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : {});
        env.gpu = {
          vendor: info.vendor || '', architecture: info.architecture || '', description: info.description || info.device || '',
          shaderF16: adapter.features.has('shader-f16'),
          maxBufferMB: Math.round(adapter.limits.maxBufferSize / 1048576),
          maxStorageBindingMB: Math.round(adapter.limits.maxStorageBufferBindingSize / 1048576),
          fallback: !!adapter.isFallbackAdapter,
          storageBuffers: adapter.limits.maxStorageBuffersPerShaderStage,   // WebLLM needs 10 (models.js)
        };
      }
    }
  } catch (e) {
    env.gpuError = String(e?.message || e);
  }
  try {
    const est = await navigator.storage?.estimate?.();
    if (est) env.storageFreeGB = +(((est.quota || 0) - (est.usage || 0)) / 1e9).toFixed(1);
  } catch { /* not available */ }
  return env;
}

// Which device transformers.js should use when the person leaves it on "auto".
export const autoDevice = (env) => (env.gpu && !env.gpu.fallback ? 'webgpu' : 'wasm');
