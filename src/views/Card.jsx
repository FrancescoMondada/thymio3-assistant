// One operation of the chain: what it does, what it produced, and its figures.
import { nextStep } from '../assistant.js';
import { opOf, placeName, stationOfSpan } from '../ops.js';
import { keyOf, weightsOf, partsOf, totalOf, powerOf, textTokens, rounded, amount, avoidingTime, whisperCalculations, VAD } from '../work.js';
import { durationMs } from '../trace.js';
import { PHRASES } from '../stored.js';
import { size, count } from '../team.js';
import { Icon, Wave, seconds } from '../ui/common.jsx';
import { t, m, num, several } from '../i18n.js';
import { problemText } from '../problems.js';

const running = (span) => span.status === 'running';
const nf = (n, digits = 0) => num(n, { digits });

// for the header of an operation, next to its time
function calculationsOf(span) {
  const calc = totalOf(partsOf(span));
  if (calc > 0) return amount(calc);
  return ['name/check', 'checker/check'].includes(keyOf(span)) ? t('calculs négligeables') : t('calculs non comptés');
}

const many = (n, one, plural) => [nf(n), several(n) ? t(plural) : t(one)];
const lines = (code) => (code ?? '').split('\n').filter((l) => l.trim()).length;

// -> [[value, what it is]] for one operation
export function figuresOf(span, spans) {
  const o = span.outputs;
  if (!o || span.status !== 'done') return [];
  const took = durationMs(span) ?? 0;
  const weights = weightsOf(span);
  const parts = partsOf(span);
  const calc = totalOf(parts);
  const realTime = (audio) => (took > 0 && audio > 0 ? [`× ${nf((audio * 1000) / took, 1)}`, t('vitesse par rapport à la durée du son')] : null);
  const avoiding = calc > 0 && [avoidingTime(calc), t('d’évitement d’obstacles par le Thymio : autant de calculs')];
  const model = [
    weights && [count(weights), t('poids (nombres) du modèle')],
    calc > 0 && [rounded(calc), t('calculs (estimation)')],
    avoiding,
    parts.length === 1 && powerOf(parts[0]) != null && [rounded(powerOf(parts[0])), t('calculs par seconde, en moyenne')],
  ];
  const NONE = [t('aucun'), t('réseau de neurones : calcul négligeable')];
  const NO_NETWORK = [t('aucun'), t('réseau de neurones : du traitement de signal')];
  const signal = [calc > 0 && [rounded(calc), t('calculs (ordre de grandeur)')], avoiding, calc > 0 && powerOf(parts[0]) != null && [rounded(powerOf(parts[0])), t('calculs par seconde, en moyenne')]];
  let list = [];
  switch (keyOf(span)) {
    case 'ears/capture': list = [
      [`${nf(o.seconds ?? 0, 1)} s`, t('de son capté')], [nf((o.seconds ?? 0) * 16000), t('échantillons (16 000 par seconde)')],
      [size((o.seconds ?? 0) * 16000 * 4), t('en mémoire')], NO_NETWORK, ...signal]; break;
    case 'ears/cut': list = [[`${nf(o.seconds ?? 0, 1)} s`, t('de son dans le segment')], [nf((o.seconds ?? 0) * VAD.framesPerSecond), t('fenêtres de 32 ms analysées')], ...model]; break;
    case 'reader/read': {
      const audio = span.inputs?.seconds ?? 0;
      const two = whisperCalculations(span.model, textTokens(o.text));
      list = [[`${nf(audio, 1)} s`, t('de son, dans une fenêtre de 30 s')], [nf((o.text ?? '').length), t('caractères produits')], [`≈ ${textTokens(o.text)}`, t('tokens (estimation)')], realTime(audio),
        two && [rounded(two.listening), t('calculs pour écouter : toujours 30 s')], two && [rounded(two.writing), t('calculs pour écrire le texte')], ...model];
      break;
    }
    case 'name/check': list = [[nf((span.inputs?.text ?? '').length), t('caractères comparés')], NONE]; break;
    case 'brain/write': case 'brain/answer': {
      const read = parts.find((p) => p.what === 'lecture'), write = parts.find((p) => p.what === 'écriture');
      list = [
        Number.isFinite(o.promptTokens) && [nf(o.promptTokens), t('tokens lus (le prompt)')],
        [nf(o.tokens ?? 0), t('tokens générés')],
        Number.isFinite(o.ttftMs) && [seconds(o.ttftMs), t('avant le premier token')],
        Number.isFinite(o.tokPerS) && [nf(o.tokPerS), t('tokens générés par seconde')],
        weights && [count(weights), t('poids (nombres) du modèle')],
        calc > 0 && [rounded(calc), t('calculs (estimation)')],
        avoiding,
        // two speeds, each with its own time: (speed x time) of the reading + of the writing = the calculations
        calc > 0 && took > 0 && [rounded(calc / (took / 1000)), t('calculs par seconde, en moyenne')],
        read && powerOf(read) != null && [rounded(powerOf(read)), t('calculs par seconde pendant la lecture ({time})', { time: seconds(read.to - read.from) })],
        write && powerOf(write) != null && [rounded(powerOf(write)), t('calculs par seconde pendant la génération ({time})', { time: seconds(write.to - write.from) })],
        weights && Number.isFinite(o.tokPerS) && [`${size((weights * 4.5 * o.tokPerS) / 8)}/s`, t('de poids relus en mémoire en générant')],
      ];
      break;
    }
    case 'checker/check': list = [many(lines(o.code), m('ligne de programme'), m('lignes de programme')), many(o.fixes?.length ?? 0, m('correction automatique'), m('corrections automatiques')), NONE]; break;
    case 'mouth/voice': list = [
      [nf((span.inputs?.text ?? '').length), t('caractères lus')], [`${nf(o.seconds ?? 0, 1)} s`, t('de son produit')], o.rate && [`${nf(o.rate)} Hz`, t('échantillons par seconde')], realTime(o.seconds), ...model]; break;
    case 'mouth/mp3': list = [[size(o.pcmBytes), t('signal brut (entrée)')], [size(o.bytes), t('fichier MP3 (sortie)')], [`× ${nf(o.pcmBytes / o.bytes)}`, t('compression')], ['16 kbit/s', t('débit du MP3')], NO_NETWORK, ...signal]; break;
    case 'body/send': case 'body/upload': list = o.bytes ? [[size(o.bytes), t('envoyés')], [seconds(o.uploadMs), t('de transmission')], [`${size(o.bytes / (o.uploadMs / 1000))}/s`, t('débit Bluetooth')], [t('pas compté'), t('calcul : une radio envoie des octets')]] : []; break;
    case 'body/play': list = [[`${nf(o.seconds ?? (o.playTotalMs ?? took) / 1000, 1)} s`, t('de son joué')]]; break;
    case 'body/run': list = [
      many(lines(spans.find((x) => keyOf(x) === 'checker/check')?.outputs?.code), m('ligne de programme exécutée'), m('lignes de programme exécutées')),
      [t('pas compté'), t('calcul : il se fait dans le robot')]]; break;
    default: list = o.ackMs != null ? [[seconds(o.ackMs), t('pour démarrer')]] : [];
  }
  return list.filter(Boolean);
}

function Llm({ s, span }) {
  const o = span.outputs;
  if (!o) return running(span) ? <div className="pieces live">{s.live || '…'}<span className="caret" /></div> : null;
  if (!o.pieces?.length) return <div className="pieces">{o.raw || <i>{t('aucun token : la phrase n’est pas un ordre')}</i>}</div>;
  return <div className="pieces">{o.pieces.map((p, i) => (p.includes('\n') ? <span key={i} className="line-break"><span className="piece">↵</span></span> : <span key={i} className="piece">{p.replace(/ /g, '·')}</span>))}</div>;
}

const Code = ({ text, ok }) => <ul className="code">{text.split('\n').map((line, i) => <li key={i} className={ok ? 'ok' : ''}><code>{line || ' '}</code></li>)}</ul>;

function Produced({ s, span, spans }) {
  const o = span.outputs;
  const code = spans.find((x) => keyOf(x) === 'checker/check')?.outputs;
  switch (keyOf(span)) {
    case 'ears/capture':
      return o && <Wave values={o.wave} className="big" />;
    case 'ears/cut': {
      const wave = spans.find((x) => keyOf(x) === 'ears/capture')?.outputs?.wave;
      return wave && <Wave values={wave} className="big" />;
    }
    case 'reader/read':
      return (
        <>
          <div className="words">{o ? (o.text ? t('« {text} »', { text: o.text }) : <i>{t('aucun mot reconnu')}</i>) : running(span) ? <span className="dots">…</span> : null}</div>
          {o && <p className="caption">{t('Whisper écoute toujours 30 secondes : un segment plus court est complété par du silence. Un bruit de 2 secondes demande donc presque autant de calculs qu’une phrase de 10 secondes.')}</p>}
        </>
      );
    case 'name/check': {
      const text = span.inputs?.text ?? '';
      const heard = o?.heardName;
      const at = heard ? text.indexOf(heard) : -1;
      return (
        <>
          <div className="words">{t('« ')}{at >= 0 ? <>{text.slice(0, at)}<mark>{heard}</mark>{text.slice(at + heard.length)}</> : text}{t(' »')}</div>
          {o && <p className={`verdict ${o.type === 'command' ? 'yes' : 'no'}`}>{o.type === 'command' ? (o.joined ? t('Mot-clé reçu juste avant.') : t('Mot-clé détecté : la phrase est pour Thymio.')) : o.type === 'name-only' ? t('Mot-clé seul, sans demande.') : t('Pas de mot-clé : la phrase est ignorée.')}</p>}
        </>
      );
    }
    case 'brain/write': case 'brain/answer':
      return <Llm s={s} span={span} />;
    case 'checker/check':
      if (!o) return null;
      if (o.ok && o.empty) return <p className="verdict yes">{t('Aucun programme : la phrase est une question.')}</p>;
      return (
        <>
          <Code text={o.code || o.modelCode || ''} ok={o.ok} />
          {!o.ok && <p className="verdict no">{t('Refusé : {why}', { why: (o.problems ?? []).map(problemText).join(' · ') })}</p>}
          {o.ok && <p className="verdict yes">{t('Toutes les instructions sont autorisées.')}</p>}
          {o.fixes?.length > 0 && <p className="caption">{t('Correction automatique : {list}', { list: o.fixes.map((f) => `${f.from} → ${f.to}`).join(', ') })}</p>}
          {o.watched && <p className="caption">{t('La phrase contient « si » ou « quand » : le programme surveille le capteur au lieu de le lire une seule fois.')}</p>}
        </>
      );
    case 'mouth/voice':
      return (<><div className="words small">{t('« {text} »', { text: span.inputs?.text })}</div>{o ? <Wave values={o.wave} className="big" /> : <p className="caption dots">…</p>}</>);
    case 'mouth/mp3':
      return o && (
        <div className="compare">
          <div><span>{t('signal brut')}</span><i style={{ width: '100%' }} /><b>{size(o.pcmBytes)}</b></div>
          <div><span>MP3</span><i style={{ width: `${Math.max(2, (100 * o.bytes) / o.pcmBytes)}%` }} /><b>{size(o.bytes)}</b></div>
        </div>
      );
    case 'body/send': case 'body/upload':
      return <div className="link"><Icon name="page" size={36} /><span className={running(span) ? 'wire moving' : 'wire'} /><Icon name="robot" size={40} /></div>;
    case 'body/play':
      return <div className="link"><Icon name={span.device === 'speaker' ? 'tts' : 'robot'} size={48} className={running(span) ? 'shake' : ''} /></div>;
    case 'body/run':
      return (
        <>
          {o?.soundExpectedMs && <p className="caption">{t('Le robot dit d’abord « {text} » (un son stocké), puis exécute le programme.', { text: PHRASES[s.lang].ok })}</p>}
          {code?.code && <Code text={code.code} />}
          {running(span) && <div className="link"><Icon name="robot" size={48} className="shake" /></div>}
          {o?.stdout && <p className="caption">{t('Sortie du robot : {text}', { text: o.stdout })}</p>}
        </>
      );
    case 'body/say-thinking': case 'body/say-sorry':
      return (
        <>
          <div className="words small">{t('« {text} »', { text: PHRASES[s.lang][span.name === 'say-sorry' ? 'sorry' : 'think'] })}</div>
          <p className="caption">{t('Ce son a été synthétisé, encodé et envoyé au robot une seule fois, à l’avance : ici le robot ne fait que le rejouer.')}</p>
        </>
      );
    default:
      return null;
  }
}

export default function Card({ s, span, spans }) {
  const [title, what] = opOf(span);
  const st = stationOfSpan(span);
  const waiting = span.status === 'waiting';
  const figures = figuresOf(span, spans);
  return (
    <section className={`opcard ${span.status}`} style={{ '--c': st.colour }}>
      <header>
        <span className="num">{span.number}</span>
        <div>
          <h2>{title}</h2>
          <p className="where">{t(st.tech)} · {placeName(span)}{span.model ? ` · ${span.model}` : ''}</p>
        </div>
        <span className="time">
          {waiting ? t('en attente') : running(span) ? <span className="dots">{t('en cours…')}</span> : seconds(durationMs(span))}
          {span.status === 'done' && <small>{calculationsOf(span)}</small>}
        </span>
      </header>
      <p className="what">{what}</p>
      {span.status === 'error' && <p className="verdict no">{span.error}</p>}
      {waiting
        ? <button type="button" className="btn primary" onClick={nextStep}><Icon name="play" size={16} />{t('Suivant')}</button>
        : <div className="produced"><Produced s={s} span={span} spans={spans} /></div>}
      {figures.length > 0 && <div className="numbers">{figures.map(([value, label]) => <div key={label}><b>{value}</b><span>{label}</span></div>)}</div>}
    </section>
  );
}
