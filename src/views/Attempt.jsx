// One attempt, kept in the stack: a line with its result, its graph, and when it is open the whole analysis (chain, operation, table), which
// can be replayed. It keeps its own place: what happens after it does not move it.
import { useEffect, useRef, useState } from 'react';
import { nextStep } from '../assistant.js';
import { opOf, placeName, stationOfSpan } from '../ops.js';
import { keyOf, partsOf, totalOf, amount, rounded, avoidingTime } from '../work.js';
import { durationMs, workedMs } from '../trace.js';
import { size } from '../team.js';
import { Icon, seconds } from '../ui/common.jsx';
import NoRobot, { notRun, Stopped } from '../ui/NoRobot.jsx';
import { t, m, now, num, several, locale } from '../i18n.js';
import { rich } from '../ui/common.jsx';
import Card from './Card.jsx';
import Graph from './Graph.jsx';

const running = (span) => span.status === 'running';
const nf = (n) => num(n, { digits: 1 });

// the operation to show when the card follows what happens
function liveSpan(spans, pending) {
  const waiting = pending && spans.find((x) => x.id === pending.id);
  if (waiting) return waiting;
  const busy = spans.filter(running);
  return busy.filter((x) => x.name !== 'say-thinking').at(-1) ?? busy.at(-1) ?? spans.at(-1) ?? null;
}

export function outcomeOf(sentence, item) {
  const type = sentence.decision?.type;
  if (type === 'ignore') return ['off', t('ignoré')];
  if (type === 'busy') return ['off', t('non traité (occupé)')];
  if (type === 'name-only') return ['off', t('mot-clé seul')];
  if (type === 'error' || item?.error) return ['bad', t('erreur')];
  const kind = item?.result?.kind;
  if (notRun(item)) return ['bad', t('non exécuté : pas de robot')];
  if (kind === 'program') return ['good', t('programme')];
  if (kind === 'answer') return ['good', t('réponse')];
  if (kind === 'refused') return ['bad', t('refusé')];
  return ['busy', t('en cours')];
}

// why an order went no further than its name check, or broke on the way (null = it did not)
function stopReason(sentence, item) {
  const d = sentence.decision;
  if (d?.type === 'busy') return t('Un autre ordre était encore en cours. Attends la fin, puis redis celui-ci.');
  if (d?.type === 'error') return now(d.text);
  return item?.error ?? null;
}

const tokens = (n) => t(several(n) ? m('{n} tokens') : m('{n} token'), { n });

// what an operation gave, in a few words
function preview(span) {
  if (span.status !== 'done') return span.status === 'error' ? t('erreur') : '';
  const o = span.outputs ?? {};
  switch (keyOf(span)) {
    case 'ears/capture': return t('{n} mesures', { n: nf((o.seconds ?? 0) * 16000) });
    case 'ears/cut': return t('1 segment');
    case 'reader/read': return o.text ? t('« {text} »', { text: o.text }) : t('aucun texte');
    case 'name/check': return o.type === 'command' ? t('détecté') : o.type === 'name-only' ? t('seul') : t('absent');
    case 'brain/write': return o.tokens > 0 ? tokens(o.tokens) : t('rien : une question');
    case 'brain/answer': return o.tokens != null ? tokens(o.tokens) : t('écrite');
    case 'checker/check': return !o.ok ? t('refusé') : o.empty ? t('pas de code') : t('autorisé ✓');
    case 'mouth/voice': return t('{n} s de son', { n: nf(o.seconds ?? 0) });
    case 'mouth/mp3': return size(o.bytes);
    case 'body/send': case 'body/upload': return o.bytes ? size(o.bytes) : t('reçu');
    case 'body/run': return t('fait');
    case 'body/play': return t('son joué');
    default: return t('son stocké');
  }
}

// started before the one before it was over
const together = (before, span) => before.start != null && span.start != null && span.start < (before.end ?? Infinity) - 5;

// The operations of one attempt, one box each, in the order they started: to be read from left to right. The first `lit` of them are shown
// as done (all of them, except while going through the attempt in order).
export function Chain({ spans, lit = spans.length, current, onPick }) {
  return (
    <ol className="chain">
      {spans.map((span, i) => {
        const st = stationOfSpan(span);
        const [title, , name] = opOf(span);
        const speaker = span.device === 'speaker';
        const same = i > 0 && together(spans[i - 1], span);
        return (
          <li key={span.id} className={`op ${i < lit ? span.status : 'idle'} ${current?.id === span.id ? 'current' : ''}`} style={{ '--c': st.colour }}>
            {i > 0 && <span className="then" aria-hidden="true">{same ? '∥' : '›'}</span>}
            <button type="button" onClick={() => onPick(span.id)} title={same ? t('{title} (en même temps que la précédente)', { title }) : title}>
              <span className="badge">{span.number}</span>
              <span className="bubble-icon"><Icon name={speaker ? 'tts' : st.id} size={24} /></span>
              <b>{name}</b>
              <small>{speaker ? t('ordinateur') : t(st.tech)}</small>
              <span className="preview">{i < lit ? preview(span) : ''}</span>
              <span className="took">{i >= lit ? '' : span.status === 'done' ? seconds(durationMs(span)) : span.status === 'running' ? '…' : span.status === 'waiting' ? t('en attente') : ''}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Table({ spans, current, onPick }) {
  return (
    <table className="optable">
      <thead><tr><th>#</th><th>{t('opération')}</th><th>{t('où')}</th><th>{t('durée')}</th><th>{t('calculs')}</th><th title={t('le temps qu’il faudrait au Thymio qui évite les obstacles pour faire autant de calculs')}>{t('évitement d’obstacles')}</th><th>{t('calculs par seconde, en moyenne')}</th></tr></thead>
      <tbody>
        {spans.map((span) => {
          const parts = span.status === 'done' ? partsOf(span) : [];
          const calc = totalOf(parts);
          const power = calc > 0 && durationMs(span) > 0 ? calc / (durationMs(span) / 1000) : null;     // (the average, so that time x this = the calculations)
          return (
            <tr key={span.id} className={current?.id === span.id ? 'current' : ''} onClick={() => onPick(span.id)}>
              <td style={{ '--c': stationOfSpan(span).colour }}><b>{span.number}</b></td>
              <td><button type="button">{opOf(span)[0]}</button></td>
              <td>{placeName(span)}</td>
              <td>{span.status === 'done' ? seconds(durationMs(span)) : '…'}</td>
              <td>{calc > 0 ? rounded(calc) : '—'}</td>
              <td>{calc > 0 ? avoidingTime(calc) : '—'}</td>
              <td>{power ? rounded(power) : '—'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function Attempt({ s, sentence, item, open, onToggle, onTouch, scale, enlarge }) {
  const [cursor, setCursor] = useState(null);                 // the operation looked at (null = follow what happens)
  const [playing, setPlaying] = useState(false);
  const [walking, setWalking] = useState(false);              // going through it in order (replay, arrows)
  const every = sentence.spans;
  const at = cursor == null ? -1 : every.findIndex((x) => x.id === cursor);
  // while going through it in order the chain lights up as far as that operation; a box that is clicked leaves the whole chain lit
  const lit = walking && at >= 0 ? at + 1 : every.length;
  const current = at >= 0 ? every[at] : liveSpan(every, s.step.pending);
  const finished = sentence.endedAt != null;
  const here = at >= 0 ? at : every.length - 1;
  const [tone, outcome] = outcomeOf(sentence, item);
  const total = every.filter((x) => x.status === 'done').reduce((n, x) => n + totalOf(partsOf(x)), 0);
  const clock = performance.now();                            // (`now` is the translation of a kept message)
  const card = useRef(null);
  const show = () => requestAnimationFrame(() => card.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));     // what was asked is on the screen

  useEffect(() => {                                           // replay: one operation after the other, the long ones longer
    if (!playing || at < 0) return undefined;
    const timer = setTimeout(() => {
      if (at + 1 < every.length) setCursor(every[at + 1].id);
      else setPlaying(false);
    }, Math.min(4000, Math.max(1400, durationMs(every[at]) ?? 0)));
    return () => clearTimeout(timer);
  }, [playing, at, every]);

  const go = (i) => { const x = every[Math.max(0, Math.min(every.length - 1, i))]; if (x) { setCursor(x.id); setWalking(true); } };
  const pick = (id) => { onTouch(); setPlaying(false); setWalking(false); setCursor(id); show(); };
  const replay = () => {
    onTouch();
    if (playing) return setPlaying(false);
    setWalking(true);
    if (at < 0 || at === every.length - 1) go(0);
    setPlaying(true);
  };

  return (
    <article id={`attempt-${sentence.id}`} className={`attempt ${open ? 'open' : ''}`}>
      <button type="button" className="attempt-head" onClick={onToggle} aria-expanded={open}>
        <span className="chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
        <span className="when">{item ? new Date(item.at).toLocaleTimeString(locale()) : t('maintenant')}</span>
        <span className="quote">{sentence.label ? t('« {text} »', { text: sentence.label }) : t('traitement en cours…')}</span>
        <span className={`outcome ${tone}`}>{outcome}</span>
        <span className="totals">{seconds(workedMs(sentence))}{total > 0 ? ` · ${amount(total)}` : ''}</span>
      </button>
      {!open && <Graph sentence={sentence} scale={scale} compact enlarge={enlarge} now={clock} onPick={(id) => { onToggle(); pick(id); }} />}
      {open && (
        <div className="attempt-body">
          {notRun(item) && <NoRobot robot={s.robot} />}
          {stopReason(sentence, item) && <Stopped reason={stopReason(sentence, item)} robot={s.robot} />}
          <div className="replay" role="group" aria-label={t('Revoir cette tentative')}>
            {s.step.pending?.sentence === sentence.id && <button type="button" className="btn primary" onClick={() => { setCursor(null); nextStep(); }}><Icon name="play" size={16} />{t('Suivant')}</button>}
            {finished && (
              <>
                <button type="button" className="icon-btn" onClick={() => { onTouch(); setPlaying(false); go(here - 1); }} disabled={here <= 0} aria-label={t('Étape précédente')}><Icon name="prev" size={18} /></button>
                <button type="button" className="btn" onClick={replay}><Icon name={playing ? 'pause' : 'play'} size={16} />{playing ? t('Pause') : t('Rejouer')}</button>
                <button type="button" className="icon-btn" onClick={() => { onTouch(); setPlaying(false); go(here + 1); }} disabled={here >= every.length - 1} aria-label={t('Étape suivante')}><Icon name="next" size={18} /></button>
              </>
            )}
            {at >= 0 && <span className="muted small">{t('étape {i} sur {n}', { i: at + 1, n: every.length })}</span>}
          </div>
          {finished && total > 0 && <p className="byhand">{rich(t('Pour cette phrase : environ **{calc}**. Un Thymio qui évite les obstacles en fait 400 par seconde : il devrait les éviter pendant **{time}** pour en faire autant.', { calc: amount(total), time: avoidingTime(total) }))}</p>}
          <Chain spans={every} lit={lit} current={current} onPick={pick} />
          {!notRun(item) && item?.result?.notes?.map(now).map((note) => <p key={note} className="muted small">{note}</p>)}          {/* (without a robot the box above says it) */}
          <div ref={card}>{current && <Card s={s} span={current} spans={every} />}</div>
          <Graph sentence={sentence} scale={scale} current={current} onPick={pick} enlarge={enlarge} now={clock} />
          <Table spans={every} current={current} onPick={pick} />
        </div>
      )}
    </article>
  );
}
