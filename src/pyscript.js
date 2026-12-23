// "Python script" mode (2026-12-21): the language model does not choose one action in a fixed list, it WRITES a short program for the
// child's request, with the robot's own Python API (the `thymio` module of the firmware: ref/mp/ports/esp32/thymio_*.c) and a few
// helpers (src/py/script_mode.py) that make the common things one line and keep them safe.
//
// A program written by a 0.5 B model can be wrong, and it runs on a robot a child holds: nothing is sent before checkCode() has
// accepted it. The check is a whitelist, not a search for bad words: a name or a firmware call that is not listed is refused.
// The robot side adds its own limits (time, the centre button, speeds, stop at the end): see script_mode.py.

import { directionsIn } from './directions.js';

export const MAX_LINES = 40;
export const MAX_CHARS = 1200;

// The helpers the model is told about (each one checks the time and the centre button, so a loop that calls one is watched).
export const HELPERS = ['forward', 'backward', 'turn', 'wait', 'stop', 'go', 'leds', 'leds_off', 'beep', 'obstacle',
  'on_line', 'line_left', 'line_right', 'edge', 'edge_left', 'edge_right', 'follow_line', 'sees', 'say', 'say_colour'];

// Firmware classes that a program may create with thymio.<Class>(...), and the methods and constructors it may call. Anything that
// SAVES a calibration or a setting, resets one, or writes to the I2C bus is not here on purpose (a wrong value would stay in the robot).
const API_CLASSES = ['MOTORS', 'IMU', 'LEDS_RGB', 'LEDS_CIRCLE', 'LEDS_LEGO_FRONT', 'LEDS_LEGO_BACK', 'PROXIMITY', 'GROUND', 'COLOR_SENSOR', 'BUTTONS', 'SOUND'];
const API_METHODS = [
  'set_speed', 'get_left_speed', 'get_right_speed',                                   // MOTORS
  'get_acc', 'get_gyro', 'get_angle_deg', 'rotate_deg', 'rotation_completed', 'tap_detected', 'freefall_detected',   // IMU
  'on', 'off', 'intensity', 'set_intensity',                                          // LEDs
  'value', 'ambient', 'reflected',                                                    // PROXIMITY, GROUND
  'get_hsv', 'get_raw', 'get_status',                                                 // COLOR_SENSOR, BUTTONS
  'play_tone', 'play_melody', 'play_completed', 'stop',                               // SOUND
  'append', 'pop',                                                                    // lists
];
const ATTRIBUTES = new Set([...API_CLASSES, ...API_METHODS]);

const PYTHON_WORDS = ['if', 'elif', 'else', 'for', 'while', 'in', 'range', 'and', 'or', 'not', 'True', 'False', 'None', 'break', 'continue', 'pass', 'def', 'return'];
const BUILTINS = ['print', 'abs', 'min', 'max', 'int', 'float', 'len', 'round'];
const NAMES = new Set([...PYTHON_WORDS, ...BUILTINS, ...HELPERS, 'thymio']);
// Words that start something this page never accepts (even though some would be harmless): they get a clear message.
const FORBIDDEN = new Set(['import', 'from', 'as', 'exec', 'eval', 'open', 'compile', 'globals', 'locals', 'getattr', 'setattr', 'input', 'class', 'lambda', 'with', 'try', 'except', 'finally', 'raise', 'global', 'nonlocal', 'del', 'assert', 'yield', 'async', 'await', 'is']);

// ---- the prompt -------------------------------------------------------------------------------------------------------
const LANG_NAMES = { fr: 'French', en: 'English', de: 'German', it: 'Italian' };

export function scriptSystemPrompt(lang) {
  return [
    'You control Thymio, a small robot. A child speaks to you (in ' + (LANG_NAMES[lang] || 'English') + '). Write a short Python program that does what the child asks.',
    'Answer with the program only: no explanation, no ``` fences. Use only these functions:',
    'forward(cm)      drive forward, cm from 1 to 100',
    'backward(cm)     drive backward, cm from 1 to 100',
    'turn(deg)        turn on the spot: deg positive = left, negative = right (90 = quarter turn, 180 = half turn)',
    'wait(s)          do nothing for s seconds (0 to 10)',
    'leds(r, g, b)    colour of the lights, each from 0 to 16: red 16,0,0  green 0,16,0  blue 0,0,16  yellow 16,12,0  white 16,16,16',
    'leds_off()       lights off',
    'beep(hz, s)      play a tone of hz hertz for s seconds',
    'obstacle()       True when something is right in front of the robot',
    'on_line()        True when a black line is under the robot; line_left() / line_right(): the same for the left / right ground sensor only',
    'edge()           True when the table ends in front of the robot (a black line counts too); edge_left() / edge_right(): left / right sensor only',
    'follow_line(s)   follow the black line for s seconds (1 to 30)',
    'sees(colour)     True when the floor under the robot has that colour: "red", "orange", "green", "blue", "purple", "white" or "black"',
    'say("...")       the robot says this short sentence aloud (in quotes, in the language of the child)',
    'say_colour()     the robot says aloud which colour is under it',
    'go(left, right)  start the motors (speeds -500 to 500); they run until stop() or the end',
    'stop()           stop the motors',
    'Repeat with: for i in range(n):   Loop with: while not obstacle():   A while loop must call one of the functions above.',
    'A condition ("if ...", "when ...") is watched again and again: while True: if <condition>: <action>, with wait(0.1) inside (the program ends by itself after 30 seconds).',
    'For a question about what the robot senses now (table edge, obstacle, black line, colour), write a program that checks and uses say().',
    'For any other talk or question, write only the comment: # nothing to do',
  ].join('\n');
}

// Examples, as earlier turns of the conversation (small models follow them closely). The child's sentences are in the page's language.
// None of them is one of the nine test sentences of sentences.js (a test sentence given as an example would only measure the memory).
const EXAMPLES = [
  // [code, fr, en, de, it]
  ['forward(15)\nturn(-90)', 'Avance de quinze centimètres puis tourne à droite.', 'Move forward fifteen centimeters, then turn right.', 'Fahr fünfzehn Zentimeter vorwärts und dreh dich dann nach rechts.', 'Avanza di quindici centimetri, poi gira a destra.'],
  ['stop()', 'Ne bouge plus.', "Don't move any more.", 'Beweg dich nicht mehr.', 'Non muoverti più.'],
  ['leds(0, 16, 0)\nwait(3)', 'Allume-toi en vert pendant trois secondes.', 'Light up in green for three seconds.', 'Leuchte drei Sekunden lang grün.', 'Accenditi di verde per tre secondi.'],
  ['# nothing to do', 'Quel temps fait-il ?', 'What is the weather like?', 'Wie ist das Wetter?', 'Che tempo fa?'],
  [['if edge():\n    say("Oui, je suis au bord de la table.")\nelse:\n    say("Non, je ne suis pas au bord.")',
    'if edge():\n    say("Yes, I am at the edge of the table.")\nelse:\n    say("No, I am not at the edge.")',
    'if edge():\n    say("Ja, ich bin am Tischrand.")\nelse:\n    say("Nein, ich bin nicht am Rand.")',
    'if edge():\n    say("Sì, sono al bordo del tavolo.")\nelse:\n    say("No, non sono al bordo.")'],
   'Tu es au bord de la table ?', 'Are you at the edge of the table?', 'Bist du am Tischrand?', 'Sei al bordo del tavolo?'],
  [['if obstacle():\n    say("Oui, il y a quelque chose devant moi.")\nelse:\n    say("Non, je ne vois rien devant moi.")',
    'if obstacle():\n    say("Yes, there is something in front of me.")\nelse:\n    say("No, I see nothing in front of me.")',
    'if obstacle():\n    say("Ja, vor mir ist etwas.")\nelse:\n    say("Nein, vor mir sehe ich nichts.")',
    'if obstacle():\n    say("Sì, c\'è qualcosa davanti a me.")\nelse:\n    say("No, non vedo niente davanti a me.")'],
   'Tu vois quelque chose devant toi ?', 'Do you see something in front of you?', 'Siehst du etwas vor dir?', 'Vedi qualcosa davanti a te?'],
  ['say_colour()', 'Quelle couleur vois-tu ?', 'Which colour do you see?', 'Welche Farbe siehst du?', 'Che colore vedi?'],
  ['# nothing to do', 'Tu as combien de lumières ?', 'How many lights do you have?', 'Wie viele Lichter hast du?', 'Quante luci hai?'],
  ['turn(-45)', 'Tourne à droite de quarante-cinq degrés.', 'Turn right forty-five degrees.', 'Dreh dich um fünfundvierzig Grad nach rechts.', 'Gira a destra di quarantacinque gradi.'],
  ['for i in range(4):\n    forward(15)\n    turn(90)', 'Fais un carré.', 'Draw a square.', 'Fahr ein Quadrat.', 'Fai un quadrato.'],
  ['forward(3)', 'Peux-tu avancer de trois centimètres ?', 'Could you move forward three centimeters?', 'Könntest du drei Zentimeter vorwärts fahren?', 'Potresti avanzare di tre centimetri?'],
  ['backward(8)', 'Recule de huit centimètres.', 'Go back eight centimeters.', 'Fahr acht Zentimeter zurück.', 'Vai indietro di otto centimetri.'],
  ['leds_off()', 'Plus de lumière, s’il te plaît.', 'No more light, please.', 'Kein Licht mehr, bitte.', 'Niente più luce, per favore.'],
  ['while not obstacle():\n    go(200, 200)\nstop()', "Avance jusqu'à un obstacle.", 'Go forward until you meet an obstacle.', 'Fahr vorwärts, bis ein Hindernis kommt.', 'Avanza finché trovi un ostacolo.'],
  ['while True:\n    if obstacle():\n        beep(800, 0.3)\n    wait(0.1)', 'Si tu vois un obstacle, fais un bip.', 'If you see an obstacle, beep.', 'Wenn du ein Hindernis siehst, piepse.', 'Se vedi un ostacolo, fai un bip.'],
  ['while True:\n    if on_line():\n        leds(0, 0, 16)\n    else:\n        leds_off()\n    wait(0.1)', 'Quand tu es sur la ligne noire, allume-toi en bleu.', 'When you are on the black line, light up in blue.', 'Wenn du auf der schwarzen Linie bist, leuchte blau.', 'Quando sei sulla linea nera, accenditi di blu.'],
  ['follow_line(30)', 'Suis la ligne.', 'Follow the line.', 'Folge der Linie.', 'Segui la linea.'],
  ['follow_line(10)', 'Suis la ligne noire pendant dix secondes.', 'Follow the black line for ten seconds.', 'Folge zehn Sekunden lang der schwarzen Linie.', 'Segui la linea nera per dieci secondi.'],
  ['while not edge():\n    go(200, 200)\nstop()', "Avance jusqu'au bord de la table.", 'Go forward until the edge of the table.', 'Fahr vorwärts bis zum Tischrand.', 'Avanza fino al bordo del tavolo.'],
  ['while not on_line():\n    go(200, 200)\nstop()', "Avance jusqu'à la ligne noire.", 'Go forward until you reach the black line.', 'Fahr vorwärts, bis du die schwarze Linie erreichst.', 'Avanza finché raggiungi la linea nera.'],
  ['while not sees("red"):\n    go(200, 200)\nstop()', "Avance jusqu'à la feuille rouge.", 'Drive forward until the red sheet.', 'Fahr vorwärts bis zum roten Blatt.', 'Avanza fino al foglio rosso.'],
  ['while True:\n    if sees("green"):\n        leds(0, 16, 0)\n    else:\n        leds_off()\n    wait(0.1)', 'Quand tu vois du vert, allume-toi en vert.', 'When you see green, light up in green.', 'Wenn du Grün siehst, leuchte grün.', 'Quando vedi il verde, accenditi di verde.'],
];
const LANG_COLUMN = { fr: 1, en: 2, de: 3, it: 4 };

// -> the messages to send to the model before the child's sentence
export function scriptMessages(lang, sentence) {
  const col = LANG_COLUMN[lang] ?? 2;
  const messages = [{ role: 'system', content: scriptSystemPrompt(lang) }];
  for (const ex of EXAMPLES) messages.push({ role: 'user', content: ex[col] }, { role: 'assistant', content: Array.isArray(ex[0]) ? ex[0][col - 1] : ex[0] });
  messages.push({ role: 'user', content: sentence });
  return messages;
}

// ---- the model's text -> the code -------------------------------------------------------------------------------------
const CODE_LINE = /^\s*(#|$|[A-Za-z_][\w.]*\s*(\(|=|\+=|-=|\*=|\[)|[A-Za-z_]\w*\s*(,\s*[A-Za-z_]\w*\s*)*=|(for|while|if|elif|else|def|pass|break|continue|print|return)\b)/;

// The model may wrap the program in a ``` fence or add a sentence after it: keep the first fenced block, else the lines that look like code
// from the top, up to the first line that does not.
export function extractCode(raw) {
  let text = String(raw ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<think>[\s\S]*$/, '');
  const fence = /```[a-zA-Z]*\n?([\s\S]*?)(```|$)/.exec(text);
  if (fence) text = fence[1];
  const kept = [];
  for (const line of text.replace(/\r/g, '').replace(/\t/g, '    ').split('\n')) {
    if (!CODE_LINE.test(line)) {
      if (kept.some((l) => l.trim())) break;      // prose after the code: not part of it
      continue;                                    // prose before the code ("Here is the program:")
    }
    kept.push(line.replace(/\s+$/, ''));
  }
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  while (kept.length && !kept[0].trim()) kept.shift();
  return kept.join('\n');
}

// One pass over the text: names, attributes, strings, numbers. Comments are dropped. -> { code, tokens, problems }
function scan(code) {
  const problems = [];
  const tokens = [];       // { type: 'name' | 'attr' | 'string' | 'number' | 'op', value, line }
  const out = [];          // the code without its comments
  let line = 1, i = 0, cur = '';
  const n = code.length;
  while (i < n) {
    const c = code[i];
    if (c === '\n') { out.push(cur.replace(/\s+$/, '')); cur = ''; line++; i++; continue; }
    if (c === '#') { while (i < n && code[i] !== '\n') i++; continue; }
    if (c === '"' || c === "'") {
      if (code.startsWith(c.repeat(3), i)) { problems.push(`line ${line}: triple quotes are not accepted`); i += 3; continue; }
      let j = i + 1;
      while (j < n && code[j] !== c && code[j] !== '\n') j++;
      if (code[j] !== c) { problems.push(`line ${line}: a text is not closed`); cur += code.slice(i, j); i = j; continue; }
      const body = code.slice(i + 1, j);
      if (body.length > 40 || /[\\]/.test(body)) problems.push(`line ${line}: a text must be short and without a backslash`);
      tokens.push({ type: 'string', value: body, line });
      cur += code.slice(i, j + 1); i = j + 1; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[\w]/.test(code[j])) j++;
      const word = code.slice(i, j);
      const prev = cur.replace(/\s+$/, '').slice(-1);
      tokens.push({ type: prev === '.' ? 'attr' : 'name', value: word, line });
      cur += word; i = j; continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i + 1;
      while (j < n && /[0-9.]/.test(code[j])) j++;
      if (/[A-Za-z_]/.test(code[j] ?? '')) { problems.push(`line ${line}: "${code.slice(i, j + 1)}" is not a number`); }
      tokens.push({ type: 'number', value: Number(code.slice(i, j)), line });
      cur += code.slice(i, j); i = j; continue;
    }
    if (c.charCodeAt(0) > 126) { problems.push(`line ${line}: only plain ASCII characters are accepted`); i++; continue; }
    cur += c; i++;
  }
  out.push(cur.replace(/\s+$/, ''));
  return { code: out.join('\n'), tokens, problems };
}

// The names the program defines itself (variables, loop counters, functions and their parameters).
function definedNames(lines) {
  const defined = new Set();
  const idents = (s) => s.split(',').map((x) => x.trim().replace(/=.*$/, '').trim()).filter((x) => /^[A-Za-z_]\w*$/.test(x));
  for (const l of lines) {
    let m = /^\s*(?:for\s+)([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s+in\b/.exec(l);
    if (m) idents(m[1]).forEach((x) => defined.add(x));
    m = /^\s*def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/.exec(l);
    if (m) { defined.add(m[1]); idents(m[2]).forEach((x) => defined.add(x)); }
    m = /^\s*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*(?:=|\+=|-=|\*=|\/=)(?!=)/.exec(l);
    if (m) idents(m[1]).forEach((x) => defined.add(x));
  }
  return defined;
}

const indentOf = (l) => /^ */.exec(l)[0].length;

// -> { ok, code, problems, empty }   code: the program as it will be sent (comments removed, common indent removed)
export function checkCode(source) {
  const problems = [];
  const raw = String(source ?? '').replace(/\r/g, '').replace(/\t/g, '    ');
  if (raw.length > MAX_CHARS) problems.push(`the program is too long (${raw.length} characters, at most ${MAX_CHARS})`);
  const { code: stripped, tokens, problems: scanProblems } = scan(raw);
  problems.push(...scanProblems);
  let lines = stripped.split('\n').filter((l) => l.trim());
  if (lines.length > MAX_LINES) problems.push(`the program is too long (${lines.length} lines, at most ${MAX_LINES})`);
  const base = lines.length ? Math.min(...lines.map(indentOf)) : 0;
  lines = lines.map((l) => l.slice(base));
  if (lines.length && indentOf(lines[0]) !== 0) problems.push('the first line is indented');
  const code = lines.join('\n');
  if (!lines.length) return { ok: problems.length === 0, code: '', problems, empty: true };

  // names and attributes
  const defined = definedNames(lines);
  const bad = new Set();
  tokens.forEach((t, k) => {
    if (t.type === 'name') {
      if (FORBIDDEN.has(t.value)) problems.push(`line ${t.line}: "${t.value}" is not accepted`);
      else if (t.value.startsWith('_')) problems.push(`line ${t.line}: names starting with _ are not accepted`);
      else if (!NAMES.has(t.value) && !defined.has(t.value)) bad.add(t.value);
    } else if (t.type === 'attr') {
      const owner = tokens[k - 1];
      if (!ATTRIBUTES.has(t.value) || t.value.startsWith('_')) problems.push(`line ${t.line}: ".${t.value}" is not accepted (only the robot's basic functions are)`);
      else if (owner?.type === 'name' && owner.value === 'thymio' && !API_CLASSES.includes(t.value)) problems.push(`line ${t.line}: thymio.${t.value} is not accepted`);
    }
  });
  if (bad.size) problems.push(`unknown name${bad.size > 1 ? 's' : ''}: ${[...bad].join(', ')}`);

  // structure: a line that ends with ":" opens an indented block; indents are multiples of 4 and never jump by more than 4
  let brackets = 0;
  for (const t of stripped) brackets += t === '(' || t === '[' ? 1 : t === ')' || t === ']' ? -1 : 0;
  if (brackets !== 0) problems.push('brackets are not balanced');
  lines.forEach((l, k) => {
    const next = lines[k + 1];
    if (l.trimEnd().endsWith(':')) {
      if (next === undefined || indentOf(next) <= indentOf(l)) problems.push(`line ${k + 1}: a block is expected after ":"`);
    } else if (next !== undefined && indentOf(next) > indentOf(l)) problems.push(`line ${k + 1}: an unexpected indent follows`);
    if (indentOf(l) % 4 !== 0) problems.push(`line ${k + 1}: indent by 4 spaces`);
    if (next !== undefined && indentOf(next) - indentOf(l) > 4) problems.push(`line ${k + 1}: too much indent`);
    if (/^(elif|else)\b/.test(l.trim()) && !lines.slice(0, k).some((p) => /^(if|elif|for|while)\b/.test(p.trim()) && indentOf(p) === indentOf(l))) problems.push(`line ${k + 1}: "${l.trim().split(/[ :]/)[0]}" without a matching "if"`);
  });

  // loops: the body must call one of the helpers (they check the time and the centre button), or the program could never be stopped
  const helperCall = new RegExp(`\\b(${HELPERS.join('|')})\\s*\\(`);
  lines.forEach((l, k) => {
    const m = /^(\s*)(while|for)\b(.*)$/.exec(l);
    if (!m) return;
    const level = indentOf(l);
    const inline = /:\s*\S/.test(l.replace(/\([^)]*\)/g, '')) ? l.slice(l.indexOf(':') + 1) : '';   // "while x: wait(1)"
    const body = [inline];
    for (let j = k + 1; j < lines.length && indentOf(lines[j]) > level; j++) body.push(lines[j]);
    const isFor = m[2] === 'for';
    const cond = m[3];
    if (!helperCall.test(body.join('\n')) && !helperCall.test(cond)) problems.push(`line ${k + 1}: the ${isFor ? 'for' : 'while'} loop must call forward, turn, wait, go... (or it could never be stopped)`);
  });

  return { ok: problems.length === 0, code, problems, empty: false };
}

// ---- left and right: the sentence decides, not the model ---------------------------------------------------------------------
// A small model inverts them (2026-12-21, Qwen2.5 Coder 1.5B: "Turn left" -> turn(-90), "Dreh dich zweimal nach links" -> turn(-90) twice),
// as it did with the sign of the angle in the fixed-action mode. So the sign of every turn(<number>) is set from the words of the sentence:
//   - only "left" words (gauche, left, links, sinistra): every turn becomes positive; only "right" words: every turn becomes negative;
//   - both: if there are as many direction words as turn() calls in the program, they are paired in the order they are said and written
//     (a loop is ONE call: "turn right, then left" with a loop cannot be paired, so it is left as the model wrote it);
//   - no direction word ("fais un demi-tour"), or a turn whose angle is not a plain number: left as it is.
// -> { code, changes: [{ from: 'turn(-90)', to: 'turn(90)', word: 'L' }] }
export function fixTurnDirections(code, sentence) {
  const dirs = directionsIn(sentence);
  const calls = [...String(code ?? '').matchAll(/\bturn\(\s*(-?)\s*(\d+(?:\.\d+)?)\s*\)/g)];
  if (!dirs.length || !calls.length) return { code, changes: [] };
  const hasLeft = dirs.includes('L'), hasRight = dirs.includes('R');
  let wanted;                                                   // per call: 'L', 'R' or null (no opinion)
  if (hasLeft !== hasRight) wanted = calls.map(() => (hasLeft ? 'L' : 'R'));
  else if (dirs.length === calls.length) wanted = dirs;
  else wanted = calls.map(() => null);
  const changes = [];
  let out = code;
  for (let k = calls.length - 1; k >= 0; k--) {
    const m = calls[k], word = wanted[k];
    const value = Number(m[2]);
    if (!word || value === 0) continue;
    const negative = m[1] === '-';
    if (negative === (word === 'R')) continue;                  // already the right way round
    const to = `turn(${word === 'L' ? '' : '-'}${m[2]})`;
    out = out.slice(0, m.index) + to + out.slice(m.index + m[0].length);
    changes.unshift({ from: m[0], to, word });
  }
  return { code: out, changes };
}

// ---- the names of the colours --------------------------------------------------------------------------------------------------
// The robot knows seven names (see colour_of() in script_mode.py). A model may write them in the child's language: they are translated here,
// before the check. A colour the robot cannot tell (brown, grey, pink...) is reported, and the program is refused.
export const COLOURS = ['red', 'orange', 'green', 'blue', 'purple', 'white', 'black'];
const COLOUR_NAMES = {
  red: ['rouge', 'rot', 'rosso', 'rossa'],
  orange: ['yellow', 'jaune', 'gelb', 'giallo', 'arancione', 'arancio'],          // the firmware's "yellow" is an orange paper
  green: ['vert', 'verte', 'grun', 'gruen', 'verde', 'light green', 'dark green', 'vert clair', 'vert fonce'],
  blue: ['bleu', 'bleue', 'blau', 'blu', 'azzurro'],
  purple: ['violet', 'violette', 'viola', 'lila', 'violett'],
  white: ['blanc', 'blanche', 'weiss', 'bianco', 'bianca'],
  black: ['noir', 'noire', 'schwarz', 'nero', 'nera'],
};
const plain = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').trim();
export const colourName = (word) => { const w = plain(word); return COLOURS.includes(w) ? w : COLOURS.find((c) => COLOUR_NAMES[c].includes(w)) ?? null; };

// -> { code, changes: [{ from, to }], unknown: [names] }
export function fixColours(code) {
  const changes = [], unknown = [];
  const out = String(code ?? '').replace(/\bsees\(\s*(["'])([^"'\n]*)\1\s*\)/g, (call, q, word) => {
    const name = colourName(word);
    if (!name) { unknown.push(word); return call; }
    const to = `sees("${name}")`;
    if (word !== name) changes.push({ from: call, to });
    return to;
  });
  return { code: out, changes, unknown };
}

// ---- "if ... then ..." is watched, not asked once ----------------------------------------------------------------------
// A small model often writes a condition ("if you are at the edge of the table, turn red") as one single check at the start of the
// program: the robot looks once, and the answer is true or false for ever. When the whole program is one `if` (with its elif/else) on a
// sensor, and the sentence says "if / when / as soon as" (4 languages), the page puts it in a loop that looks again every 0.1 s, like the
// loops the model writes by itself ("while True: ... wait(0.1)"; the 30 s limit and the centre button end it).
const SENSOR_CALL = /\b(obstacle|on_line|line_left|line_right|edge|edge_left|edge_right|sees)\s*\(/;
const CONDITION_WORD = /(?:^|[^\p{L}])(?:si|quand|lorsque|d[èe]s que|if|when|whenever|as soon as|wenn|sobald|falls|se|quando|appena|non appena)(?![\p{L}])/iu;
// "tell me IF you see...", "can you check if...": a question about now, not something to watch for
const ASKED_IF = /(?:dis(?:[- ]moi)?|dire|sais(?:[- ]tu)?|savoir|v[ée]rifie[rz]?|regarde[rz]?) (?:si|s['’])|(?:tell me|say|check|do you know|can you see) (?:if|whether)|(?:dimmi|dirmi|sai|controlla) se/iu;
export function watchCondition(code, sentence) {
  const text = String(code ?? '');
  if (ASKED_IF.test(String(sentence ?? '')) || !CONDITION_WORD.test(String(sentence ?? ''))) return { code, changed: false };
  let lines = text.split('\n').filter((l) => l.trim() && !/^\s*#/.test(l));
  while (lines.length > 1 && /^(stop|wait)\(.*\)$/.test(lines[lines.length - 1])) lines = lines.slice(0, -1);   // (a stop() or wait() after the if is only tidying)
  if (!lines.length || !/^if\s/.test(lines[0]) || /^\s*while\b/m.test(text)) return { code, changed: false };
  const headers = lines.filter((l) => !/^\s/.test(l));
  if (!headers.every((l) => /^(if\s.*:|elif\s.*:|else\s*:)$/.test(l.trim()))) return { code, changed: false };   // other code at the top: leave it
  if (!headers.filter((l) => /^(if|elif)\s/.test(l)).every((l) => SENSOR_CALL.test(l))) return { code, changed: false };
  const out = ['while True:', ...lines.map((l) => '    ' + l), '    wait(0.1)'].join('\n');
  return { code: out, changed: true };
}

// ---- what the program says -------------------------------------------------------------------------------------------------
// say("...") keeps its sentence on the page: the robot only gets say(0), say(1)... (a sentence with accents is not plain ASCII, and every byte
// costs time on the Bluetooth link). A small model also writes print("..."): the same. Anything else in say() (a variable, a sum) is refused.
export const MAX_SAYS = 12;
export function takeSays(code) {
  const source = String(code ?? '');
  const texts = [], problems = [];
  if (/\bsay\(\s*[^\s"')]/.test(source)) problems.push('say() takes a sentence in quotes');
  const out = source.replace(/\b(?:say|print)\(\s*(["'])((?:(?!\1)[^\n\\])*)\1\s*\)/g, (call, q, text) => { texts.push(text.trim().slice(0, 160)); return `say(${texts.length - 1})`; });
  if (!problems.length && /\bsay\(\s*(?!\d+\s*\))/.test(out)) problems.push('say() takes one sentence in quotes');
  if (texts.length > MAX_SAYS) problems.push('the program says too many sentences');
  return { code: out, texts, problems };
}
// the same program with its sentences back in (what the page shows)
export const withSays = (code, texts) => String(code ?? '').replace(/\bsay\((\d+)\)/g, (call, n) => (texts[n] === undefined ? call : `say(${JSON.stringify(texts[n])})`));

// A sentence said inside a `while` loop is the answer: the loop ends after it (at the end of its block, so that what else is there is done too).
export function breakAfterSay(code) {
  const lines = String(code ?? '').split('\n');
  const where = new Map();                                        // line index after which a break goes -> its indent
  lines.forEach((l, k) => {
    if (!/^\s*(say\(\d+\)|say_colour\(\))\s*$/.test(l)) return;
    let level = indentOf(l), loop = null;
    for (let j = k - 1; j >= 0 && level > 0; j--) {
      if (indentOf(lines[j]) >= level) continue;
      level = indentOf(lines[j]);
      const m = /^\s*(while|for)\b/.exec(lines[j]);
      if (m) { loop = m[1]; break; }
    }
    if (loop !== 'while') return;
    let end = k;
    while (end + 1 < lines.length && indentOf(lines[end + 1]) >= indentOf(l)) end++;
    if (lines[end].trim() !== 'break') where.set(end, indentOf(l));
  });
  return lines.flatMap((l, k) => (where.has(k) ? [l, `${' '.repeat(where.get(k))}break`] : [l])).join('\n');
}

// What a program does: move or show something, read a sensor, or only one of them.
const ACTION_CALL = /\b(forward|backward|turn|go|leds|leds_off|beep|follow_line|stop|wait)\s*\(|\bthymio\./;
const READ_CALL = /\b(obstacle|on_line|line_left|line_right|edge|edge_left|edge_right|sees|say_colour)\s*\(/;
export const hasAction = (code) => ACTION_CALL.test(String(code ?? ''));
export const movesOrShows = (code) => /\b(forward|backward|turn|go|leds|leds_off|beep|follow_line)\s*\(|\bthymio\./.test(String(code ?? ''));   // (wait and stop are only tidying)
export const readsSensors = (code) => READ_CALL.test(String(code ?? ''));
// a program that is only a question put to a sensor ("edge()"): it does nothing with the answer -> the call, else null
export function loneReading(code) {
  const lines = String(code ?? '').split('\n').filter((l) => l.trim());
  return lines.length && lines.every((l) => /^(obstacle|on_line|line_left|line_right|edge|edge_left|edge_right|sees)\((|"[a-z]+")\)$/.test(l)) ? lines[0] : null;
}

// ---- the script for the robot -----------------------------------------------------------------------------------------
// `prelude` is the text of src/py/script_mode.py. The code is put in as a Python string (checkCode keeps it plain ASCII, so JSON's
// escapes are Python's), and run by exec() on the robot.
export function buildScript(prelude, code, { sound, soundMs = 0 } = {}) {
  if (sound !== undefined && sound !== null && sound !== '' && !/^[A-Za-z0-9_.-]{1,29}$/.test(sound)) throw new Error(`Unsuitable file name: ${sound}`);
  if (/[^\x09\x0a\x20-\x7e]/.test(code)) throw new Error('The program contains characters that are not plain ASCII.');
  let n = 0;
  // (comment lines and blank lines are left out: every byte costs time on the Bluetooth link, about 4 KB/s)
  const slim = prelude.split('\n').filter((l) => l.trim() && !/^\s*#/.test(l)).join('\n') + '\n';
  const out = slim
    .replace(/^SOUND_FILE = .*$/m, () => { n++; return `SOUND_FILE = ${JSON.stringify(sound || '')}`; })
    .replace(/^SOUND_MS = .*$/m, () => { n++; return `SOUND_MS = ${Math.max(0, Math.min(4000, Math.round(Number(soundMs) || 0)))}`; })
    .replace(/^CODE = .*$/m, () => { n++; return `CODE = ${JSON.stringify(code)}`; });
  if (n !== 3) throw new Error('script_mode.py has lost its SOUND_FILE, SOUND_MS or CODE line');
  return out;
}

// ---- is it what the sentence asked for? (a rough check for the nine test sentences of sentences.js, not a proof) --------------------
// `expect` is the one of TESTS: { action, cm?, sign?, on?, color? }. The program is read, not run.
const COLOR_CALL = { red: /\bleds\(\s*16\s*,\s*0\s*,\s*0\s*\)/, green: /\bleds\(\s*0\s*,\s*16\s*,\s*0\s*\)/, blue: /\bleds\(\s*0\s*,\s*0\s*,\s*16\s*\)/ };
export function matchesExpectation(code, expect) {
  if (!expect) return null;
  const c = String(code ?? '');
  switch (expect.action) {
    case 'forward': return expect.cm !== undefined ? new RegExp(`\\bforward\\(\\s*${expect.cm}\\s*\\)`).test(c) && !/\bbackward\(/.test(c) : /\bforward\(/.test(c) && !/\bbackward\(/.test(c);
    case 'backward': return expect.cm !== undefined ? new RegExp(`\\bbackward\\(\\s*${expect.cm}\\s*\\)`).test(c) : /\bbackward\(/.test(c);
    case 'turn': { const m = /\bturn\(\s*(-?)\s*(\d+)/.exec(c); return !!m && (expect.sign === undefined || (m[1] ? -1 : 1) === expect.sign) && Number(m[2]) > 0; }
    case 'stop': return /\bstop\(\)/.test(c) && !/\bforward\(|\bbackward\(|\bturn\(/.test(c);
    case 'leds':
      if (expect.on === false) return /\bleds_off\(\)/.test(c) || /\bleds\(\s*0\s*,\s*0\s*,\s*0\s*\)/.test(c);
      return expect.color && COLOR_CALL[expect.color] ? COLOR_CALL[expect.color].test(c) : /\bleds\(/.test(c);
    case 'none': return c.trim() === '';
    default: return null;
  }
}
