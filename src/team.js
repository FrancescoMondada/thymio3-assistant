// The texts of "models and memory": technical names, French first, explained for a pupil (to be corrected), and the way numbers are written.
import { t, m, num, several } from './i18n.js';

const fr = (n, digits = 0) => num(n, { digits });

export function size(bytes) {
  if (bytes == null) return '?';
  if (bytes < 1000) return t('{n} octets', { n: fr(bytes) });
  if (bytes < 1e6) return t('{n} Ko', { n: fr(bytes / 1e3) });
  if (bytes < 1e9) return t('{n} Mo', { n: fr(bytes / 1e6, bytes < 1e7 ? 1 : 0) });
  return t('{n} Go', { n: fr(bytes / 1e9, 1) });
}
export function duration(ms) {
  if (ms == null) return '';
  if (ms < 950) return `${fr(ms / 1000, 1)} s`;
  if (ms < 60000) return `${fr(ms / 1000, ms < 10000 ? 1 : 0)} s`;
  return `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`;
}
export function count(n) {
  if (n >= 1e9) return t(several(n / 1e9) ? m('{n} milliards') : m('{n} milliard'), { n: fr(n / 1e9, n >= 1e11 ? 0 : 1) });
  if (n >= 1e6) return t(several(n / 1e6) ? m('{n} millions') : m('{n} million'), { n: fr(n / 1e6, n < 1e7 ? 1 : 0) });
  return fr(n);
}

export const COLOURS = { ears: '#8b5cf6', stt: '#2f6fed', llm: '#d6457f', tts: '#1b8a5a', tools: '#9aa4b8', other: '#c4c9d4', robot: '#b7791f' };
export const NAMES = { ears: 'VAD', stt: 'STT', llm: 'LLM', tts: 'TTS', tools: m('outils de calcul'), other: m('divers'), robot: 'Robot' };

// numbers of weights published by their makers (the Brain's own file is counted when it is on the disk)
export const PUBLISHED_WEIGHTS = { 'whisper-tiny': 37.8e6, 'whisper-base': 72.6e6, 'whisper-small': 242e6, 'Qwen2.5-Coder-0.5B-Instruct': 494e6, 'Qwen2.5-Coder-1.5B-Instruct': 1.54e9 };

export const TEAM = {
  ears: {
    name: m('Détection de voix (VAD)'), what: 'Silero VAD v5',
    role: m("Un petit réseau de neurones estime, pour chaque fenêtre de son, la probabilité qu'il s'agisse de parole, et découpe le signal en segments. Il ne reconnaît aucun mot."),
    know: m('Il analyse le son par fenêtres de 32 millisecondes : environ 31 fois par seconde.'),
  },
  stt: {
    name: m('Reconnaissance vocale (STT)'), what: m('Whisper, de la parole vers le texte'),
    role: m('Un réseau de neurones convertit un segment audio en texte. Il connaît des dizaines de langues.'),
    know: m('Il travaille toujours sur 30 secondes de son : un segment court est complété avec du silence.'),
  },
  llm: {
    name: m('Modèle de langage (LLM)'), what: m('Qwen2.5, avec WebLLM'),
    role: m('Il lit un texte découpé en tokens et prédit le token suivant, un à un : un programme pour un ordre, une phrase pour une question.'),
    know: null,                                        // (written from the size of the model, see Memory.jsx)
  },
  tts: {
    name: m('Synthèse vocale (TTS)'), what: m('Piper, du texte vers la voix'),
    role: m("Un réseau de neurones génère la forme d'onde d'une voix à partir d'un texte."),
    know: m("Il ne rejoue pas des enregistrements : il calcule le son de chaque phrase, même d'une phrase que personne n'a jamais dite."),
  },
  robot: {
    name: m('Robot Thymio 3'), what: 'MicroPython',
    role: m('Il reçoit par Bluetooth les fichiers audio et les programmes, et les exécute : moteurs, LED, capteurs, haut-parleur.'),
    know: m("Un son est envoyé par Bluetooth à environ 4000 octets par seconde : c'est pour cela qu'il est compressé."),
  },
};
