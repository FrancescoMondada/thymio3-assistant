// The Ears: the microphone (or a file played as one) cut into sentences by the Silero voice detector.
//
// Every frame (32 ms) gets a probability of speech. A sentence starts when it goes over `positiveSpeechThreshold` (the last `preSpeechPadMs`
// are kept, so the first syllable of "Thymio" is not lost) and ends after `redemptionMs` of silence. A sound shorter than `minSpeechMs` is a
// misfire (a click, a cough) and is dropped. All times below are in the page's clock (performance.now()).
import { MicVAD } from '@ricky0123/vad-web';

export const DEFAULT_EARS = {
  positiveSpeechThreshold: 0.5,
  negativeSpeechThreshold: 0.35,
  redemptionMs: 900,        // the silence that ends a sentence
  preSpeechPadMs: 400,      // sound kept before the voice
  minSpeechMs: 400,         // the shortest sentence
};

export const SAMPLE_RATE = 16000;
const assets = () => new URL('./vad/', document.baseURI).href;
const rmsOf = (f) => { let s = 0; for (let i = 0; i < f.length; i++) s += f[i] * f[i]; return Math.sqrt(s / f.length); };

// callbacks: onFrame({ speech, rms }), onSpeechStart({ at }), onSentence({ audio, seconds, startedAt, endedAt, voiceStartedAt, voiceEndedAt, source }), onMisfire()
export async function createEars({ settings = {}, stream = null, onFrame, onSpeechStart, onSentence, onMisfire } = {}) {
  const options = { ...DEFAULT_EARS, ...settings };
  let muted = false;
  let virtual = null;                      // while a file is fed faster than real time: { t0, samples }
  const clock = () => (virtual ? virtual.t0 + virtual.samples / (SAMPLE_RATE / 1000) : performance.now());
  let speechAt = null;
  let opened = null;                       // the stream we hold: it is released by destroy(), the library's own pause would only keep it
  let frames = 0;                          // pieces of sound received from the microphone: none = it is not reaching the page
  // Its own audio context at 16 kHz, the rate the detector wants. The default one runs at the rate of the computer's OUTPUT device: with a
  // telephone headset as output (8000 Hz) the detector refused it and heard nothing, without an error. The browser resamples the microphone.
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });

  const vad = await MicVAD.new({
    model: 'v5',
    baseAssetPath: assets(),
    onnxWASMBasePath: assets(),
    startOnLoad: false,
    ...options,
    audioContext: context,
    // The microphone stays open while paused (no new permission, no flicker of the browser's indicator): paused frames are just not looked at.
    getStream: async () => (opened = stream ?? await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })),
    pauseStream: async () => {},
    resumeStream: async (s) => s ?? stream,
    onFrameProcessed: (probs, frame) => { frames++; onFrame?.({ speech: probs.isSpeech, rms: rmsOf(frame) }); },
    onSpeechStart: () => { speechAt = clock(); onSpeechStart?.({ at: speechAt }); },
    onSpeechEnd: (audio) => {
      const endedAt = clock();
      const seconds = audio.length / SAMPLE_RATE;
      const startedAt = endedAt - seconds * 1000;
      // the sound includes the silence kept before the voice and the silence that ended the sentence: the voice itself is between the two
      const voiceEndedAt = Math.max(startedAt, endedAt - options.redemptionMs);
      const voiceStartedAt = Math.min(voiceEndedAt, startedAt + options.preSpeechPadMs);
      onSentence?.({ audio, seconds, startedAt, endedAt, voiceStartedAt, voiceEndedAt, source: virtual ? 'file' : 'microphone' });
    },
    onVADMisfire: () => onMisfire?.(),
  });

  // Frames that arrive while the robot is making a sound are not looked at, and a sentence that was beginning is dropped.
  const process = vad.processFrame;
  vad.processFrame = async (frame) => { if (!muted) await process(frame); };
  const reset = () => { try { vad.frameProcessor.reset(); } catch { /* nothing to reset */ } };

  return {
    options,
    async start() { context.resume().catch(() => {}); await vad.start(); },
    get frames() { return frames; },
    mute() { muted = true; reset(); },
    unmute() { muted = false; },
    get muted() { return muted; },
    // closes the detector AND turns the microphone off (the browser's recording light goes out)
    async destroy() {
      try { await vad.destroy(); } finally {
        opened?.getTracks().forEach((t) => t.stop()); opened = null;
        if (context.state !== 'closed') await context.close();             // (the library only closes a context it made itself)
      }
    },
    // Test and demonstration: a recorded sentence (Float32Array, 16 kHz, mono) is given to the detector faster than real time, followed by
    // enough silence for the last sentence to end. The times are those of the recording (a virtual clock), not of the computer.
    async feed(audio, { tailMs = options.redemptionMs + 300 } = {}) {
      vad.frameProcessor.resume();
      const n = vad.frameSamples;
      virtual = { t0: performance.now(), samples: 0 };
      const total = audio.length + Math.round(tailMs * SAMPLE_RATE / 1000);
      for (let i = 0; i < total; i += n) {
        const frame = new Float32Array(n);
        if (i < audio.length) frame.set(audio.subarray(i, Math.min(audio.length, i + n)));
        virtual.samples += n;
        await vad.processFrame(frame);
      }
      virtual = null;
    },
  };
}

// A recorded sentence played as if it came from the microphone, in real time (to try the whole live path, worklet included).
export async function streamFromAudio(audio, sampleRate = SAMPLE_RATE, { lead = 0.5, tail = 1.5 } = {}) {
  const ctx = new AudioContext({ sampleRate });
  const dest = ctx.createMediaStreamDestination();
  const buffer = ctx.createBuffer(1, audio.length, sampleRate);
  buffer.copyToChannel(audio, 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(dest);
  src.start(ctx.currentTime + lead);
  return { stream: dest.stream, seconds: lead + audio.length / sampleRate + tail, close: () => ctx.close() };
}
