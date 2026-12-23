// The MP3 made by the page must be exactly what the robot's firmware accepts (see src/firmware-audio.js),
// whatever the sample rate of the text-to-speech engine that fed it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeForThymio } from '../src/mp3.js';
import { checkFirmwareAudio, estimateUploadSeconds, FIRMWARE_MAX_BYTES } from '../src/firmware-audio.js';

// 2.5 s of a voice-like signal: a 150 Hz tone with a few harmonics, a slow envelope.
function voiceLike(rate, seconds) {
  const n = Math.round(rate * seconds);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const env = 0.5 + 0.5 * Math.sin(2 * Math.PI * 2 * t);
    x[i] = 0.3 * env * (Math.sin(2 * Math.PI * 150 * t) + 0.5 * Math.sin(2 * Math.PI * 450 * t) + 0.25 * Math.sin(2 * Math.PI * 1500 * t));
  }
  return x;
}

for (const rate of [12000, 16000, 22050, 24000, 44100]) {
  test(`MP3 from ${rate} Hz PCM is accepted by the firmware rule`, async () => {
    const mp3 = await encodeForThymio(voiceLike(rate, 2.5), rate, { kbps: 16 });
    const r = checkFirmwareAudio(mp3);
    assert.equal(r.ok, true, r.detail);
    assert.equal(r.kind, 'mp3');
    // 16 kbit/s = 2000 bytes per second: 2.5 s is about 5 KB, whatever the input rate.
    assert.ok(mp3.length > 4000 && mp3.length < 7000, `size ${mp3.length}`);
    assert.ok(estimateUploadSeconds(mp3.length) < 2, 'about 1.2 s to send at the measured Bluetooth speed');
  });
}

test('the firmware rule refuses what the robot refuses', () => {
  const frame = (b1, b2, b3) => new Uint8Array([0xff, b1, b2, b3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(checkFirmwareAudio(frame(0xe2, 0x04, 0xc4)).ok, true);   // MPEG-2.5, 12 kHz, mono
  assert.equal(checkFirmwareAudio(frame(0xf2, 0x04, 0xc4)).ok, false);  // MPEG-2 (version bits 2)
  assert.equal(checkFirmwareAudio(frame(0xe2, 0x08, 0xc4)).ok, false);  // MPEG-2.5 at 8 kHz (index 2)
  assert.equal(checkFirmwareAudio(frame(0xe2, 0x04, 0x04)).ok, false);  // stereo
  assert.equal(checkFirmwareAudio(new Uint8Array(FIRMWARE_MAX_BYTES + 1)).ok, false); // too big
});

test('a WAV is accepted only as 12 kHz, 16-bit, mono', () => {
  const wav = (ch, rate, bits) => {
    const d = new Uint8Array(44);
    d.set([0x52, 0x49, 0x46, 0x46], 0); d.set([0x57, 0x41, 0x56, 0x45], 8);
    d[22] = ch; d[24] = rate & 255; d[25] = (rate >> 8) & 255; d[26] = (rate >> 16) & 255; d[34] = bits;
    return d;
  };
  assert.equal(checkFirmwareAudio(wav(1, 12000, 16)).ok, true);
  assert.equal(checkFirmwareAudio(wav(1, 16000, 16)).ok, false);
  assert.equal(checkFirmwareAudio(wav(2, 12000, 16)).ok, false);
});
