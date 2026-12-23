// PCM (any sample rate) -> MP3 the Thymio 3 plays: MPEG-2.5, 12 kHz, mono.
// wasm-media-encoders wraps LAME; its README lists 12000 as a valid MPEG-2.5 output rate, and LAME resamples the input
// itself when `outputSampleRate` differs from `sampleRate`, so the text-to-speech output goes in at its own rate.
import { createMp3Encoder } from 'wasm-media-encoders';

let encoderPromise = null;
const getEncoder = () => (encoderPromise ||= createMp3Encoder());

// Valid MPEG-2.5 layer III bitrates: 8, 16, 24, 32, 40, 48, 56, 64 kbit/s. 16 is the default: about 2 KB per second of speech.
export async function encodeForThymio(pcm, sampleRate, { kbps = 16 } = {}) {
  const encoder = await getEncoder();
  encoder.configure({ sampleRate, channels: 1, bitrate: kbps, outputSampleRate: 12000 });
  // The returned arrays belong to the encoder and are reused: copy them.
  const parts = [encoder.encode([pcm]).slice(), encoder.finalize().slice()];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
