// Text to speech: Piper (its own WebAssembly runtime and the voices of its mirror) or MMS-TTS through transformers.js.
// Both are VITS-type networks, so their speed is comparable; Piper has the nicer voices, MMS needs no extra libraries.
import { tjsProgress } from './progress.js';
import { parseWav } from './wav.js';
import { knownIds, keepKnown } from './piper-ids.js';

// Piper's default points its ONNX runtime at a 1.18 build on cdnjs, but the runtime actually imported here is the one in
// node_modules (the file names changed after 1.18), so the page would stop with "no available backend found" (seen
// 2026-12-21). The JS and the .wasm must be of the SAME version: keep this number equal to onnxruntime-web in node_modules.
const ORT_VERSION = '1.31.1';
const PIPER_WASM = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const PIPER_WASM_PATHS = {
  onnxWasm: `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`,
  piperData: `${PIPER_WASM}.data`,
  piperWasm: `${PIPER_WASM}.wasm`,
};

// The library hands every phoneme id to the network: remove the ones the current voice does not know (see piper-ids.js).
// The library keeps its session private, so the filter sits on onnxruntime's run(); it only touches Piper's own inputs.
let piperKnown = null;
let piperNet = null;                 // the network that has just run, to free it when the voice changes
async function patchPiperRun() {
  const ort = await import('onnxruntime-web/wasm');
  const proto = ort.InferenceSession.prototype;
  if (proto.__thymioPiper) return;
  const run = proto.run;
  proto.run = function (feeds, ...rest) {
    if (piperKnown && feeds?.input && feeds.input_lengths && feeds.scales) {
      piperNet = this;
      const kept = keepKnown(feeds.input.data, piperKnown);
      feeds = {
        ...feeds,
        input: new ort.Tensor('int64', BigInt64Array.from(kept.map(BigInt)), [1, kept.length]),
        input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(kept.length)]), [1]),
      };
    }
    return run.call(this, feeds, ...rest);
  };
  proto.__thymioPiper = true;
}

export async function loadTts({ engine, voice, device, onProgress }) {
  const t0 = performance.now();
  if (engine === 'piper') {
    const piper = await import('@mintplex-labs/piper-tts-web');
    const config = await (await fetch(`${piper.HF_BASE}/${piper.PATH_MAP[voice]}.json`)).json();
    await patchPiperRun();
    // The library keeps ONE session for the whole page and gives it back, with the first voice's network and reading rules, whatever voice
    // is asked next (German was then read by the French voice). Forget it, so that this voice is really loaded.
    piper.TtsSession._instance = null;
    const session = await piper.TtsSession.create({
      voiceId: voice,
      wasmPaths: PIPER_WASM_PATHS,
      progress: (p) => p?.total && onProgress?.(p.loaded / p.total, `${Math.round(p.loaded / 1e6)} / ${Math.round(p.total / 1e6)} MB`),
    });
    return { kind: 'piper', session, voice, known: knownIds(config), device: 'wasm', loadMs: performance.now() - t0 };
  }
  const { pipeline } = await import('@huggingface/transformers');
  const tts = await pipeline('text-to-speech', voice, {
    device, dtype: device === 'webgpu' ? 'fp32' : 'q8', progress_callback: tjsProgress(onProgress),
  });
  return { kind: 'mms', tts, voice, device, loadMs: performance.now() - t0 };
}

// -> { pcm: Float32Array, rate, ms, seconds }
export async function runTts(handle, text) {
  const t0 = performance.now();
  let pcm, rate;
  if (handle.kind === 'piper') {
    piperKnown = handle.known;
    handle.busy = handle.session.predict(text);
    const wav = await handle.busy;
    handle.net = piperNet;
    ({ pcm, rate } = parseWav(await wav.arrayBuffer()));
  } else {
    const out = await handle.tts(text);
    pcm = out.audio;
    rate = out.sampling_rate;
  }
  return { pcm, rate, ms: performance.now() - t0, seconds: pcm.length / rate };
}

export async function disposeTts(handle) {
  try { await handle?.busy; } catch { /* its own caller was told */ }
  try { await handle?.tts?.dispose?.(); await handle?.net?.release?.(); } catch { /* already gone */ }
}
