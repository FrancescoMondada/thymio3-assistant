// The modules and the operations of the processing chain: technical names, explained for a pupil of about 10 to 14 (French first, to be
// corrected). The trace keeps its own short names (station/name, see engine.js and chain.js); this file says how they are shown.
import { keyOf } from './work.js';
import { t, m } from './i18n.js';

export const STATIONS = [
  { id: 'mic', name: m('Microphone'), tech: '16 kHz, mono', spans: ['ears/capture'], colour: '#64748b', role: m('Le microphone mesure la pression de l’air 16 000 fois par seconde : le son devient une suite de nombres.') },
  { id: 'vad', name: m('Détection de voix'), tech: 'VAD · Silero', spans: ['ears/cut'], colour: '#7c5ce0', role: m('Un petit réseau de neurones estime, toutes les 32 ms, la probabilité qu’il s’agisse de parole, et découpe le signal en segments.') },
  { id: 'stt', name: m('Transcription'), tech: 'STT · Whisper', spans: ['reader/read'], colour: '#2f6fed', role: m('Un réseau de neurones convertit un segment audio en texte.') },
  { id: 'wake', name: m('Mot-clé'), tech: m('« Thymio »'), spans: ['name/check'], colour: '#0e8f9b', role: m('Une comparaison de texte : la phrase commence-t-elle par le mot-clé ?') },
  { id: 'llm', name: m('Modèle de langage'), tech: 'LLM · Qwen2.5', spans: ['brain/write', 'brain/answer'], colour: '#c2417a', role: m('Il lit un texte découpé en tokens et prédit le token suivant, un à un : ici un programme ou une réponse.') },
  { id: 'code', name: m('Vérification'), tech: m('liste blanche'), spans: ['checker/check'], colour: '#c2650f', role: m('Le programme est analysé avant d’être exécuté : seules les instructions autorisées passent.') },
  { id: 'tts', name: m('Synthèse vocale'), tech: 'TTS · Piper', spans: ['mouth/voice'], colour: '#15803d', role: m('Un réseau de neurones génère la forme d’onde d’une voix à partir d’un texte.') },
  { id: 'mp3', name: m('Encodage'), tech: 'MP3', spans: ['mouth/mp3'], colour: '#5c7c12', role: m('Le signal audio est compressé pour réduire le nombre d’octets à transmettre.') },
  { id: 'ble', name: m('Transmission'), tech: 'Bluetooth LE', spans: ['body/send', 'body/upload'], colour: '#0369a1', role: m('Le programme ou le fichier audio est envoyé au robot sans fil.') },
  { id: 'robot', name: m('Robot'), tech: 'Thymio 3', spans: ['body/run', 'body/play', 'body/say-thinking', 'body/say-sorry'], colour: '#a16207', role: m('Le robot exécute le programme ou joue le son : moteurs, LED, capteurs, haut-parleur.') },
];
export const stationOfSpan = (span) => STATIONS.find((st) => st.spans.includes(keyOf(span))) ?? STATIONS.at(-1);

// by span: "station/name" -> [title, what it does, the name on its box]
export const OPS = {
  'ears/capture': [m('Capture audio'), m('Le microphone transforme le son en nombres. Le navigateur les prépare : 16 000 échantillons par seconde, écho et bruit réduits, volume ajusté.'), m('Capture')],
  'ears/cut': [m('Découpage par détection de voix'), m('Pendant la capture, un petit réseau de neurones estime toutes les 32 ms s’il s’agit de parole. Le segment commence quand la probabilité monte, et se termine après un silence.'), m('Découpage')],
  'reader/read': [m('Transcription'), m('Le segment audio est converti en spectrogramme (toujours sur une fenêtre de 30 s), encodé, puis le texte est généré token par token.'), m('Transcription')],
  'name/check': [m('Détection du mot-clé'), m('Une comparaison de texte, sans réseau de neurones : la phrase commence-t-elle par « Thymio » ?'), m('Mot-clé')],
  'brain/write': [m('Génération de code'), m('Le modèle de langage lit le prompt (consignes, exemples, ta phrase), puis génère un programme token par token. Un programme vide signifie que la phrase est une question.'), m('Code')],
  'brain/answer': [m('Génération de la réponse'), m('La phrase est une question : le modèle de langage génère une réponse, token par token.'), m('Réponse')],
  'checker/check': [m('Vérification du code'), m('Le modèle peut se tromper. Le programme est analysé avant exécution : chaque instruction doit figurer dans la liste autorisée.'), m('Vérification')],
  'mouth/voice': [m('Synthèse vocale'), m('La forme d’onde de la phrase est générée : ce n’est pas un enregistrement, ce son n’existait pas avant.'), m('Synthèse')],
  'mouth/mp3': [m('Encodage MP3'), m('Le signal est compressé en MP3, pour passer plus vite par Bluetooth.'), m('Encodage')],
  'body/send': [m('Transmission du son'), m('Le fichier audio est envoyé au robot par Bluetooth Low Energy.'), m('Envoi du son')],
  'body/upload': [m('Transmission du programme'), m('Le programme est envoyé au robot par Bluetooth Low Energy, puis démarré.'), m('Envoi du programme')],
  'body/play': [m('Lecture audio'), m('La réponse est jouée par le haut-parleur.'), m('Lecture')],
  'body/run': [m('Exécution du programme'), m('Le robot exécute le programme MicroPython : moteurs, LED et capteurs travaillent.'), m('Exécution')],
  'body/say-thinking': [m('Message « Je réfléchis »'), m('Un son déjà stocké dans le robot, joué pendant que le modèle de langage calcule.'), m('Je réfléchis')],
  'body/say-sorry': [m('Message « Je ne sais pas faire ça »'), m('Le programme a été refusé : le robot le dit, et ne fait rien d’autre.'), m('Je ne sais pas')],
};
// -> [title, what it does, the name on its box], in the language of the page
export const opOf = (span) => (OPS[keyOf(span)] ?? [span.name, '', span.name]).map((x) => t(x));

// where an operation runs: the lanes of the graph. `computes`: the thickness of its line is a computing power
export const LANES = [
  { id: 'mic', name: m('Microphone'), computes: true },
  { id: 'cpu', name: m('Processeur (CPU)'), computes: true },
  { id: 'gpu', name: m('Puce graphique (GPU)'), computes: true },
  { id: 'bluetooth', name: m('Bluetooth'), computes: false },
  { id: 'robot', name: m('Robot / haut-parleur'), computes: false },
];
export const laneOf = (span) => (span.device === 'mic' ? 'mic' : span.device === 'webgpu' ? 'gpu' : span.device === 'bluetooth' ? 'bluetooth' : span.device === 'robot' || span.device === 'speaker' ? 'robot' : 'cpu');
export const placeName = (span) => t({ mic: m('microphone et navigateur'), gpu: m('puce graphique (GPU)'), cpu: m('processeur (CPU)'), bluetooth: m('liaison Bluetooth'), robot: span.device === 'speaker' ? m('haut-parleur de l’ordinateur') : m('robot') }[laneOf(span)]);
