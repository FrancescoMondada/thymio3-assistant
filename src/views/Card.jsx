// One operation of the chain: what it does, what it produced, and its figures.
import { nextStep } from '../assistant.js';
import { opOf, placeName, stationOfSpan } from '../ops.js';
import { keyOf, weightsOf, partsOf, totalOf, powerOf, textTokens, rounded, avoidingTime, whisperCalculations, VAD } from '../work.js';
import { durationMs } from '../trace.js';
import { PHRASES } from '../stored.js';
import { size, count } from '../team.js';
import { Icon, Wave, seconds } from '../ui/common.jsx';

const running = (span) => span.status === 'running';
const nf = (n, digits = 0) => n.toLocaleString('fr-CH', { maximumFractionDigits: digits }).replace('.', ',');

const many = (n, one, several) => [nf(n), n > 1 ? several : one];
const lines = (code) => (code ?? '').split('\n').filter((l) => l.trim()).length;

// -> [[value, what it is]] for one operation
export function figuresOf(span, spans) {
  const o = span.outputs;
  if (!o || span.status !== 'done') return [];
  const took = durationMs(span) ?? 0;
  const weights = weightsOf(span);
  const parts = partsOf(span);
  const calc = totalOf(parts);
  const realTime = (audio) => (took > 0 && audio > 0 ? [`× ${nf((audio * 1000) / took, 1)}`, 'vitesse par rapport à la durée du son'] : null);
  const avoiding = calc > 0 && [avoidingTime(calc), 'd’évitement d’obstacles par le Thymio : autant de calculs'];
  const model = [
    weights && [count(weights), 'poids (nombres) du modèle'],
    calc > 0 && [rounded(calc), 'calculs (estimation)'],
    avoiding,
    parts.length === 1 && powerOf(parts[0]) != null && [rounded(powerOf(parts[0])), 'calculs par seconde, en moyenne'],
  ];
  const NONE = ['aucun', 'réseau de neurones : calcul négligeable'];
  const NO_NETWORK = ['aucun', 'réseau de neurones : du traitement de signal'];
  const signal = [calc > 0 && [rounded(calc), 'calculs (ordre de grandeur)'], avoiding, calc > 0 && powerOf(parts[0]) != null && [rounded(powerOf(parts[0])), 'calculs par seconde, en moyenne']];
  let list = [];
  switch (keyOf(span)) {
    case 'ears/capture': list = [
      [`${nf(o.seconds ?? 0, 1)} s`, 'de son capté'], [nf((o.seconds ?? 0) * 16000), 'échantillons (16 000 par seconde)'],
      [size((o.seconds ?? 0) * 16000 * 4), 'en mémoire'], NO_NETWORK, ...signal]; break;
    case 'ears/cut': list = [[`${nf(o.seconds ?? 0, 1)} s`, 'de son dans le segment'], [nf((o.seconds ?? 0) * VAD.framesPerSecond), 'fenêtres de 32 ms analysées'], ...model]; break;
    case 'reader/read': {
      const audio = span.inputs?.seconds ?? 0;
      const two = whisperCalculations(span.model, textTokens(o.text));
      list = [[`${nf(audio, 1)} s`, 'de son, dans une fenêtre de 30 s'], [nf((o.text ?? '').length), 'caractères produits'], [`≈ ${textTokens(o.text)}`, 'tokens (estimation)'], realTime(audio),
        two && [rounded(two.listening), 'calculs pour écouter : toujours 30 s'], two && [rounded(two.writing), 'calculs pour écrire le texte'], ...model];
      break;
    }
    case 'name/check': list = [[nf((span.inputs?.text ?? '').length), 'caractères comparés'], NONE]; break;
    case 'brain/write': case 'brain/answer': {
      const read = parts.find((p) => p.what === 'lecture'), write = parts.find((p) => p.what === 'écriture');
      list = [
        Number.isFinite(o.promptTokens) && [nf(o.promptTokens), 'tokens lus (le prompt)'],
        [nf(o.tokens ?? 0), 'tokens générés'],
        Number.isFinite(o.ttftMs) && [seconds(o.ttftMs), 'avant le premier token'],
        Number.isFinite(o.tokPerS) && [nf(o.tokPerS), 'tokens générés par seconde'],
        weights && [count(weights), 'poids (nombres) du modèle'],
        calc > 0 && [rounded(calc), 'calculs (estimation)'],
        avoiding,
        read && powerOf(read) != null && [rounded(powerOf(read)), 'calculs par seconde pendant la lecture'],
        write && powerOf(write) != null && [rounded(powerOf(write)), 'calculs par seconde pendant la génération'],
        weights && Number.isFinite(o.tokPerS) && [`${size((weights * 4.5 * o.tokPerS) / 8)}/s`, 'de poids relus en mémoire en générant'],
      ];
      break;
    }
    case 'checker/check': list = [many(lines(o.code), 'ligne de programme', 'lignes de programme'), many(o.fixes?.length ?? 0, 'correction automatique', 'corrections automatiques'), NONE]; break;
    case 'mouth/voice': list = [
      [nf((span.inputs?.text ?? '').length), 'caractères lus'], [`${nf(o.seconds ?? 0, 1)} s`, 'de son produit'], o.rate && [`${nf(o.rate)} Hz`, 'échantillons par seconde'], realTime(o.seconds), ...model]; break;
    case 'mouth/mp3': list = [[size(o.pcmBytes), 'signal brut (entrée)'], [size(o.bytes), 'fichier MP3 (sortie)'], [`× ${nf(o.pcmBytes / o.bytes)}`, 'compression'], ['16 kbit/s', 'débit du MP3'], NO_NETWORK, ...signal]; break;
    case 'body/send': case 'body/upload': list = o.bytes ? [[size(o.bytes), 'envoyés'], [seconds(o.uploadMs), 'de transmission'], [`${size(o.bytes / (o.uploadMs / 1000))}/s`, 'débit Bluetooth'], ['pas compté', 'calcul : une radio envoie des octets']] : []; break;
    case 'body/play': list = [[`${nf(o.seconds ?? (o.playTotalMs ?? took) / 1000, 1)} s`, 'de son joué']]; break;
    case 'body/run': list = [
      many(lines(spans.find((x) => keyOf(x) === 'checker/check')?.outputs?.code), 'ligne de programme exécutée', 'lignes de programme exécutées'),
      ['pas compté', 'calcul : il se fait dans le robot']]; break;
    default: list = o.ackMs != null ? [[seconds(o.ackMs), 'pour démarrer']] : [];
  }
  return list.filter(Boolean);
}

function Llm({ s, span }) {
  const o = span.outputs;
  if (!o) return running(span) ? <div className="pieces live">{s.live || '…'}<span className="caret" /></div> : null;
  if (!o.pieces?.length) return <div className="pieces">{o.raw || <i>aucun token : la phrase n’est pas un ordre</i>}</div>;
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
          <div className="words">{o ? (o.text ? `« ${o.text} »` : <i>aucun mot reconnu</i>) : running(span) ? <span className="dots">…</span> : null}</div>
          {o && <p className="caption">Whisper écoute toujours 30 secondes : un segment plus court est complété par du silence. Un bruit de 2 secondes demande donc presque autant de calculs qu’une phrase de 10 secondes.</p>}
        </>
      );
    case 'name/check': {
      const text = span.inputs?.text ?? '';
      const heard = o?.heardName;
      const at = heard ? text.indexOf(heard) : -1;
      return (
        <>
          <div className="words">« {at >= 0 ? <>{text.slice(0, at)}<mark>{heard}</mark>{text.slice(at + heard.length)}</> : text} »</div>
          {o && <p className={`verdict ${o.type === 'command' ? 'yes' : 'no'}`}>{o.type === 'command' ? (o.joined ? 'Mot-clé reçu juste avant.' : 'Mot-clé détecté : la phrase est traitée.') : o.type === 'name-only' ? 'Mot-clé seul, sans demande.' : 'Pas de mot-clé : la phrase est ignorée.'}</p>}
        </>
      );
    }
    case 'brain/write': case 'brain/answer':
      return <Llm s={s} span={span} />;
    case 'checker/check':
      if (!o) return null;
      if (o.ok && o.empty) return <p className="verdict yes">Aucun programme : la phrase est une question.</p>;
      return (
        <>
          <Code text={o.code || o.modelCode || ''} ok={o.ok} />
          {!o.ok && <p className="verdict no">Refusé : {(o.problems ?? []).join(' · ')}</p>}
          {o.ok && <p className="verdict yes">Toutes les instructions sont autorisées.</p>}
          {o.fixes?.length > 0 && <p className="caption">Correction automatique : {o.fixes.map((f) => `${f.from} → ${f.to}`).join(', ')}</p>}
          {o.watched && <p className="caption">La phrase contient « si » ou « quand » : le programme surveille le capteur au lieu de le lire une seule fois.</p>}
        </>
      );
    case 'mouth/voice':
      return (<><div className="words small">« {span.inputs?.text} »</div>{o ? <Wave values={o.wave} className="big" /> : <p className="caption dots">…</p>}</>);
    case 'mouth/mp3':
      return o && (
        <div className="compare">
          <div><span>signal brut</span><i style={{ width: '100%' }} /><b>{size(o.pcmBytes)}</b></div>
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
          {o?.soundExpectedMs && <p className="caption">Le robot dit d’abord « {PHRASES[s.lang].ok} » (un son stocké), puis exécute le programme.</p>}
          {code?.code && <Code text={code.code} />}
          {running(span) && <div className="link"><Icon name="robot" size={48} className="shake" /></div>}
          {o?.stdout && <p className="caption">Sortie du robot : {o.stdout}</p>}
        </>
      );
    case 'body/say-thinking': case 'body/say-sorry':
      return (
        <>
          <div className="words small">« {PHRASES[s.lang][span.name === 'say-sorry' ? 'sorry' : 'think']} »</div>
          <p className="caption">Ce son a été synthétisé, encodé et envoyé au robot une seule fois, à l’avance : ici le robot ne fait que le rejouer.</p>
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
          <p className="where">{st.tech} · {placeName(span)}{span.model ? ` · ${span.model}` : ''}</p>
        </div>
        <span className="time">{waiting ? 'en attente' : running(span) ? <span className="dots">en cours…</span> : seconds(durationMs(span))}</span>
      </header>
      <p className="what">{what}</p>
      {span.status === 'error' && <p className="verdict no">{span.error}</p>}
      {waiting
        ? <button type="button" className="btn primary" onClick={nextStep}><Icon name="play" size={16} />Suivant</button>
        : <div className="produced"><Produced s={s} span={span} spans={spans} /></div>}
      {figures.length > 0 && <div className="numbers">{figures.map(([value, label]) => <div key={label}><b>{value}</b><span>{label}</span></div>)}</div>}
    </section>
  );
}
