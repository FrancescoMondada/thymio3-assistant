// How much computing each operation takes. A browser cannot count what the chip does, so this is an ESTIMATE, worked out from the published
// layout of each network. One "calculation" = one multiplication or one addition.
//   - each time a number (weight) of a network is used: one multiplication and one addition, so 2 calculations;
//   - "attention" (language model, Whisper) also compares every position with the others: 2 calculations x 2 x width x positions, per layer.
// The computing per second is that amount divided by the time the operation took.
import { TTS_ENGINES } from './models.js';
import { t, m, num, several } from './i18n.js';

// Silero v5 at 16 kHz, counted layer by layer in its file: about 680 000 multiply-adds for each window of 32 ms.
export const VAD = { weights: 310e3, calculationsPerFrame: 1.36e6, framesPerSecond: 16000 / 512 };

// Whisper. `width` and `layers` of the encoder and of the decoder (the same); the token table is used to write each token.
export const WHISPER = { 'whisper-tiny': { weights: 37.8e6, width: 384, layers: 4 }, 'whisper-base': { weights: 72.6e6, width: 512, layers: 6 }, 'whisper-small': { weights: 242e6, width: 768, layers: 12 } };
export const WHISPER_POSITIONS = 1500;                                           // the encoder always reads 30 s of sound, whatever the sentence
const WHISPER_VOCABULARY = 51865;

// multiply-adds to listen to the 30 s: two convolutions, the layers at each position, the attention between all positions, and what the
// decoder will look at (prepared once)
function whisperListens({ width: d, layers: L }) {
  const n = WHISPER_POSITIONS;
  const convolutions = 80 * d * 3 * (2 * n) + d * d * 3 * n;
  return convolutions + L * 12 * d * d * n + L * 2 * d * n * n + L * 2 * d * d * n;
}
// multiply-adds to write one token: the decoder's layers, its token table, its look at the sound
const whisperWrites = ({ width: d, layers: L }) => L * 14 * d * d + WHISPER_VOCABULARY * d + L * 2 * d * WHISPER_POSITIONS;

// Whisper's two parts, in calculations. Listening is the same whatever was said (the sound is completed with silence up to 30 s, see the
// library's feature extractor); only the writing grows with the text.
export function whisperCalculations(model, tokens) {
  const whisper = WHISPER[model];
  return whisper ? { listening: 2 * whisperListens(whisper), writing: 2 * whisperWrites(whisper) * tokens } : null;
}

// Language models: all the weights; those of the token table (not multiplied while reading, only to write a token); the width of the
// attention (heads x their size); the layers. Published figures (Hugging Face, checked 2026-12-27).
export const LLM = {
  'Qwen2.5-0.5B-Instruct': { weights: 494e6, table: 136e6, width: 896, layers: 24 },
  'Qwen2.5-Coder-0.5B-Instruct': { weights: 494e6, table: 136e6, width: 896, layers: 24 },
  'Qwen2.5-1.5B-Instruct': { weights: 1544e6, table: 233e6, width: 1536, layers: 28 },
  'Qwen2.5-Coder-1.5B-Instruct': { weights: 1544e6, table: 233e6, width: 1536, layers: 28 },
  'Qwen2.5-Coder-3B-Instruct': { weights: 3086e6, table: 311e6, width: 2048, layers: 36 },
  'Qwen3-0.6B': { weights: 752e6, table: 156e6, width: 2048, layers: 28 },
  'Qwen3-1.7B': { weights: 2032e6, table: 311e6, width: 2048, layers: 28 },
  'Llama-3.2-1B-Instruct': { weights: 1236e6, table: 263e6, width: 2048, layers: 16 },
  'SmolLM2-360M-Instruct': { weights: 362e6, table: 47e6, width: 960, layers: 32 },
  'gemma-3-270m-it': { weights: 268e6, table: 168e6, width: 1024, layers: 18 },
};
const llmOf = (model) => Object.entries(LLM).find(([name]) => model.includes(name))?.[1] ?? null;

// The voices are VITS networks. Their last part makes the sound itself at finer and finer steps, so "weights x steps" does not work: it is
// counted layer by layer. `slice`: multiply-adds for each 256 samples of voice; `text`: those for reading the sentence, per second of voice.
// Piper's files of about 28 MB are the narrow network, those of about 63 MB the wide one; MMS has a much heavier sound part.
const VOICES = {
  narrow: { slice: 24.2e6, text: 0.05e9 },
  wide: { slice: 29.3e6, text: 0.2e9 },
  mms: { slice: 314e6, text: 0.2e9, weights: 36e6 },
};
function voiceOf(name) {
  const mb = TTS_ENGINES.flatMap((e) => Object.values(e.voices).flat()).find(([v]) => v === name)?.[1];
  if (!mb) return null;
  if (name.startsWith('Xenova/')) return VOICES.mms;
  return { ...(mb < 40 ? VOICES.narrow : VOICES.wide), weights: (mb * 1e6) / 4 };          // (Piper keeps 4 bytes per number)
}
export const voiceWeights = (name) => voiceOf(name)?.weights ?? null;

// Without a neural network: signal processing. Orders of magnitude, in calculations for each sample of sound.
export const CAPTURE_OPS_PER_SAMPLE = 1000;                                      // by the browser: resampling, echo and noise removal (16 000/s)
export const MP3_OPS_PER_SAMPLE = 500;                                           // the MP3 encoder (12 000 samples per second)

export const keyOf = (span) => `${span.station}/${span.name}`;
export const textTokens = (text) => Math.ceil(String(text ?? '').length / 3.5) + 4;     // Whisper does not say how many it wrote

const voiceName = (model) => model.slice(model.indexOf(':') + 1);

// the number of weights of the model that did a span (from the name the span carries), or null when it is not known or there is no model
export function weightsOf(span) {
  const model = String(span.model ?? '');
  switch (keyOf(span)) {
    case 'ears/cut': return VAD.weights;
    case 'reader/read': return WHISPER[model]?.weights ?? null;
    case 'brain/write': case 'brain/answer': return llmOf(model)?.weights ?? null;
    case 'mouth/voice': return voiceWeights(voiceName(model));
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
  const model = String(span.model ?? '');
  if (key === 'ears/capture') return whole(o ? CAPTURE_OPS_PER_SAMPLE * (o.seconds ?? 0) * 16000 : undefined);
  if (key === 'mouth/mp3') return whole(span.status === 'done' && o ? MP3_OPS_PER_SAMPLE * (o.seconds ?? 0) * 12000 : undefined);
  if (!['ears/cut', 'reader/read', 'brain/write', 'brain/answer', 'mouth/voice'].includes(key)) return whole(null);
  if (span.status !== 'done' || !o || !weightsOf(span)) return whole(undefined);
  if (key === 'ears/cut') return whole(VAD.calculationsPerFrame * (o.seconds ?? 0) * VAD.framesPerSecond);
  if (key === 'reader/read') { const c = whisperCalculations(model, textTokens(o.text)); return whole(c.listening + c.writing); }
  if (key === 'mouth/voice') {
    const voice = voiceOf(voiceName(model)), seconds = o.seconds ?? 0;
    return whole(2 * (voice.slice * seconds * ((o.rate ?? 22050) / 256) + voice.text * seconds));
  }
  if (!Number.isFinite(o.promptTokens)) return whole(undefined);
  // the language model first reads the whole prompt at once, then writes one token after the other. Each token is also compared with all
  // those before it (attention). (no first token = nothing was written: the whole time went into reading)
  const { weights, table, width, layers } = llmOf(model);
  const n = o.promptTokens, t = o.tokens ?? 0;
  const reading = 2 * ((weights - table) * n + width * layers * n * n);
  const writing = 2 * (weights * t + 2 * width * layers * (n * t + (t * t) / 2));
  const mid = Number.isFinite(o.ttftMs) ? Math.min(to, from + o.ttftMs) : to;
  return [{ from, to: mid, calc: reading, what: m('lecture') }, { from: mid, to, calc: writing, what: m('écriture') }]
    .filter((p) => p.to > p.from || p.calc > 0);
}

export const totalOf = (parts) => parts.reduce((n, p) => n + (p.calc || 0), 0);
export const powerOf = (part) => (part.calc > 0 && part.to > part.from ? part.calc / ((part.to - part.from) / 1000) : null);

// ---- how the amounts are said, for a child ------------------------------------------------------------------------------
const one = (n) => num(n, { digits: 1 });
const two = (n) => Number(n.toPrecision(2));                                     // it is an estimate: two figures say enough
export function rounded(n) {                                                     // "390 milliards", "45 millions", "800 000"
  if (n == null) return '—';
  const v = two(n);
  if (v >= 1e9) return t(several(v / 1e9) ? m('{n} milliards') : m('{n} milliard'), { n: one(v / 1e9) });
  if (v >= 1e6) return t(several(v / 1e6) ? m('{n} millions') : m('{n} million'), { n: one(v / 1e6) });
  return one(v);
}
export const amount = (n) => (n == null ? '—' : t(two(n) >= 1e6 ? m('{n} de calculs') : m('{n} calculs'), { n: rounded(n) }));
export const perSecond = (n) => (n == null ? '—' : t('{x} par seconde', { x: amount(n) }));

// The comparison is a simple thing that a machine does, on the same robot: avoiding obstacles. The firmware's own behaviour is a very small
// network (7 sensors, 2 motors, main/ann.c): about 40 calculations, 10 times a second.
export const AVOIDING_PER_SECOND = 400;
// how long Thymio would have to avoid obstacles to make as many calculations
export function avoidingTime(calculations) {
  if (calculations == null) return '—';
  const YEAR = 365.25 * 86400, s = calculations / AVOIDING_PER_SECOND;
  const say = (v, single, plural) => t(several(two(v)) ? plural : single, { n: one(two(v)) });
  if (s < 90) return say(Math.max(1, Math.round(s)), m('{n} seconde'), m('{n} secondes'));
  if (s < 5400) return say(s / 60, m('{n} minute'), m('{n} minutes'));
  if (s < 48 * 3600) return say(s / 3600, m('{n} heure'), m('{n} heures'));
  if (s < 60 * 86400) return say(s / 86400, m('{n} jour'), m('{n} jours'));
  if (s < 2 * YEAR) return say(s / (YEAR / 12), m('{n} mois'), m('{n} mois'));
  if (s < 1e6 * YEAR) return say(s / YEAR, m('{n} an'), m('{n} ans'));
  return t('{x} d’années', { x: say(s / YEAR / 1e6, m('{n} million'), m('{n} millions')) });
}
