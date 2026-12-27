// The counter of calculations, a small line at the top of the transparent mode: listening, wrong detections, useful. A touch opens it.
import { trace, resetCounter } from '../assistant.js';
import { addSentence, totals, silenceSeconds, ticking } from '../counter.js';
import { avoidingTime } from '../work.js';

export function lasted(seconds) {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

const KINDS = [['listening', 'écoute'], ['wrong', 'fausses détections'], ['useful', 'utiles']];

export default function Counter({ s }) {
  // what is being handled now counts as soon as one knows whom it was for
  const t = totals(trace.sentences.filter((x) => x.endedAt == null && x.decision).reduce(addSentence, s.counter));
  return (
    <details className="counter">
      <summary title="Calculs depuis l’ouverture de la page">
        <span>Calculs <b>{ticking(t.total)}</b></span>
        <span className="counter-bar" aria-hidden="true">{KINDS.map(([k]) => t[k] > 0 && <i key={k} className={k} style={{ flexGrow: t[k] / t.total }} />)}</span>
        {KINDS.map(([k, label]) => <span key={k}><i className={`key ${k}`} />{label} {ticking(t[k])}</span>)}
        <span className="counter-open" aria-hidden="true">▾</span>
      </summary>
      <div className="counter-more">
        <p><b>Écoute</b> : préparer le son et guetter la voix, tant que le micro est ouvert (ici {lasted(t.seconds)}).</p>
        <p><b>Fausses détections</b> : {t.wrongs} {t.wrongs > 1 ? 'sons lus qui n’étaient' : 'son lu qui n’était'} pas pour Thymio.{t.wrongs > 0 && <> Un seul coûte autant que {lasted(silenceSeconds(t.wrong / t.wrongs))} d’écoute dans le silence.</>}</p>
        <p><b>Utiles</b> : les phrases adressées à Thymio, et les phrases préparées pour le robot.</p>
        <p>En tout, autant que le Thymio évitant les obstacles (400 calculs par seconde) pendant {avoidingTime(t.total)}.</p>
        <button type="button" className="btn" onClick={resetCounter}>Remettre à zéro</button>
      </div>
    </details>
  );
}
