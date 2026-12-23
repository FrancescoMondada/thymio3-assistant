// The voice-activity detector (Silero, 2 MB) and its WebAssembly runtime are served by the page itself: copied from node_modules to public/vad.
import { mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'vad');
mkdirSync(out, { recursive: true });
const vad = join(root, 'node_modules', '@ricky0123', 'vad-web', 'dist');
const ort = join(root, 'node_modules', 'onnxruntime-web', 'dist');
for (const [dir, name] of [[vad, 'silero_vad_v5.onnx'], [vad, 'vad.worklet.bundle.min.js'], [ort, 'ort-wasm-simd-threaded.mjs'], [ort, 'ort-wasm-simd-threaded.wasm']]) {
  if (!existsSync(join(dir, name))) throw new Error(`missing ${join(dir, name)}: run npm install`);
  copyFileSync(join(dir, name), join(out, name));
}
console.log('copied the voice-activity files to public/vad');
