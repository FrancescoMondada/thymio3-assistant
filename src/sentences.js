// The test sentences (nine per language, the ones of the benchmark thymio3-voice): orders, the same orders as polite questions, one stop,
// one plain question and one "go back". They are offered on the page (to try the chain without the microphone) and used by the tests, which
// check that none of them is also an example in the model's prompt.
// Nine sentences per language: direct orders, the same orders as polite questions, one stop, one plain question, then (added
// 2026-12-21) one "go back".
// `expect` is what a correct answer contains (cm and sign are checked only where the sentence fixes them).
const T = (text, expect, kind) => ({ text, expect, kind });
export const TESTS = {
  fr: [
    T('Avance de dix centimètres.', { action: 'forward', cm: 10 }, 'order'),
    T('Tu peux avancer ?', { action: 'forward' }, 'polite'),
    T('Tourne à gauche.', { action: 'turn', sign: 1 }, 'order'),
    T('Arrête-toi !', { action: 'stop' }, 'order'),
    T('Allume tes LED en rouge.', { action: 'leds', on: true, color: 'red' }, 'order'),
    T('Peux-tu allumer tes lumières ?', { action: 'leds', on: true }, 'polite'),
    T('Éteins tes LED.', { action: 'leds', on: false }, 'order'),
    T("Comment tu t'appelles ?", { action: 'none' }, 'talk'),
    T('Recule de cinq centimètres.', { action: 'backward', cm: 5 }, 'order'),
  ],
  en: [
    T('Move forward ten centimeters.', { action: 'forward', cm: 10 }, 'order'),
    T('Can you move forward?', { action: 'forward' }, 'polite'),
    T('Turn left.', { action: 'turn', sign: 1 }, 'order'),
    T('Stop!', { action: 'stop' }, 'order'),
    T('Switch your LEDs on in red.', { action: 'leds', on: true, color: 'red' }, 'order'),
    T('Can you switch your LEDs on?', { action: 'leds', on: true }, 'polite'),
    T('Turn your LEDs off.', { action: 'leds', on: false }, 'order'),
    T('What is your name?', { action: 'none' }, 'talk'),
    T('Move back five centimeters.', { action: 'backward', cm: 5 }, 'order'),
  ],
  de: [
    T('Fahr zehn Zentimeter vorwärts.', { action: 'forward', cm: 10 }, 'order'),
    T('Kannst du vorwärts fahren?', { action: 'forward' }, 'polite'),
    T('Dreh dich nach links.', { action: 'turn', sign: 1 }, 'order'),
    T('Halt an!', { action: 'stop' }, 'order'),
    T('Schalte deine LEDs rot ein.', { action: 'leds', on: true, color: 'red' }, 'order'),
    T('Kannst du deine LEDs einschalten?', { action: 'leds', on: true }, 'polite'),
    T('Schalte deine LEDs aus.', { action: 'leds', on: false }, 'order'),
    T('Wie heißt du?', { action: 'none' }, 'talk'),
    T('Fahr fünf Zentimeter rückwärts.', { action: 'backward', cm: 5 }, 'order'),
  ],
  it: [
    T('Avanza di dieci centimetri.', { action: 'forward', cm: 10 }, 'order'),
    T('Puoi andare avanti?', { action: 'forward' }, 'polite'),
    T('Gira a sinistra.', { action: 'turn', sign: 1 }, 'order'),
    T('Fermati!', { action: 'stop' }, 'order'),
    T('Accendi i tuoi LED di rosso.', { action: 'leds', on: true, color: 'red' }, 'order'),
    T('Puoi accendere i tuoi LED?', { action: 'leds', on: true }, 'polite'),
    T('Spegni i tuoi LED.', { action: 'leds', on: false }, 'order'),
    T('Come ti chiami?', { action: 'none' }, 'talk'),
    T('Vai indietro di cinque centimetri.', { action: 'backward', cm: 5 }, 'order'),
  ],
};
