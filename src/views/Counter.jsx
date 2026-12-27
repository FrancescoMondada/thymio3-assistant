// The counter of calculations, a small line at the top of the transparent mode: listening, wrong detections, useful. A touch opens it.
import { trace, resetCounter } from '../assistant.js';
import { addSentence, totals, silenceSeconds, ticking } from '../counter.js';
import { avoidingTime } from '../work.js';
import { t, m, several } from '../i18n.js';
import { rich } from '../ui/common.jsx';

export function lasted(seconds) {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

const KINDS = [['listening', m('écoute')], ['wrong', m('fausses détections')], ['useful', m('utiles')]];

export default function Counter({ s }) {
  // what is being handled now counts as soon as one knows whom it was for
  const sum = totals(trace.sentences.filter((x) => x.endedAt == null && x.decision).reduce(addSentence, s.counter));
  return (
    <details className="counter">
      <summary title={t('Calculs depuis l’ouverture de la page')}>
        <span>{t('Calculs')} <b>{ticking(sum.total)}</b></span>
        <span className="counter-bar" aria-hidden="true">{KINDS.map(([k]) => sum[k] > 0 && <i key={k} className={k} style={{ flexGrow: sum[k] / sum.total }} />)}</span>
        {KINDS.map(([k, label]) => <span key={k}><i className={`key ${k}`} />{t(label)} {ticking(sum[k])}</span>)}
        <span className="counter-open" aria-hidden="true">▾</span>
      </summary>
      <div className="counter-more">
        <p>{rich(t('**Écoute** : préparer le son et guetter la voix, tant que le micro est ouvert (ici {time}).', { time: lasted(sum.seconds) }))}</p>
        <p>{rich(t(several(sum.wrongs) ? m('**Fausses détections** : {n} sons lus qui n’étaient pas pour Thymio.') : m('**Fausses détections** : {n} son lu qui n’était pas pour Thymio.'), { n: sum.wrongs }))}{sum.wrongs > 0 && <> {t('Un seul coûte autant que {time} d’écoute dans le silence.', { time: lasted(silenceSeconds(sum.wrong / sum.wrongs)) })}</>}</p>
        <p>{rich(t('**Utiles** : les phrases adressées à Thymio, et les phrases préparées pour le robot.'))}</p>
        <p>{t('En tout, autant que le Thymio évitant les obstacles (400 calculs par seconde) pendant {time}.', { time: avoidingTime(sum.total) })}</p>
        <button type="button" className="btn" onClick={resetCounter}>{t('Remettre à zéro')}</button>
      </div>
    </details>
  );
}
