// What the Thymio 3 firmware accepts as an audio file, and how long sending it takes.
//
// This is the decision of ref/fw/main/ble_spp.c (AUDIO_WRITE_EXEC, "Play from RAM"), written again here
// so the page can say "the robot will refuse this" before sending anything:
//   - WAV  : RIFF/WAVE, 1 channel, 12000 Hz, 16 bits
//   - MP3  : MPEG-2.5 (version bits 0), mono (channel bits 3), 12 kHz (rate index 1), with or without an ID3 tag
//   - size : at most MAX_RECORD_SIZE = 240000 bytes (one RAM buffer, shared by record, load and play)
// It is a copy of the rule read in the source, not something tried on a robot.

export const FIRMWARE_MAX_BYTES = 240000;
export const FIRMWARE_RATE = 12000;

export function checkFirmwareAudio(d) {
  if (!d || d.length < 14) return { ok: false, kind: 'unknown', detail: 'file too short' };
  if (d.length > FIRMWARE_MAX_BYTES) return { ok: false, kind: 'unknown', detail: `too big: ${d.length} > ${FIRMWARE_MAX_BYTES} bytes` };

  const tag = (a, b) => String.fromCharCode(...d.slice(a, b));
  if (tag(0, 4) === 'RIFF' && tag(8, 12) === 'WAVE') {
    const ch = d[22] | (d[23] << 8);
    const rate = (d[24] | (d[25] << 8) | (d[26] << 16) | (d[27] << 24)) >>> 0;
    const bits = d[34] | (d[35] << 8);
    return { ok: ch === 1 && rate === FIRMWARE_RATE && bits === 16, kind: 'wav', detail: `WAV ${ch} ch, ${rate} Hz, ${bits} bits` };
  }

  const isId3 = tag(0, 3) === 'ID3';
  const isFrame = d[0] === 0xff && (d[1] & 0xe0) === 0xe0;
  if (!isId3 && !isFrame) return { ok: false, kind: 'unknown', detail: 'neither WAV nor MP3' };

  let ver, ch, rate;
  if (isId3) {
    // The firmware reads the tag size (7 bits per byte), then the first frame header right after the 10-byte tag header.
    const id3 = d[9] + (d[8] << 7) + (d[7] << 14) + (d[6] << 21);
    if (d.length < 14 + id3) return { ok: false, kind: 'mp3', detail: 'ID3 tag longer than the file' };
    ver = (d[11 + id3] & 0x18) >> 3;
    ch = (d[13 + id3] & 0xc0) >> 6;
    rate = (d[12 + id3] & 0x0c) >> 2;
  } else {
    ver = (d[1] & 0x18) >> 3;
    ch = (d[3] & 0xc0) >> 6;
    rate = (d[2] & 0x0c) >> 2;
  }
  const names = { ver: ['MPEG-2.5', 'reserved', 'MPEG-2', 'MPEG-1'][ver], ch: ch === 3 ? 'mono' : 'not mono', rate };
  return {
    ok: ver === 0 && ch === 3 && rate === 1,
    kind: 'mp3',
    detail: `MP3 ${names.ver}, ${names.ch}, rate index ${rate} (1 = 12 kHz)`,
  };
}

// Measured on the lab robot: 43 KB uploads, Chrome 156 on macOS, sensor streaming off, median of 10 (3.8 to 4.6 KB/s).
// Used only for the estimate; with a real robot the page measures its own upload.
export const MEASURED_BLE_BYTES_PER_SECOND = 4219;

export function estimateUploadSeconds(bytes, bytesPerSecond = MEASURED_BLE_BYTES_PER_SECOND) {
  return bytes / bytesPerSecond;
}
