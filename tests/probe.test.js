import test from 'node:test';
import assert from 'node:assert/strict';
import { installProbe } from '../src/probe.js';

function fakeGlobal() {
  class GPUBuffer { destroy() {} }
  class GPUDevice { createBuffer() { return new GPUBuffer(); } destroy() {} }
  class GPUAdapter { async requestDevice() { return new GPUDevice(); } }
  return { GPUBuffer, GPUDevice, GPUAdapter, WeakRef, WebAssembly: { Memory: WebAssembly.Memory, instantiate: (...a) => WebAssembly.instantiate(...a) } };
}

test('graphics memory is counted for the module that loads, and given back when a buffer is destroyed', async () => {
  const g = fakeGlobal(), probe = installProbe(g);
  const adapter = new g.GPUAdapter();
  const done = probe.setOwner('llm');
  const device = await adapter.requestDevice();
  const big = device.createBuffer({ size: 1000 });
  device.createBuffer({ size: 24 });
  done();
  device.createBuffer({ size: 6 });                          // later, while working: still the owner of the device
  assert.deepEqual(probe.gpuBytes(), { llm: 1030 });
  big.destroy(); big.destroy();
  assert.equal(probe.gpuBytes().llm, 30);
  device.destroy();
  assert.equal(probe.gpuBytes().llm, 0);
});

test('a module that loads into a device made by another one is counted for itself', async () => {
  const g = fakeGlobal(), probe = installProbe(g);
  let done = probe.setOwner('stt');
  const shared = await new g.GPUAdapter().requestDevice();
  shared.createBuffer({ size: 5 });
  done();
  done = probe.setOwner('llm');
  shared.createBuffer({ size: 7 });
  done();
  assert.deepEqual(probe.gpuBytes(), { stt: 5, llm: 7 });
});

test('WebAssembly memory is added up, whether the page makes it or a program brings its own', async () => {
  const g = fakeGlobal(), probe = installProbe(g);
  const made = new g.WebAssembly.Memory({ initial: 2 });
  assert.ok(made instanceof WebAssembly.Memory);
  assert.equal(probe.wasmBytes(), 2 * 65536);
  made.grow(1);
  assert.equal(probe.wasmBytes(), 3 * 65536);
  // a tiny module that exports one page of memory
  const wasm = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 5, 3, 1, 0, 1, 7, 5, 1, 1, 109, 2, 0]);
  await g.WebAssembly.instantiate(wasm);
  assert.equal(probe.wasmBytes(), 4 * 65536);
});
