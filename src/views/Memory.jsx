// Transparent mode, second picture: models and memory. Four places side by side (the internet, the disk, the memory, the robot), each model is
// a block as tall as the room it takes there. A click on a block gives its details, and lets one load it, change its size or delete it.
import { voiceWeights } from '../work.js';
import { useEffect, useState } from 'react';
import { loadModel, chooseModel, loadAllModels, forgetModel, measureMemory, refreshInventory, modelName, missingBytes, connectToRobot, refreshStored } from '../assistant.js';
import { STT_MODELS, LLM_MODELS, TTS_ENGINES } from '../models.js';
import { probe } from '../probe.js';
import { TEAM, NAMES, COLOURS, PUBLISHED_WEIGHTS, size, duration, count } from '../team.js';
import { Icon } from '../ui/common.jsx';

const MEMBERS = ['llm', 'stt', 'tts', 'ears'];
const ICON = { ears: 'vad', stt: 'stt', llm: 'llm', tts: 'tts', robot: 'robot' };
const HEIGHT = 300;                       // the height of the tallest column

// everything about the three models and the Ears, place by place
function places(s) {
  const gpu = probe.gpuBytes();
  const dev = s.env?.gpu ? 'webgpu' : 'wasm';
  const out = {};
  for (const k of MEMBERS) {
    if (k === 'ears') {
      const e = s.team.ears;
      out.ears = { name: 'silero-vad', expected: 2.3e6, disk: 0, memory: e ? e.wasmBytes || 2.3e6 : 0, loading: false, progress: 0 };
      continue;
    }
    const m = s.models[k];
    const name = modelName(k, m);
    const item = s.team.items?.find((i) => i.module === k && i.model === name);
    const voice = k === 'tts' ? TTS_ENGINES.find((e) => e.id === m.engine)?.voices[s.lang]?.find(([v]) => v === m.voice) : null;
    const entry = k === 'stt' ? STT_MODELS.find((x) => x.id === m.id) : k === 'llm' ? LLM_MODELS.find((x) => x.id === m.id) : null;
    const onChip = k !== 'tts' && dev === 'webgpu';
    const ready = m.status === 'ready', loading = m.status === 'loading';
    out[k] = {
      name, item, voice, onChip, ready, loading, progress: m.progress,
      expected: item?.bytes ?? (entry?.mb?.[dev] ?? voice?.[1] ?? 0) * 1e6,
      disk: item?.bytes ?? 0,
      memory: onChip ? gpu[k] ?? 0 : ready ? m.journey?.wasmBytes ?? 0 : 0,
      fetching: loading && m.journey && !m.journey.fromDisk && !m.journey.fetched,
    };
  }
  return out;
}

function Block({ k, bytes, scale, ghost, moving, on, onPick, label }) {
  return (
    <button type="button" className={`block-mod ${ghost ? 'ghost' : ''} ${moving ? 'moving' : ''} ${on ? 'on' : ''}`} style={{ '--c': COLOURS[k], height: `${Math.max(38, bytes * scale)}px` }} onClick={() => onPick(k)}>
      <Icon name={ICON[k]} size={18} />
      <span className="bname">{NAMES[k]}</span>
      <span className="bsize">{label ?? size(bytes)}</span>
    </button>
  );
}

function Column({ icon, title, note, total, children, arrow }) {
  return (
    <div className="column">
      {arrow && <span className="col-arrow" aria-hidden="true">→</span>}
      <header><Icon name={icon} size={26} /><b>{title}</b><small>{note}</small></header>
      <div className="stack">{children}</div>
      <div className="total">{total}</div>
    </div>
  );
}

function Picture({ s, picked, onPick }) {
  const p = places(s);
  const sum = (key) => MEMBERS.reduce((n, k) => n + (p[k][key] || 0), 0);
  const robotBytes = s.robot.files.reduce((n, f) => n + f.size, 0);
  const scale = HEIGHT / Math.max(1, sum('expected'), sum('disk'), sum('memory'));
  const total = (n) => (n ? size(n) : 'rien');
  return (
    <div className="columns">
      <Column icon="net" title="Internet" note="à télécharger une seule fois" total={total(sum('expected') - p.ears.expected)}>
        {MEMBERS.filter((k) => k !== 'ears').map((k) => <Block key={k} k={k} bytes={p[k].expected} scale={scale} on={picked === k} onPick={onPick} />)}
      </Column>
      <Column arrow icon="disk" title="Disque" note="cache du navigateur : reste quand on ferme la page" total={total(sum('disk'))}>
        {MEMBERS.filter((k) => k !== 'ears').map((k) => (p[k].disk ? <Block key={k} k={k} bytes={p[k].disk} scale={scale} on={picked === k} onPick={onPick} />
          : <Block key={k} k={k} bytes={p[k].expected} scale={scale} ghost moving={p[k].fetching} label={p[k].fetching ? `${Math.round(p[k].progress * 100)} %` : 'absent'} on={picked === k} onPick={onPick} />))}
      </Column>
      <Column arrow icon="chip" title="Mémoire (GPU et RAM)" note="on y calcule ; vidée quand on ferme" total={total(sum('memory'))}>
        {MEMBERS.map((k) => (p[k].memory ? <Block key={k} k={k} bytes={p[k].memory} scale={scale} on={picked === k} onPick={onPick} />
          : <Block key={k} k={k} bytes={0} scale={scale} ghost moving={p[k].loading && !p[k].fetching} label={p[k].loading && !p[k].fetching ? 'chargement…' : 'absent'} on={picked === k} onPick={onPick} />))}
      </Column>
      <Column icon="robot" title="Robot" note="fichiers son et programme" total={s.robot.status === 'on' ? total(robotBytes) : 'pas connecté'}>
        <Block k="robot" bytes={0} scale={scale} ghost={s.robot.status !== 'on'} label={s.robot.status === 'on' ? size(robotBytes) : 'absent'} on={picked === 'robot'} onPick={onPick} />
      </Column>
    </div>
  );
}

function Forget({ item }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" className="btn" onClick={() => setSure(true)}>Supprimer du disque</button>;
  return (
    <span className="sure">Il faudra retélécharger {size(item.bytes)}.
      <button type="button" className="btn stop" onClick={() => { setSure(false); forgetModel(item); }}>Oui, supprimer</button>
      <button type="button" className="btn" onClick={() => setSure(false)}>Non</button>
    </span>
  );
}

function Member({ s, k }) {
  const p = places(s)[k];
  const [earsBytes, setEarsBytes] = useState(null);
  useEffect(() => { if (k === 'ears') fetch(new URL('./vad/silero_vad_v5.onnx', document.baseURI), { method: 'HEAD' }).then((r) => setEarsBytes(Number(r.headers.get('content-length')) || null)).catch(() => {}); }, [k]);
  const head = (name, what) => (
    <header><span className="num"><Icon name={ICON[k]} /></span><div><h2>{name}</h2><p className="where">{what}</p></div></header>
  );
  if (k === 'ears') {
    return (
      <section className="opcard member" style={{ '--c': COLOURS.ears }}>
        {head(TEAM.ears.name, TEAM.ears.what)}
        <p className="what">{TEAM.ears.role}</p>
        <p>Un tout petit réseau{earsBytes ? ` (${size(earsBytes)})` : ''}, fourni avec la page{s.team.ears ? `, chargé en ${duration(s.team.ears.loadMs)}` : ''}.</p>
        <p className="know"><b>À savoir :</b> {TEAM.ears.know}</p>
      </section>
    );
  }
  if (k === 'robot') {
    const r = s.robot;
    return (
      <section className="opcard member" style={{ '--c': COLOURS.robot }}>
        {head(TEAM.robot.name, `${TEAM.robot.what}${r.status === 'on' ? ` · ${r.name}` : ''}`)}
        <p className="what">{TEAM.robot.role}</p>
        {r.status === 'on' && <ul className="files">{r.files.map((f) => <li key={f.name}><code>{f.name}</code><span>{size(f.size)}</span></li>)}</ul>}
        {s.team.lastScript && <p>Dernier programme reçu : {size(s.team.lastScript.bytes)}, dont {s.team.lastScript.lines} ligne{s.team.lastScript.lines > 1 ? 's' : ''} écrite{s.team.lastScript.lines > 1 ? 's' : ''} par le modèle de langage.</p>}
        <div className="actions">
          {r.status !== 'on' && <button type="button" className="btn primary" onClick={connectToRobot} disabled={!r.supported || r.status === 'connecting'}>{r.status === 'connecting' ? 'Connexion…' : 'Connecter le robot'}</button>}
          {r.status === 'on' && <button type="button" className="btn" onClick={refreshStored}>Relire ses fichiers</button>}
        </div>
        {r.error && <p className="verdict no">{r.error}</p>}
        <p className="know"><b>À savoir :</b> {TEAM.robot.know}</p>
      </section>
    );
  }
  const m = s.models[k];
  const j = m.journey;
  const dev = s.env?.gpu ? 'webgpu' : 'wasm';
  const weights = k === 'llm' ? s.team.weights ?? PUBLISHED_WEIGHTS[p.name] : k === 'stt' ? PUBLISHED_WEIGHTS[p.name] : p.voice ? voiceWeights(p.voice[0]) : null;
  const choices = k === 'stt' ? STT_MODELS.map((x) => [x.id, `${x.label} · ≈ ${x.mb[dev]} Mo`])
    : k === 'llm' ? LLM_MODELS.filter((x) => /webllm-coder-(05|15)$/.test(x.id) || x.id === m.id).map((x) => [x.id, `${x.label.replace(' (writes code)', '')}${x.mb ? ` · ≈ ${x.mb[dev] ?? x.mb.webgpu} Mo` : ''}`])
      : (TTS_ENGINES.find((e) => e.id === m.engine)?.voices[s.lang] ?? []).map(([v, mb]) => [v, `${v} · ${mb} Mo`]);
  const drafts = p.ready && p.onChip && j?.gpuBytes ? p.memory - j.gpuBytes : 0;       // taken since it works
  const know = k === 'llm' ? <>Pour générer un seul token, il relit tous ses poids : <b>{s.team.weights ? size((s.team.weights * 4.5) / 8) : size(p.expected)}</b> à chaque fois !</> : TEAM[k].know;
  return (
    <section className="opcard member" style={{ '--c': COLOURS[k] }}>
      {head(TEAM[k].name, `${TEAM[k].what} · ${p.name}`)}
      <p className="what">{TEAM[k].role}</p>
      <div className="numbers">
        {weights && <div><b>{count(weights)}</b><span>de nombres ({k === 'llm' && s.team.weights ? 'comptés dans son fichier' : k === 'tts' ? 'estimation' : 'chiffre publié'})</span></div>}
        {j?.downloadMs != null && <div><b>{duration(j.downloadMs)}</b><span>pour le télécharger</span></div>}
        {p.ready && j && <div><b>{duration(j.intoMemoryMs)}</b><span>pour le mettre en mémoire</span></div>}
        {p.memory > 0 && <div><b>{size(p.memory)}</b><span>{p.onChip ? 'de mémoire graphique' : 'de mémoire ordinaire'}</span></div>}
      </div>
      {drafts > 50e6 && <p>Depuis son premier calcul, il a réservé {size(drafts)} de mémoire graphique en plus (tampons de travail), et les garde.</p>}
      <div className="actions">
        <label>{k === 'tts' ? 'Voix' : 'Taille'} <select value={k === 'tts' ? m.voice : m.id} disabled={p.loading} onChange={(e) => chooseModel(k, k === 'tts' ? { voice: e.target.value } : { id: e.target.value }).then(refreshInventory)}>{choices.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></label>
        <button type="button" className="btn primary" disabled={p.loading || p.ready} onClick={() => loadModel(k)}>{p.ready ? 'Chargé ✓' : p.loading ? 'Chargement…' : p.item ? 'Charger en mémoire' : `Télécharger (≈ ${size(p.expected)})`}</button>
        {p.item && !p.loading && <Forget key={p.name} item={p.item} />}
      </div>
      {m.status === 'error' && <p className="verdict no">{m.error}</p>}
      <p className="know"><b>À savoir :</b> {know}</p>
    </section>
  );
}

function How({ s }) {
  const m = s.team.measured;
  const used = new Set(['stt', 'llm', 'tts'].map((k) => `${k}/${modelName(k)}`));
  const others = (s.team.items ?? []).filter((i) => i.module !== 'tools' && !used.has(`${i.module}/${i.model}`));
  return (
    <>
      {others.length > 0 && (
        <details className="more"><summary>Aussi sur le disque : des modèles utilisés auparavant ({size(others.reduce((n, i) => n + i.bytes, 0))})</summary>
          <ul className="files">{others.map((i) => <li key={`${i.module}/${i.model}`}><span>{NAMES[i.module]} : <code>{i.model}</code></span><span>{size(i.bytes)}</span><Forget item={i} /></li>)}</ul>
        </details>
      )}
      <details className="more"><summary>Comment c’est mesuré</summary>
        <p className="muted small">Les petites boîtes sont agrandies pour qu’on puisse les lire. Disque : les fichiers que le navigateur garde pour cette page. Mémoire : chaque morceau de mémoire graphique que les modèles réservent, et leurs blocs de calcul ; ce n’est pas tout ce que le navigateur utilise. En tout, les blocs de calcul prennent {size(probe.wasmBytes())}.</p>
        <p className="muted small">
          <button type="button" className="btn" onClick={measureMemory} disabled={m?.status === 'measuring'}>Demander au navigateur</button>{' '}
          {m?.status === 'measuring' && 'mesure en cours (jusqu’à 20 secondes)…'}
          {m?.status === 'done' && <>mémoire ordinaire de la page : <b>{size(m.bytes)}</b></>}
          {m?.status === 'refused' && 'ce navigateur ne sait pas le dire.'}
        </p>
      </details>
    </>
  );
}

export default function Memory({ s }) {
  const [picked, setPicked] = useState('llm');
  const [, setTick] = useState(0);                                      // the memory is read again every second
  useEffect(() => {
    refreshInventory();
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const ready = ['stt', 'llm', 'tts'].every((k) => s.models[k].status === 'ready');
  const loading = ['stt', 'llm', 'tts'].some((k) => s.models[k].status === 'loading');
  const missing = missingBytes(s);
  const apple = /apple/i.test(s.env?.gpu?.vendor ?? '');
  return (
    <div className="memory-view">
      <div className="toolbar">
        <p className="lead">Chaque modèle est une grande liste de nombres (ses poids). La hauteur d’une boîte est proportionnelle à la place qu’il prend. <b>Touche une boîte.</b></p>
        {!ready && <button type="button" className="btn primary" onClick={loadAllModels} disabled={loading}>{loading ? 'Chargement…' : missing ? `Télécharger et charger les modèles (≈ ${size(missing)})` : 'Charger les modèles'}</button>}
      </div>
      {s.team.error && <p className="verdict no">{s.team.error}</p>}
      <Picture s={s} picked={picked} onPick={setPicked} />
      {apple && <p className="muted small">Sur cet ordinateur (puce Apple), la mémoire graphique et la mémoire ordinaire sont en réalité la même.</p>}
      <Member key={picked} s={s} k={picked} />
      <How s={s} />
    </div>
  );
}
