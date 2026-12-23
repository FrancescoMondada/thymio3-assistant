// The one control of both modes: the round button (start / listen / stop), what the assistant is doing, and the typed sentence.
// In the transparent mode the words are technical, and the signal of the microphone is drawn as it comes.
import { useEffect, useState } from 'react';
import { start, sayTyped, stopTheRobot, missingBytes } from '../assistant.js';
import { size } from '../team.js';
import { Icon } from './common.jsx';

const PHASES = {
  reading: ['Je lis ce que tu as dit…', 'Transcription (STT)…'],
  thinking: ['Je réfléchis…', 'Modèle de langage (LLM)…'],
  writing: ['Je réfléchis…', 'Génération du code (LLM)…'],
  checking: ['Je vérifie…', 'Vérification du code…'],
  answering: ['Je cherche une réponse…', 'Génération de la réponse (LLM)…'],
  voice: ['Je prépare ma voix…', 'Synthèse vocale (TTS)…'],
  speaking: ['Je parle…', 'Lecture audio…'],
  acting: ['Je le fais !', 'Exécution sur le robot…'],
};
const PARTS = { stt: 'reconnaissance vocale', llm: 'modèle de langage', tts: 'synthèse vocale' };

export function talkState(s, technical = false) {
  const say = (friendly, plain) => (technical ? plain : friendly);
  const loading = ['stt', 'llm', 'tts'].find((k) => s.models[k].status === 'loading');
  const failed = ['stt', 'llm', 'tts'].find((k) => s.models[k].status === 'error');
  const ready = ['stt', 'llm', 'tts'].every((k) => s.models[k].status === 'ready');
  const listening = s.ears.status === 'on';
  if (loading) {
    const done = ['stt', 'llm', 'tts'].filter((k) => s.models[k].status === 'ready').length;
    const progress = (done + s.models[loading].progress) / 3;
    return { kind: 'loading', progress, title: say('Je me réveille…', `Chargement : ${PARTS[loading]}…`), sub: `${Math.round(progress * 100)} %` };
  }
  if (s.step.pending) return { kind: 'paused', title: 'En pause', sub: 'Appuie sur « Suivant » (ou la barre d’espace).' };
  if (s.phase) return { kind: 'work', title: PHASES[s.phase]?.[technical ? 1 : 0] ?? '…', sub: s.phase === 'acting' ? 'Le bouton du milieu du robot l’arrête aussi.' : '' };
  if (s.ears.status === 'loading') return { kind: 'loading', progress: 1, title: say('J’ouvre le micro…', 'Ouverture du microphone…'), sub: '' };
  if (failed) return { kind: 'error', title: 'Quelque chose n’a pas marché', sub: s.models[failed].error };
  if (s.ears.status === 'error') return { kind: 'error', title: say('Je n’entends pas', 'Problème de microphone'), sub: s.ears.error };
  if (!listening) {
    if (ready) return { kind: 'ready', title: say('Je n’écoute pas', 'Microphone fermé'), sub: say('Appuie sur le micro.', 'Appuie sur le bouton rond pour écouter.') };
    const missing = missingBytes(s);
    return { kind: 'start', title: say('Appuie pour me réveiller', 'Appuie sur le micro pour démarrer'), sub: missing ? `La première fois, il faut télécharger ≈ ${size(missing)}.` : say('Mes modèles sont déjà sur cet ordinateur.', 'Les modèles sont déjà sur le disque.') };
  }
  if (s.meter.speaking) return { kind: 'hear', title: say('J’écoute…', 'Voix détectée'), sub: '' };
  if (s.called) return { kind: 'hear', title: say('Oui ?', 'Mot-clé reçu'), sub: 'Dis maintenant un ordre ou une question.' };
  return { kind: 'wait', title: say('Dis « Thymio… »', 'En écoute'), sub: say('Puis un ordre ou une question, en une seule phrase.', 'Mot-clé attendu : « Thymio ».') };
}

// the last seconds of a signal, between 0 and 1, as a line
function Signal({ value, label, threshold }) {
  const [values, setValues] = useState(() => Array(90).fill(0));
  useEffect(() => {
    const t = setInterval(() => setValues((v) => [...v.slice(1), value.current]), 70);
    return () => clearInterval(t);
  }, [value]);
  return (
    <figure className="signal">
      <svg viewBox="0 0 89 40" preserveAspectRatio="none" aria-hidden="true">
        {threshold != null && <line x1="0" x2="89" y1={39 - threshold * 38} y2={39 - threshold * 38} className="threshold" />}
        <polyline points={values.map((v, i) => `${i},${39 - Math.min(1, v) * 38}`).join(' ')} />
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

function Signals({ s }) {
  const [level] = useState({ current: 0 });
  const [speech] = useState({ current: 0 });
  level.current = s.ears.status === 'on' ? Math.min(1, s.meter.rms * 6) : 0;
  speech.current = s.ears.status === 'on' ? s.meter.speech : 0;
  return (
    <div className="signals">
      <Signal value={level} label="niveau sonore (microphone)" />
      <Signal value={speech} label="probabilité de parole (VAD)" threshold={s.settings.positiveSpeechThreshold} />
    </div>
  );
}

export default function Talk({ s, compact = false }) {
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const t = talkState(s, compact);
  const listening = s.ears.status === 'on';
  const busy = t.kind === 'loading';
  const ready = ['stt', 'llm', 'tts'].every((k) => s.models[k].status === 'ready');
  const level = listening ? Math.min(1, s.meter.rms * 6) : 0;
  const send = (e) => {
    e.preventDefault();
    if (typed.trim()) sayTyped(`Thymio, ${typed.trim()}`);
    setTyped('');
  };
  return (
    <div className={`talk ${compact ? 'compact' : ''} is-${t.kind}`}>
      <button type="button" className="orb" onClick={start} disabled={busy} style={{ '--level': level, '--progress': t.progress ?? 0 }}
        aria-label={listening ? 'Arrêter d’écouter' : ready ? 'Écouter' : 'Démarrer'} title={listening ? 'Arrêter d’écouter' : ready ? 'Écouter' : 'Démarrer'}>
        <span className="halo" />
        <span className="disc"><Icon name="mic" size={compact ? 26 : 56} /></span>
      </button>
      <div className="talk-text" role="status">
        <div className="talk-title">{t.title}</div>
        {t.sub && <div className="talk-sub">{t.sub}</div>}
        <div className="talk-actions">
          {(s.phase === 'acting' || s.phase === 'speaking') && s.robot.status === 'on' && <button type="button" className="btn stop" onClick={stopTheRobot}><Icon name="stop" size={16} />Stop</button>}
          {listening && <span className="mic-on">micro ouvert · touche pour arrêter</span>}
          {ready && !typing && <button type="button" className="btn quiet" onClick={() => setTyping(true)}><Icon name="keyboard" size={16} />Écrire</button>}
          {typing && (
            <form className="typed" onSubmit={send}>
              <label>Thymio, <input type="text" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="avance de dix centimètres" /></label>
              <button type="submit" className="btn" disabled={!typed.trim()}>Envoyer</button>
              <button type="button" className="btn quiet" onClick={() => setTyping(false)} aria-label="Fermer"><Icon name="close" size={16} /></button>
            </form>
          )}
        </div>
      </div>
      {compact && <Signals s={s} />}
    </div>
  );
}
