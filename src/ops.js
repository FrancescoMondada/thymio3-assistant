// The modules and the operations of the processing chain: technical names, explained for a pupil of about 10 to 14 (French first, to be
// corrected). The trace keeps its own short names (station/name, see engine.js and chain.js); this file says how they are shown.
import { keyOf } from './work.js';

export const STATIONS = [
  { id: 'mic', name: 'Microphone', tech: '16 kHz, mono', spans: ['ears/capture'], colour: '#64748b', role: 'Le microphone mesure la pression de l’air 16 000 fois par seconde : le son devient une suite de nombres.' },
  { id: 'vad', name: 'Détection de voix', tech: 'VAD · Silero', spans: ['ears/cut'], colour: '#7c5ce0', role: 'Un petit réseau de neurones estime, toutes les 32 ms, la probabilité qu’il s’agisse de parole, et découpe le signal en segments.' },
  { id: 'stt', name: 'Transcription', tech: 'STT · Whisper', spans: ['reader/read'], colour: '#2f6fed', role: 'Un réseau de neurones convertit un segment audio en texte.' },
  { id: 'wake', name: 'Mot-clé', tech: '« Thymio »', spans: ['name/check'], colour: '#0e8f9b', role: 'Une comparaison de texte : la phrase commence-t-elle par le mot-clé ?' },
  { id: 'llm', name: 'Modèle de langage', tech: 'LLM · Qwen2.5', spans: ['brain/write', 'brain/answer'], colour: '#c2417a', role: 'Il lit un texte découpé en tokens et prédit le token suivant, un à un : ici un programme ou une réponse.' },
  { id: 'code', name: 'Vérification', tech: 'liste blanche', spans: ['checker/check'], colour: '#c2650f', role: 'Le programme est analysé avant d’être exécuté : seules les instructions autorisées passent.' },
  { id: 'tts', name: 'Synthèse vocale', tech: 'TTS · Piper', spans: ['mouth/voice'], colour: '#15803d', role: 'Un réseau de neurones génère la forme d’onde d’une voix à partir d’un texte.' },
  { id: 'mp3', name: 'Encodage', tech: 'MP3', spans: ['mouth/mp3'], colour: '#5c7c12', role: 'Le signal audio est compressé pour réduire le nombre d’octets à transmettre.' },
  { id: 'ble', name: 'Transmission', tech: 'Bluetooth LE', spans: ['body/send', 'body/upload'], colour: '#0369a1', role: 'Le programme ou le fichier audio est envoyé au robot sans fil.' },
  { id: 'robot', name: 'Robot', tech: 'Thymio 3', spans: ['body/run', 'body/play', 'body/say-thinking', 'body/say-sorry'], colour: '#a16207', role: 'Le robot exécute le programme ou joue le son : moteurs, LED, capteurs, haut-parleur.' },
];
export const stationOfSpan = (span) => STATIONS.find((st) => st.spans.includes(keyOf(span))) ?? STATIONS.at(-1);

// by span: "station/name" -> [title, what it does, the name on its box]
export const OPS = {
  'ears/capture': ['Capture audio', 'Le microphone transforme le son en nombres. Le navigateur les prépare : 16 000 échantillons par seconde, écho et bruit réduits, volume ajusté.', 'Capture'],
  'ears/cut': ['Découpage par détection de voix', 'Pendant la capture, un petit réseau de neurones estime toutes les 32 ms s’il s’agit de parole. Le segment commence quand la probabilité monte, et se termine après un silence.', 'Découpage'],
  'reader/read': ['Transcription', 'Le segment audio est converti en spectrogramme (toujours sur une fenêtre de 30 s), encodé, puis le texte est généré token par token.', 'Transcription'],
  'name/check': ['Détection du mot-clé', 'Une comparaison de texte, sans réseau de neurones : la phrase commence-t-elle par « Thymio » ?', 'Mot-clé'],
  'brain/write': ['Génération de code', 'Le modèle de langage lit le prompt (consignes, exemples, ta phrase), puis génère un programme token par token. Un programme vide signifie que la phrase est une question.', 'Code'],
  'brain/answer': ['Génération de la réponse', 'La phrase est une question : le modèle de langage génère une réponse, token par token.', 'Réponse'],
  'checker/check': ['Vérification du code', 'Le modèle peut se tromper. Le programme est analysé avant exécution : chaque instruction doit figurer dans la liste autorisée.', 'Vérification'],
  'mouth/voice': ['Synthèse vocale', 'La forme d’onde de la phrase est générée : ce n’est pas un enregistrement, ce son n’existait pas avant.', 'Synthèse'],
  'mouth/mp3': ['Encodage MP3', 'Le signal est compressé en MP3, pour passer plus vite par Bluetooth.', 'Encodage'],
  'body/send': ['Transmission du son', 'Le fichier audio est envoyé au robot par Bluetooth Low Energy.', 'Envoi du son'],
  'body/upload': ['Transmission du programme', 'Le programme est envoyé au robot par Bluetooth Low Energy, puis démarré.', 'Envoi du programme'],
  'body/play': ['Lecture audio', 'La réponse est jouée par le haut-parleur.', 'Lecture'],
  'body/run': ['Exécution du programme', 'Le robot exécute le programme MicroPython : moteurs, LED et capteurs travaillent.', 'Exécution'],
  'body/say-thinking': ['Message « Je réfléchis »', 'Un son déjà stocké dans le robot, joué pendant que le modèle de langage calcule.', 'Je réfléchis'],
  'body/say-sorry': ['Message « Je ne sais pas faire ça »', 'Le programme a été refusé : le robot le dit, et ne fait rien d’autre.', 'Je ne sais pas'],
};
export const opOf = (span) => OPS[keyOf(span)] ?? [span.name, '', span.name];

// where an operation runs: the lanes of the graph. `computes`: the thickness of its line is a computing power
export const LANES = [
  { id: 'mic', name: 'Microphone', computes: true },
  { id: 'cpu', name: 'Processeur (CPU)', computes: true },
  { id: 'gpu', name: 'Puce graphique (GPU)', computes: true },
  { id: 'bluetooth', name: 'Bluetooth', computes: false },
  { id: 'robot', name: 'Robot / haut-parleur', computes: false },
];
export const laneOf = (span) => (span.device === 'mic' ? 'mic' : span.device === 'webgpu' ? 'gpu' : span.device === 'bluetooth' ? 'bluetooth' : span.device === 'robot' || span.device === 'speaker' ? 'robot' : 'cpu');
export const placeName = (span) => ({ mic: 'microphone et navigateur', gpu: 'puce graphique (GPU)', cpu: 'processeur (CPU)', bluetooth: 'liaison Bluetooth', robot: span.device === 'speaker' ? 'haut-parleur de l’ordinateur' : 'robot' })[laneOf(span)];
