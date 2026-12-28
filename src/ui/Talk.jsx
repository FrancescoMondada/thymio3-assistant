// The one control of both modes: the round button (start / listen / stop), what the assistant is doing, and the typed sentence.
// In the transparent mode the words are technical, and the signal of the microphone is drawn as it comes.
import { useEffect, useState } from 'react';
import { start, sayTyped, stopTheRobot, missingBytes } from '../assistant.js';
import { size } from '../team.js';
import { gpuProblem } from '../models.js';
import { t, m, now } from '../i18n.js';
import { Icon } from './common.jsx';

const PHASES = {
  preparing: [m('Une seconde, j’apprends mes phrases…'), m('Envoi des phrases au robot…')],
  reading: [m('Je lis ce que tu as dit…'), m('Transcription (STT)…')],
  thinking: [m('Je réfléchis…'), m('Modèle de langage (LLM)…')],
  writing: [m('Je réfléchis…'), m('Génération du code (LLM)…')],
  checking: [m('Je vérifie…'), m('Vérification du code…')],
  answering: [m('Je cherche une réponse…'), m('Génération de la réponse (LLM)…')],
  voice: [m('Je prépare ma voix…'), m('Synthèse vocale (TTS)…')],
  speaking: [m('Je parle…'), m('Lecture audio…')],
  acting: [m('Je le fais !'), m('Exécution sur le robot…')],
};
const PARTS = { stt: m('reconnaissance vocale'), llm: m('modèle de langage'), tts: m('synthèse vocale') };

export function talkState(s, technical = false) {
  const say = (friendly, plain) => t(technical ? plain : friendly);
  const loading = ['stt', 'llm', 'tts'].find((k) => s.models[k].status === 'loading');
  const failed = ['stt', 'llm', 'tts'].find((k) => s.models[k].status === 'error');
  const ready = ['stt', 'llm', 'tts'].every((k) => s.models[k].status === 'ready');
  const listening = s.ears.status === 'on';
  // said as soon as the page is open: the round button cannot be pressed, nothing is downloaded
  const unfit = s.models.llm.status !== 'ready' && gpuProblem(s.env, s.models.llm.id);
  if (unfit === 'none') {
    return { kind: 'error', blocked: true, title: t('Cet ordinateur ne convient pas'), sub: t('Il faut WebGPU (la puce graphique), que ce navigateur n’offre pas. Essaie avec Chrome à jour sur un ordinateur récent.') };
  }
  if (unfit === 'limited') {
    return { kind: 'error', blocked: true, title: t('Ce navigateur ne convient pas'), sub: t('L’accès à la puce graphique est trop limité ici. Ouvre cette page avec Chrome à jour.') };
  }
  if (loading) {
    const done = ['stt', 'llm', 'tts'].filter((k) => s.models[k].status === 'ready').length;
    const progress = (done + s.models[loading].progress) / 3;
    return { kind: 'loading', progress, title: technical ? t('Chargement : {part}…', { part: t(PARTS[loading]) }) : t('Je me réveille…'), sub: `${Math.round(progress * 100)} %` };
  }
  if (s.step.pending) return { kind: 'paused', title: t('En pause'), sub: t('Appuie sur « Suivant » (ou la barre d’espace).') };
  if (s.phase) return { kind: 'work', title: PHASES[s.phase] ? t(PHASES[s.phase][technical ? 1 : 0]) : '…', sub: s.phase === 'acting' ? t('Le bouton du milieu du robot l’arrête aussi.') : '' };
  if (s.ears.status === 'loading') return { kind: 'loading', progress: 1, title: say(m('J’ouvre le micro…'), m('Ouverture du microphone…')), sub: '' };
  if (failed) return { kind: 'error', title: t('Quelque chose n’a pas marché'), sub: s.models[failed].error };
  if (s.ears.status === 'error') return { kind: 'error', title: say(m('Je n’entends pas'), m('Problème de microphone')), sub: now(s.ears.error) };
  if (!listening) {
    if (ready) return { kind: 'ready', title: say(m('Je n’écoute pas'), m('Microphone fermé')), sub: say(m('Appuie sur le micro.'), m('Appuie sur le bouton rond pour écouter.')) };
    const missing = missingBytes(s);
    return { kind: 'start', title: say(m('Appuie pour me réveiller'), m('Appuie sur le micro pour démarrer')), sub: missing ? t('La première fois, il faut télécharger ≈ {size}.', { size: size(missing) }) : say(m('Mes modèles sont déjà sur cet ordinateur.'), m('Les modèles sont déjà sur le disque.')) };
  }
  if (s.meter.speaking) return { kind: 'hear', title: say(m('J’écoute…'), m('Voix détectée')), sub: '' };
  if (s.called) return { kind: 'hear', title: say(m('Oui ?'), m('Mot-clé reçu')), sub: t('Dis maintenant un ordre ou une question.') };
  return { kind: 'wait', title: say(m('Dis « Thymio… »'), m('En écoute')), sub: say(m('Puis un ordre ou une question, en une seule phrase.'), m('Mot-clé attendu : « Thymio ».')) };
}

// the last seconds of a signal, between 0 and 1, as a line
function Signal({ value, label, threshold }) {
  const [values, setValues] = useState(() => Array(90).fill(0));
  useEffect(() => {
    const timer = setInterval(() => setValues((v) => [...v.slice(1), value.current]), 70);
    return () => clearInterval(timer);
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
      <Signal value={level} label={t('niveau sonore (microphone)')} />
      <Signal value={speech} label={t('probabilité de parole (VAD)')} threshold={s.settings.positiveSpeechThreshold} />
    </div>
  );
}

export default function Talk({ s, compact = false }) {
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const state = talkState(s, compact);
  const listening = s.ears.status === 'on';
  const busy = state.kind === 'loading';
  const ready = ['stt', 'llm', 'tts'].every((k) => s.models[k].status === 'ready');
  const level = listening ? Math.min(1, s.meter.rms * 6) : 0;
  const send = (e) => {
    e.preventDefault();
    if (typed.trim()) sayTyped(`Thymio, ${typed.trim()}`);
    setTyped('');
  };
  return (
    <div className={`talk ${compact ? 'compact' : ''} is-${state.kind}`}>
      <button type="button" className="orb" onClick={start} disabled={busy || state.blocked} style={{ '--level': level, '--progress': state.progress ?? 0 }}
        aria-label={listening ? t('Arrêter d’écouter') : ready ? t('Écouter') : t('Démarrer')} title={listening ? t('Arrêter d’écouter') : ready ? t('Écouter') : t('Démarrer')}>
        <span className="halo" />
        <span className="disc"><Icon name="mic" size={compact ? 26 : 56} /></span>
      </button>
      <div className="talk-text" role="status">
        <div className="talk-title">{state.title}</div>
        {state.sub && <div className="talk-sub">{state.sub}</div>}
        <div className="talk-actions">
          {(s.phase === 'acting' || s.phase === 'speaking') && s.robot.status === 'on' && <button type="button" className="btn stop" onClick={stopTheRobot}><Icon name="stop" size={16} />Stop</button>}
          {listening && <span className="mic-on">{t('micro ouvert · touche pour arrêter')}</span>}
          {ready && !typing && <button type="button" className="btn quiet" onClick={() => setTyping(true)}><Icon name="keyboard" size={16} />{t('Écrire')}</button>}
          {typing && (
            <form className="typed" onSubmit={send}>
              <label>Thymio, <input type="text" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('avance de dix centimètres')} /></label>
              <button type="submit" className="btn" disabled={!typed.trim()}>{t('Envoyer')}</button>
              <button type="button" className="btn quiet" onClick={() => setTyping(false)} aria-label={t('Fermer')}><Icon name="close" size={16} /></button>
            </form>
          )}
        </div>
      </div>
      {compact && <Signals s={s} />}
    </div>
  );
}
