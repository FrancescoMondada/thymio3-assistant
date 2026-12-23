import test from 'node:test';
import assert from 'node:assert/strict';
import { describeFile, takeInventory, forgetFiles, countWebllmWeights } from '../src/inventory.js';

const HF = 'https://huggingface.co';
const coder = `${HF}/mlc-ai/Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC/resolve/main`;

test('each stored file belongs to a module and a model', () => {
  assert.deepEqual(describeFile(`${HF}/Xenova/whisper-base/resolve/main/onnx/encoder_model.onnx`), { module: 'stt', model: 'whisper-base' });
  assert.deepEqual(describeFile(`${coder}/params_shard_0.bin`), { module: 'llm', model: 'Qwen2.5-Coder-1.5B-Instruct' });
  assert.deepEqual(describeFile('piper/fr_FR-siwis-low.onnx.json'), { module: 'tts', model: 'fr_FR-siwis-low' });
  assert.equal(describeFile('https://raw.githubusercontent.com/mlc-ai/web-llm-libs/main/x-webgpu.wasm').module, 'tools');
});

// caches and the voices folder, as the browser offers them, with sizes from the header or from the body
function fakeStorage() {
  const caches = new Map([['webllm/model', new Map([[`${coder}/params_shard_0.bin`, { length: '1000' }], [`${coder}/tensor-cache.json`, { body: JSON.stringify({ metadata: { ParamBytes: 900, BitsPerParam: 4.5 } }) }]])],
    ['transformers-cache', new Map([[`${HF}/Xenova/whisper-base/resolve/main/config.json`, { length: '10' }]])]]);
  const voices = new Map([['fr_FR-siwis-low.onnx', 300], ['fr_FR-siwis-low.onnx.json', 4]]);
  const response = ({ length, body = '' }) => ({ headers: { get: () => length ?? null }, blob: async () => ({ size: body.length }), json: async () => JSON.parse(body) });
  const dir = {
    async *entries() { for (const [name, size] of voices) yield [name, { kind: 'file', getFile: async () => ({ size }) }]; },
    async removeEntry(name) { voices.delete(name); },
  };
  return {
    env: {
      caches: {
        keys: async () => [...caches.keys()],
        open: async (name) => ({ keys: async () => [...caches.get(name).keys()].map((url) => ({ url })), match: async (r) => { const e = caches.get(name).get(r.url ?? r); return e && response(e); }, delete: async (url) => caches.get(name).delete(url) }),
      },
      storage: { getDirectory: async () => ({ getDirectoryHandle: async () => dir }) },
    },
  };
}

test('the inventory groups the files by model, the biggest first, and forgetting removes exactly them', async () => {
  const { env } = fakeStorage();
  const items = await takeInventory(env);
  assert.deepEqual(items.map((i) => i.module), ['llm', 'tts', 'stt']);
  assert.equal(items[1].bytes, 304);
  assert.equal(await countWebllmWeights(items[0], env), 1600);
  await forgetFiles(items[0], env);
  await forgetFiles(items[1], env);
  assert.deepEqual((await takeInventory(env)).map((i) => i.module), ['stt']);
});
