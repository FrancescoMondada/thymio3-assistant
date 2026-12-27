// The general counter of calculations, since the page was opened (or put back to zero). Three kinds:
//   listening: the browser's sound processing and the voice detector, for every piece of sound they look at, whatever it is;
//   wrong detections: reading sounds that turned out not to be for Thymio (or that could not be handled);
//   useful: what was done for the sentences said to Thymio, and the fixed sentences prepared for the robot.
// Same estimates as everywhere (work.js). The listening part of a sentence is inside "listening", so it is never counted twice.
import { VAD, CAPTURE_OPS_PER_SAMPLE, partsOf, totalOf } from './work.js';

export const FRAME_SAMPLES = 512;                                                  // 32 ms at 16 kHz: the detector's piece of sound
export const CALCULATIONS_PER_FRAME = VAD.calculationsPerFrame + CAPTURE_OPS_PER_SAMPLE * FRAME_SAMPLES;
const USEFUL = new Set(['command', 'name-only']);

export const emptyCount = () => ({ frames: 0, wrong: 0, wrongs: 0, useful: 0 });

// a sentence's calculations, the listening apart
const workOf = (spans) => spans.reduce((n, span) => (span.status === 'done' && span.station !== 'ears' ? n + totalOf(partsOf(span)) : n), 0);

export function addSentence(count, sentence) {
  const work = workOf(sentence.spans);
  if (USEFUL.has(sentence.decision?.type)) return { ...count, useful: count.useful + work };
  return work > 0 ? { ...count, wrong: count.wrong + work, wrongs: count.wrongs + 1 } : count;
}

// a fixed sentence made in advance for the robot (voice and MP3): useful, and not part of any sentence heard
export function addPrepared(count, model, { seconds, rate }) {
  const made = (name, extra) => ({ station: 'mouth', name, status: 'done', start: 0, end: 1, outputs: { seconds, rate }, ...extra });
  return { ...count, useful: count.useful + workOf([made('voice', { model }), made('mp3')]) };
}

export function totals(count) {
  const listening = count.frames * CALCULATIONS_PER_FRAME;
  return { total: listening + count.wrong + count.useful, listening, wrong: count.wrong, wrongs: count.wrongs, useful: count.useful, seconds: (count.frames * FRAME_SAMPLES) / 16000 };
}

// how long one would have to listen in silence to spend as much
export const silenceSeconds = (calculations) => (calculations / CALCULATIONS_PER_FRAME) * (FRAME_SAMPLES / 16000);

// A counter must be seen to run. Elsewhere two figures are enough; here they would freeze the display for minutes after the first detection.
const exact = (n, digits) => n.toLocaleString('fr-CH', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('.', ',');
export function ticking(n) {
  if (n < 1e6) return exact(n, 0);
  if (n < 1e9) return `${exact(Math.floor(n / 1e6), 0)} millions`;
  return `${exact(n / 1e9, 2)} milliards`;
}
