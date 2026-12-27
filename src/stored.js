// Sounds kept ON the robot and played by name, as in the lab's "Sounds" tab (firmware 1.10.4).
// How it works (thymio3-ts-api 0.8.1):
//   - store:  uploadFile(file) puts the bytes in the robot's RAM, saveFile(name) writes them to its storage (name < 30 bytes);
//             the file services only run between scripts, so a running script is stopped first;
//   - play:   from a MicroPython script, sound.play_from_file('name.mp3') (wav or mp3, 12 kHz, 16 bit, mono);
//   - the robot's audio buffer used by uploadAudioFile/playAudioFile is NOT involved, so a stored sound can play while the
//     buffer receives the next spoken answer.
// The assistant stores three phrases, said at once because the voice would take seconds to make and to send:
//   think  at the end of the child's sentence, while the Brain works
//   ok     before an order is carried out ("D'accord, j'exécute ton ordre !")
//   sorry  when the program the Brain wrote was refused, or when it wrote nothing usable
// (The benchmark's own sounds vc_forward.mp3, vc_turn.mp3... may still be on the robot: they are ours too and can be deleted from the page.)
export const STORED_KEYS = ['think', 'ok', 'sorry'];
// The name ends with four letters made from the sentence itself: a robot that still holds an older wording, or another language, is seen as
// not having the phrase, and the page asks to store it again (with a fixed name, the old sentence went on being said).
const mark = (text) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  let letters = '';
  for (let i = 0; i < 4; i++) { letters += String.fromCharCode(97 + (h % 26)); h = Math.floor(h / 26); }
  return letters;
};
// TAKE changes when sentences already recorded must be made again, although their words are the same. 2: until then a change of language
// kept the first voice, so a robot may hold, for example, German sentences read by the French voice.
const TAKE = 2;
export const storedName = (key, lang = 'fr') => `vc_${key}${mark(`${TAKE} ${PHRASES[lang][key]}`)}.mp3`;
// one of the three phrases, whatever its wording
export const isPhrase = (name) => /^vc_(think|ok|sorry)[a-z]*\.mp3$/.test(name);
export const isMine = (name) => /^vc_[a-z]+\.mp3$/.test(name);

export const PHRASES = {
  fr: { think: 'Je réfléchis.', ok: "D'accord, j'exécute ton ordre !", sorry: 'Je ne sais pas faire ça.' },
  en: { think: 'Let me think.', ok: "Okay, I'm on it!", sorry: "I don't know how to do that." },
  de: { think: 'Ich überlege.', ok: 'Okay, ich mache das!', sorry: 'Das kann ich nicht.' },
  it: { think: 'Ci penso.', ok: 'Va bene, ci penso io!', sorry: 'Non so farlo.' },
};

export function storedPlan(lang) {
  return STORED_KEYS.map((key) => ({ key, name: storedName(key, lang), text: PHRASES[lang][key] }));
}

// The whole script the robot runs to play one stored sound. It waits for the end of the sound (at most 15 s) so that the page
// learns the end from the API's "script terminated" message. An error (file missing, format refused, sound already
// playing) ends the script at once and arrives as a Traceback on the robot's standard output.
export function playScript(name) {
  if (!/^[A-Za-z0-9_.-]{1,29}$/.test(name)) throw new Error(`Unsuitable file name: ${name}`);
  return [
    'import thymio',
    'import time',
    'snd = thymio.SOUND()',
    't0 = time.ticks_ms()',
    // The firmware plays a 0.23 s chime ("codeexecsucess") every time a script is loaded, and the sound player refuses a second
    // sound while it plays (RuntimeError): try again for up to 1.5 s.
    'while True:',
    '    try:',
    `        snd.play_from_file('${name}')`,
    '        break',
    '    except RuntimeError:',
    '        if time.ticks_diff(time.ticks_ms(), t0) > 1500:',
    '            raise',
    '        time.sleep_ms(20)',
    // the chime leaves a "finished" flag that play_completed() would report for OUR sound: read it once to clear it
    'snd.play_completed()',
    "print('vc:go')",                 // the page measures from this line when the sound really starts (and strips it from the output)
    't1 = time.ticks_ms()',
    'time.sleep_ms(100)',
    'while (not snd.play_completed()) and time.ticks_diff(time.ticks_ms(), t1) < 15000:',
    '    time.sleep_ms(20)',
    '',
  ].join('\n');
}
