// The Body: the link to the robot, its stored sounds, the answer sound, the program. Sensor streaming is never started here (the API stops it at
// connection), so the uploads run on a quiet link. Written for the benchmark thymio3-voice (every call below was tried on a real robot there),
// without its "voice mode" that stays running on the robot: here every action is one script.
import * as thymio from 'thymio-api';
import { playScript, isMine } from './stored.js';
import scriptModeSource from './py/script_mode.py?raw';
import { buildScript } from './pyscript.js';
import { watchOutput } from './run-output.js';
import { volts } from './battery.js';

// Every script the robot loads is announced by a 0.23 s chime (firmware: Codec_PlayOnboardSound(TONE_TYPE_CODEEXECSUCESS), only when no other
// sound plays); the command that starts the script calls Codec_Stop(), which cuts the chime AND any other sound. So a script must never be started
// while the answer plays. The time of the last load is kept as a safety margin.
const CHIME_MS = 350;
let lastScriptAt = 0;

// sendPythonScript only LOADS the script into the robot's RAM (the chime means "loaded"); a second command starts it.
async function loadScript(script) {
  await thymio.sendPythonScript(script);
  lastScriptAt = performance.now();
  await thymio.executeLoadedScript();
}

export const robotSupported = () => 'bluetooth' in navigator;
export async function connectRobot() { await thymio.requestAndConnect(); return thymio.getDeviceName(); }
export const robotConnected = () => thymio.isConnected();
export const robotName = () => thymio.getDeviceName();
export const disconnectRobot = () => thymio.disconnect();

// What the robot says about itself, for the top bar. Its firmware is asked for; its battery is only in the sensor stream, which is switched
// on for one packet and off again at once (the uploads need a quiet link). What the robot does not answer is left empty.
export async function readDetails({ timeoutMs = 1500 } = {}) {
  let firmware = null, battery = null;
  try { firmware = (await thymio.getFirmwareInfo())?.esp32_ver ?? null; } catch { /* left empty */ }
  let hear;
  const heard = new Promise((resolve) => { hear = (e) => resolve(e.detail?.batteryVoltage); setTimeout(resolve, timeoutMs); });
  document.addEventListener('thymio-sensor-other-values', hear);
  try { await thymio.startSecondarySensorStreaming(); battery = volts(await heard); }
  catch { /* left empty */ }
  finally {
    document.removeEventListener('thymio-sensor-other-values', hear);
    try { await thymio.stopSensorStreaming(); } catch { /* the link is gone */ }
  }
  return { firmware, battery };
}

// The API reports every change of the link (true = ready, false = lost) and then tries to reconnect by itself (5 tries, 3 s apart); after that it
// asks for a manual reconnection. -> a function that stops listening.
export function onRobotLink(callback) {
  const link = (e) => callback({ up: !!e.detail, name: thymio.getDeviceName() });
  const manual = () => callback({ up: false, manual: true, name: thymio.getDeviceName() });
  document.addEventListener('thymio-connected', link);
  document.addEventListener('thymio-prompt-manual-reconnection', manual);
  return () => { document.removeEventListener('thymio-connected', link); document.removeEventListener('thymio-prompt-manual-reconnection', manual); };
}

// The API only writes the robot's answers to the console ("Audio command executed correctly" when the sound has ENDED, or an error line). There is no
// event to listen to, so the page listens to that line for the length of one play.
function waitForPlayEnd(timeoutMs) {
  return new Promise((resolve) => {
    const original = console.log;
    const finish = (value) => { console.log = original; clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => finish(null), timeoutMs);
    console.log = (...args) => {
      original.apply(console, args);
      const line = String(args[0] ?? '');
      if (line.includes('Audio command executed correctly')) finish({ t: performance.now(), ok: true });
      else if (/Audio (play error|file not supported|file not found)/.test(line)) finish({ t: performance.now(), ok: false, error: line });
    };
  });
}

// Sends the MP3 of an answer and plays it. -> { uploadMs, playTotalMs, startOverheadMs, earlyEnd, playCalledAt, ended, ... }
//   onSent(): called when the file is on the robot, before it is played; beforePlay: something to wait for first (the thinking sound).
export async function sendAndPlay(mp3, audioSeconds, { onProgress, beforePlay, onSent, onPlay } = {}) {
  const file = new File([mp3], 'answer.mp3', { type: 'audio/mpeg' });
  const onUpload = (e) => onProgress?.(e.detail?.percentage ?? 0);
  document.addEventListener('thymio-audio-upload-progress', onUpload);
  const t0 = performance.now();
  try {
    await thymio.uploadAudioFile(file); // includes the API's own check (it decodes the file once)
  } finally {
    document.removeEventListener('thymio-audio-upload-progress', onUpload);
  }
  const uploadMs = performance.now() - t0;
  onSent?.({ uploadMs });

  // The robot refuses to start a sound while another one plays, and its chime at the loading of a script lasts 0.23 s: leave it time.
  await beforePlay?.();
  const chimeLeft = lastScriptAt + CHIME_MS - performance.now();
  if (chimeLeft > 0) await new Promise((r) => setTimeout(r, chimeLeft));

  const playOnce = async () => {
    const end = waitForPlayEnd(audioSeconds * 1000 + 8000);
    const tPlay = performance.now();
    onPlay?.(tPlay);
    await thymio.playAudioFile();
    return { tPlay, done: await end };
  };
  let { tPlay, done } = await playOnce();
  let firstError = null;
  if (done && !done.ok) {
    // The robot refused to start the sound ("Audio play error": a sound player still marked busy, or the "playing" flag left on by an earlier sound
    // that was cut short). The stop command of the audio service stops every player and clears that flag; the answer is still in the buffer.
    firstError = done.error;
    await thymio.stopAudioFile();
    await new Promise((r) => setTimeout(r, 300));
    ({ tPlay, done } = await playOnce());
  }
  if (!done) return { uploadMs, playTotalMs: null, startOverheadMs: null, earlyEnd: false, playCalledAt: tPlay, playRetried: !!firstError, firstPlayError: firstError, ended: false };
  if (!done.ok) throw new Error(firstError ? `${done.error} (twice: also after a stop command)` : done.error);
  const playTotalMs = done.t - tPlay;
  // The end notice should come after the sound has played. If it comes before, the sound may still be playing from the audio buffer: wait for it
  // to end, so that the next upload cannot overwrite it.
  const earlyEnd = playTotalMs < audioSeconds * 1000 * 0.9;
  if (earlyEnd) await new Promise((r) => setTimeout(r, audioSeconds * 1000 - playTotalMs + 300));
  return { uploadMs, playTotalMs, startOverheadMs: Math.max(0, playTotalMs - audioSeconds * 1000), earlyEnd, playCalledAt: tPlay, playRetried: !!firstError, firstPlayError: firstError, ended: true };
}

// ---- sounds stored on the robot (see stored.js) -----------------------------------------------------------------------

// The file services of the firmware only answer between scripts: stop whatever runs (an error here means nothing was running).
async function stopRunningScript() {
  try { await thymio.stopScriptExecution(); } catch { /* nothing was running */ }
  await new Promise((r) => setTimeout(r, 150));
}

// -> { uploadMs, saveMs }
export async function storeSound(name, mp3, onProgress) {
  await stopRunningScript();
  const onUpload = (e) => onProgress?.(e.detail?.percentage ?? 0);
  document.addEventListener('thymio-file-upload-progress', onUpload);
  const t0 = performance.now();
  try {
    await thymio.uploadFile(new File([mp3], name, { type: 'audio/mpeg' })); // the bytes go to the robot's RAM, with a CRC check
  } finally {
    document.removeEventListener('thymio-file-upload-progress', onUpload);
  }
  const t1 = performance.now();
  await thymio.saveFile(name); // RAM -> storage, under this name
  return { uploadMs: t1 - t0, saveMs: performance.now() - t1 };
}

// -> [{ name, size, mine }] (the lab's own files are listed too, but never touched)
export async function listStored() {
  await stopRunningScript();
  const files = await thymio.listFiles();
  return files.map((f) => ({ name: f.name, size: f.size, mine: isMine(f.name) }));
}

export async function deleteStored(name) {
  if (!isMine(name)) throw new Error(`Refusing to delete ${name}: it is not one of this page's sounds.`);
  await stopRunningScript();
  await thymio.deleteFile(name);
}

// ---- scripts ------------------------------------------------------------------------------------------------------------

// Loads a script, starts it, and watches it. -> { ackMs, done }
//   ackMs: from the start of the loading to the robot's "loaded" answer and the start command (the script runs from about then);
//   done: a promise that never rejects, resolved with { endMs, stdout, timedOut } when the robot reports that the script ended (or after maxMs);
//   stdout is what the script printed, a Traceback if it failed. Loading errors reject. onOut(text, now): everything the script prints.
async function runScript(script, maxMs, { onOut, endMark } = {}) {
  const t0 = performance.now();
  const watch = watchOutput(document, maxMs, { onOut, endMark });
  try {
    await loadScript(script);
  } catch (e) {
    watch.stop();
    throw e;
  }
  const ackMs = performance.now() - t0;
  const done = watch.ended.then(({ endAt, out }) => ({ endMs: endAt === null ? null : endAt - t0, stdout: out, timedOut: endAt === null }));
  return { ackMs, done };
}

// Plays one stored sound by sending a few lines of Python. -> { ackMs, endMs, stdout }
//   onStart(now): called when the script prints that the sound has started (performance.now() of that line's arrival).
export async function playStored(name, soundSeconds = 3, { onStart } = {}) {
  const { ackMs, done } = await runScript(playScript(name), soundSeconds * 1000 + 10000, {
    onOut: (text, now) => { if (text.includes('vc:go')) onStart?.(now); },
  });
  const r = await done;
  return { ackMs, endMs: r.endMs, stdout: r.stdout.replace(/vc:go\s*/g, '').trim() };
}

let scriptBytes = 0;
export const lastScriptBytes = () => scriptBytes;

// The program the model wrote, run by the robot (see pyscript.js, py/script_mode.py). It has been checked by checkCode(). The robot ends it by itself
// after 30 s (and the page stops it if it does not). -> { ackMs, done }   onStart(now): called when the program begins (after the stored answer).
export async function runUserScript(code, { sound, soundMs, onStart } = {}) {
  const script = buildScript(scriptModeSource, code, { sound, soundMs });
  scriptBytes = script.length;                       // (plain ASCII: a character is a byte)
  return runScript(script, 45000, { endMark: /vc:fin/, onOut: (text, now) => { if (text.includes('vc:go')) onStart?.(now); } });
}

// The Stop button, and the end of a program that did not stop: end the running script (its `finally` may not run when it is cut), then make sure the
// motors are off and the robot's own behaviours are back.
const STOP_SCRIPT = ['import thymio', 'beh = thymio.BEHAVIORS()', 'beh.disable_behaviors()', 'mot = thymio.MOTORS()', 'imu = thymio.IMU()', 'imu.rotate_deg(0, 0)', 'mot.set_speed(0, 0)', 'beh.enable_behaviors()', ''].join('\n');
export async function stopRobot() {
  try { await thymio.stopScriptExecution(); } catch { /* nothing was running */ }
  await new Promise((r) => setTimeout(r, 150));
  await loadScript(STOP_SCRIPT);
}
