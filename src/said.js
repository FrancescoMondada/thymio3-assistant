// What a program says aloud. The robot has no voice of its own: say("...") in a program only notes a number (the sentence stays on the page),
// say_colour() notes the colour it saw, and at the end the script prints "vc:told 0,red". The page turns that back into sentences, voices them
// (Piper) and plays them on the robot.
const COLOUR_SENTENCES = {
  fr: { red: 'Je vois du rouge.', orange: "Je vois de l'orange.", green: 'Je vois du vert.', blue: 'Je vois du bleu.', purple: 'Je vois du violet.', white: 'Je vois du blanc.', black: 'Je vois du noir.', none: 'Je ne reconnais pas la couleur.' },
  en: { red: 'I see red.', orange: 'I see orange.', green: 'I see green.', blue: 'I see blue.', purple: 'I see purple.', white: 'I see white.', black: 'I see black.', none: 'I do not recognise the colour.' },
  de: { red: 'Ich sehe Rot.', orange: 'Ich sehe Orange.', green: 'Ich sehe Grün.', blue: 'Ich sehe Blau.', purple: 'Ich sehe Violett.', white: 'Ich sehe Weiss.', black: 'Ich sehe Schwarz.', none: 'Ich erkenne die Farbe nicht.' },
  it: { red: 'Vedo il rosso.', orange: "Vedo l'arancione.", green: 'Vedo il verde.', blue: 'Vedo il blu.', purple: 'Vedo il viola.', white: 'Vedo il bianco.', black: 'Vedo il nero.', none: 'Non riconosco il colore.' },
};
export const YES_NO = { fr: ['Oui.', 'Non.'], en: ['Yes.', 'No.'], de: ['Ja.', 'Nein.'], it: ['Sì.', 'No.'] };
const MAX_SPOKEN = 240;

// -> the text to speak ('' = nothing). `stdout`: what the script printed; `texts`: the sentences of the program's say() calls, in order.
export function saidText(stdout, texts, lang) {
  const lines = [...String(stdout ?? '').matchAll(/vc:told ([\w,]+)/g)];
  if (!lines.length) return '';
  const colours = COLOUR_SENTENCES[lang] ?? COLOUR_SENTENCES.en;
  const sentences = [];
  for (const item of lines.at(-1)[1].split(',')) {                          // (the script prints the line twice: the last one is read)
    const text = /^\d+$/.test(item) ? texts[Number(item)] : colours[item];
    if (text && text !== sentences.at(-1)) sentences.push(text);
  }
  let out = sentences.map((t) => (/[.!?…]$/.test(t) ? t : `${t}.`)).join(' ');
  if (out.length > MAX_SPOKEN) out = `${out.slice(0, out.lastIndexOf(' ', MAX_SPOKEN))}.`;
  return out;
}
