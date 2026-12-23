// How much computing each operation takes. A browser cannot measure the chip, so this is an ESTIMATE, the same formula everywhere:
//     calculations ≈ 2 × (number of weights of the model) × (number of steps the model was run)
// (one multiplication and one addition for each weight at each step). The computing power is that amount divided by the time it took.
import { TTS_ENGINES } from './models.js';

export const VAD = { weights: 582e3, framesPerSecond: 16000 / 512 };              // weights: the size of the file / 4 bytes
export const WHISPER = { 'whisper-tiny': { weights: 39e6, encoder: 8e6 }, 'whisper-base': { weights: 74e6, encoder: 20e6 }, 'whisper-small': { weights: 244e6, encoder: 87e6 } };
export const WHISPER_POSITIONS = 1500;                                           // the encoder always reads 30 s of sound, whatever the sentence
export const TTS_STEPS_PER_SECOND = 22050 / 256;                                  // one step for each slice of 256 samples of the voice
// Without a neural network: signal processing. Orders of magnitude, in operations for each sample of sound.
export const CAPTURE_OPS_PER_SAMPLE = 1000;                                      // by the browser: resampling, echo and noise removal (16 000/s)
export const MP3_OPS_PER_SAMPLE = 500;                                           // the MP3 encoder (12 000 samples per second)
const LLM_WEIGHTS = {
  'Qwen2.5-0.5B-Instruct': 494e6, 'Qwen2.5-Coder-0.5B-Instruct': 494e6, 'Qwen2.5-1.5B-Instruct': 1.54e9, 'Qwen2.5-Coder-1.5B-Instruct': 1.54e9,
  'Qwen2.5-Coder-3B-Instruct': 3.09e9, 'Qwen3-0.6B': 752e6, 'Llama-3.2-1B-Instruct': 1.24e9, 'SmolLM2-360M-Instruct': 362e6, 'gemma-3-270m-it': 268e6,
};

export const keyOf = (span) => `${span.station}/${span.name}`;
export const textTokens = (text) => Math.ceil(String(text ?? '').length / 3.5) + 4;     // Whisper does not say how many it wrote
export const calculations = (weights, steps) => 2 * weights * steps;

// the number of weights of the model that did a span (from the name the span carries), or null when it is not known or there is no model
export function weightsOf(span) {
  const model = String(span.model ?? '');
  switch (keyOf(span)) {
    case 'ears/cut': return VAD.weights;
    case 'reader/read': return WHISPER[model]?.weights ?? null;
    case 'brain/write': case 'brain/answer': return Object.entries(LLM_WEIGHTS).find(([name]) => model.includes(name))?.[1] ?? null;
    case 'mouth/voice': {
      const voice = model.slice(model.indexOf(':') + 1);
      const mb = TTS_ENGINES.flatMap((e) => Object.values(e.voices).flat()).find(([v]) => v === voice)?.[1];
      return mb ? (mb * 1e6) / 4 : null;
    }
    default: return null;
  }
}

// The parts of a span that work differently. -> [{ from, to, calc, what }]
//   calc: a number; null = not counted (next to nothing, or the robot's own computer); undefined = not known (still running, or no figures).
export function partsOf(span, now = span.end) {
  const from = span.start, to = span.end ?? now;
  const o = span.outputs;
  const whole = (calc) => [{ from, to, calc }];
  const key = keyOf(span);
  if (key === 'ears/capture') return whole(o ? CAPTURE_OPS_PER_SAMPLE * (o.seconds ?? 0) * 16000 : undefined);
  if (key === 'mouth/mp3') return whole(span.status === 'done' && o ? MP3_OPS_PER_SAMPLE * (o.seconds ?? 0) * 12000 : undefined);
  if (!['ears/cut', 'reader/read', 'brain/write', 'brain/answer', 'mouth/voice'].includes(key)) return whole(null);
  const weights = weightsOf(span);
  if (span.status !== 'done' || !o || !weights) return whole(undefined);
  if (key === 'ears/cut') return whole(calculations(weights, (o.seconds ?? 0) * VAD.framesPerSecond));
  if (key === 'reader/read') {
    const { encoder } = WHISPER[span.model];
    return whole(calculations(encoder, WHISPER_POSITIONS) + calculations(weights - encoder, textTokens(o.text)));
  }
  if (key === 'mouth/voice') return whole(calculations(weights, (o.seconds ?? 0) * TTS_STEPS_PER_SECOND));
  if (!Number.isFinite(o.promptTokens)) return whole(undefined);
  // the language model first reads the whole prompt at once, then writes one token after the other
  // (no first token = nothing was written: the whole time went into reading)
  const mid = Number.isFinite(o.ttftMs) ? Math.min(to, from + o.ttftMs) : to;
  return [{ from, to: mid, calc: calculations(weights, o.promptTokens), what: 'lecture' }, { from: mid, to, calc: calculations(weights, o.tokens ?? 0), what: 'écriture' }]
    .filter((p) => p.to > p.from || p.calc > 0);
}

export const totalOf = (parts) => parts.reduce((n, p) => n + (p.calc || 0), 0);
export const powerOf = (part) => (part.calc > 0 && part.to > part.from ? part.calc / ((part.to - part.from) / 1000) : null);

const giga = (n) => (n / 1e9).toLocaleString('fr-CH', { maximumFractionDigits: n >= 1e11 ? 0 : n >= 1e9 ? 1 : 3 }).replace('.', ',');
export const gflop = (n) => (n == null ? '—' : `${giga(n)} GFLOP`);
export const gflops = (n) => (n == null ? '—' : `${giga(n)} GFLOP/s`);
