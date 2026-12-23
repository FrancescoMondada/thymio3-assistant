import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));

// These two headers make the page "cross-origin isolated" (WebAssembly may use several threads). `credentialless` lets the models still
// load from Hugging Face. Same port as the benchmark (thymio3-voice): the two share the browser's stored models, so nothing is downloaded
// again; run only one of them at a time.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig({
  base: './',
  plugins: [react()],
  // The Thymio 3 API is not copied here: package.json depends on github:Mobsya/thymio3-ts-api#main and its TypeScript entry point is aliased, as in the other apps.
  resolve: { alias: { 'thymio-api': resolve(here, 'node_modules/thymio3-ts-api/src/thymio.ts') } },
  // Piper must share ONE copy of onnxruntime-web with src/tts.js (which filters the ids Piper feeds to the network). Left to the dev pre-bundler,
  // the library gets a private copy and the filter would patch the wrong one.
  optimizeDeps: { include: ['onnxruntime-web/wasm'], exclude: ['@mintplex-labs/piper-tts-web'] },
  server: { host: true, port: 5183, strictPort: true, headers: isolation },
  preview: { headers: isolation },
  worker: { format: 'es' },
  build: { target: 'es2022' },
});
