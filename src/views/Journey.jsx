// Transparent mode, first picture: the analysis of the processing. The last attempts are stacked, newest first; a new one opens by itself,
// and the one being looked at stays open: each can be read and replayed, whatever happens after it. What was not for the robot (noise, talk without the keyword) is shown too, unless unticked.
import { useEffect, useRef, useState } from 'react';
import { trace, setStepMode, nextStep, clearHistory } from '../assistant.js';
import { isAttempt } from '../trace.js';
import { perSecond } from '../work.js';
import { Icon } from '../ui/common.jsx';
import Phrases from '../ui/Phrases.jsx';
import Safe from '../ui/Safe.jsx';
import Attempt, { Chain } from './Attempt.jsx';
import { scaleOf } from './Graph.jsx';
import { t, several } from '../i18n.js';
import { rich } from '../ui/common.jsx';

// what an order usually goes through, shown before the first attempt
const EXAMPLE = [['ears', 'capture'], ['ears', 'cut'], ['reader', 'read'], ['name', 'check'], ['body', 'say-thinking'], ['brain', 'write'], ['checker', 'check'], ['body', 'upload'], ['body', 'run']]
  .map(([station, name], i) => ({ id: i + 1, number: i + 1, station, name, status: 'idle', start: null, end: null }));

export default function Journey({ s }) {
  const [kept, setKept] = useState(null);                     // the attempt the user opened or touched: it stays open whatever arrives
  const [closed, setClosed] = useState(null);                 // the newest one, when the user closed it
  const [others, setOthers] = useState(true);              // the ignored segments are shown from the start
  const [enlarge, setEnlarge] = useState(false);
  const [, setClock] = useState(0);
  const all = trace.sentences.filter((x) => x.spans.length);
  const items = new Map(s.sentences.map((x) => [x.id, x]));
  // a sentence whose words are not known yet joins the stack only step by step (else noise would make it flicker)
  const shown = all.filter((x) => (x.decision ? isAttempt(x) || others : s.step.on)).reverse();
  const ignored = all.filter((x) => x.decision && !isAttempt(x)).length;
  const newest = shown.find((x) => !x.decision || isAttempt(x))?.id ?? null;
  const isOpen = (id) => id === s.step.pending?.sentence || id === kept || (id === newest && id !== closed);
  const toggle = (id) => {
    if (isOpen(id)) {
      if (id === kept) setKept(null);
      if (id === newest) setClosed(id);
    } else if (id === newest) setClosed(null);
    else setKept(id);
  };
  const scale = scaleOf(shown, performance.now());

  const seen = useRef(newest);
  useEffect(() => {                                           // a new order or question: it is on the screen, with its chain
    const fresh = newest != null && newest > (seen.current ?? 0);
    seen.current = newest;
    if (!fresh) return undefined;
    // (a moment later: when the browser has first kept the old view in place, else that would stop the scrolling)
    const timer = setTimeout(() => {
      const el = document.getElementById(`attempt-${newest}`);
      const top = el ? el.getBoundingClientRect().top : 0;
      if (el && (top < 0 || top > window.innerHeight * 0.6)) el.scrollIntoView({ block: 'start', behavior: 'instant' });          // (a gentle scroll can be lost on the way)
    }, 150);
    return () => clearTimeout(timer);
  }, [newest]);

  const busy = all.some((x) => x.spans.some((y) => y.status === 'running'));
  useEffect(() => {                                           // the lines of what is running grow
    if (!busy) return undefined;
    const timer = setInterval(() => setClock((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, [busy]);

  return (
    <div className="journey-view">
      <Phrases s={s} />
      <div className="toolbar">
        <div className="seg" role="group" aria-label={t('Vitesse')}>
          <button type="button" className={!s.step.on ? 'on' : ''} aria-pressed={!s.step.on} onClick={() => setStepMode(false)}>{t('En direct')}</button>
          <button type="button" className={s.step.on ? 'on' : ''} aria-pressed={s.step.on} onClick={() => { setStepMode(true); setClosed(null); }}>{t('Pas à pas')}</button>
        </div>
        {s.step.pending && !shown.some((x) => x.id === s.step.pending.sentence) && <button type="button" className="btn primary" onClick={nextStep}><Icon name="play" size={16} />{t('Suivant')}</button>}
        <span className="spacer" />
        {ignored > 0 && <label className="check"><input type="checkbox" checked={others} onChange={(e) => setOthers(e.target.checked)} />{several(ignored) ? t('montrer les {n} segments ignorés', { n: ignored }) : t('montrer le segment ignoré')}</label>}
        {shown.length > 0 && <label className="check"><input type="checkbox" checked={enlarge} onChange={(e) => setEnlarge(e.target.checked)} />{t('grossir les lignes fines')}</label>}
        {all.length > 0 && <button type="button" className="btn quiet" onClick={() => { setKept(null); setClosed(null); clearHistory(); }}>{t('Effacer l’historique')}</button>}
      </div>
      {shown.length === 0 ? (
        <>
          <p className="legend">{t('Exemple : les opérations d’un ordre, de gauche à droite. Les tentatives s’empileront ici, la plus récente en haut.')}</p>
          <Chain spans={EXAMPLE} lit={0} onPick={() => {}} />
        </>
      ) : (
        <>
          <p className="legend">{rich(t('Longueur d’une ligne : le **temps**. Épaisseur : les **calculs par seconde**, estimés (au plus fort ici : {power}). Un calcul = une addition ou une multiplication. Hachuré : transmission ou robot.', { power: scale.power > 1 ? perSecond(scale.power) : '—' }))}</p>
          {shown.map((sentence) => (
            <Safe key={sentence.id}>
              <Attempt s={s} sentence={sentence} item={items.get(sentence.id)} scale={scale} enlarge={enlarge}
                open={isOpen(sentence.id)} onToggle={() => toggle(sentence.id)} onTouch={() => setKept(sentence.id)} />
            </Safe>
          ))}
        </>
      )}
    </div>
  );
}
