// Speech to text: Whisper through transformers.js (multilingual; the question is 16 kHz mono).
import { LANGS } from './models.js';
import { tjsProgress } from './progress.js';

export async function loadStt({ entry, device, onProgress }) {
  const { pipeline } = await import('@huggingface/transformers');
  const t0 = performance.now();
  // On the GPU the encoder stays in full precision and the decoder is 4-bit (what the whisper-web demo does); on the CPU 8-bit.
  const dtype = device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8';
  const asr = await pipeline('automatic-speech-recognition', entry.repo, { device, dtype, progress_callback: tjsProgress(onProgress) });
  return { asr, device, loadMs: performance.now() - t0 };
}

// `audio`: Float32Array, 16 kHz, mono. `hint` is only used by the demo.
export async function runStt(handle, audio, lang) {
  const t0 = performance.now();
  const out = await handle.asr(audio, { language: LANGS[lang].whisper, task: 'transcribe' });
  return { text: String(out?.text || '').trim(), ms: performance.now() - t0 };
}

export async function disposeStt(handle) {
  try { await handle?.asr?.dispose?.(); } catch { /* already gone */ }
}
