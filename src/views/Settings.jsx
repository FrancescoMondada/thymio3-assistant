// Every parameter of the page, in one panel (gear, or key D). The screens themselves only hold what is used all the time.
import { useEffect, useRef, useState } from 'react';
import {
  loadModel, chooseModel, feedAudio, playAsMicrophone, decodeTo16k, setLang, setSettings, sayTyped, setTheme, setShowProgram,
  stopTheRobot, storeSounds, deleteOldSounds, refreshStored,
} from '../assistant.js';
import { STT_MODELS, LLM_MODELS, TTS_ENGINES, LANGS } from '../models.js';
import { TESTS } from '../sentences.js';
import { charge } from '../battery.js';
import { APP_URL } from '../share.js';
import { Icon, seconds } from '../ui/common.jsx';

const Row = ({ label, children }) => <div className="row"><span className="row-label">{label}</span><div className="row-value">{children}</div></div>;
const Seg = ({ value, options, onChange }) => <div className="seg">{options.map(([v, label]) => <button key={String(v)} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>)}</div>;

function ModelRow({ k, label, s, children }) {
  const m = s.models[k];
  return (
    <div className="model">
      <b>{label}</b>
      <div className="choose">{children}</div>
      <button type="button" className="btn" onClick={() => loadModel(k)} disabled={m.status === 'loading'}>{m.status === 'ready' ? 'Recharger' : 'Charger'}</button>
      <div className="mstatus">
        {m.status === 'idle' && 'pas chargé'}
        {m.status === 'loading' && <>chargement… {Math.round(m.progress * 100)} %<progress value={m.progress} max="1" /></>}
        {m.status === 'ready' && <span className="ok">prêt · chargé en {seconds(m.loadMs)} · sur {m.device === 'webgpu' ? 'la puce graphique' : 'le processeur'}</span>}
        {m.status === 'error' && <b className="bad">{m.error}</b>}
      </div>
    </div>
  );
}

function Models({ s }) {
  const dev = s.env?.gpu ? 'webgpu' : 'wasm';
  const tts = s.models.tts;
  const voices = TTS_ENGINES.find((e) => e.id === tts.engine)?.voices[s.lang] ?? [];
  const web = LLM_MODELS.filter((m) => m.engine === 'webllm'), tjs = LLM_MODELS.filter((m) => m.engine === 'tjs');
  return (
    <>
      <ModelRow k="stt" label="Transcription (STT)" s={s}>
        <select value={s.models.stt.id} onChange={(e) => chooseModel('stt', { id: e.target.value })}>{STT_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} · ≈ {m.mb[dev]} Mo</option>)}</select>
      </ModelRow>
      <ModelRow k="llm" label="Modèle de langage (LLM)" s={s}>
        <select value={s.models.llm.id} onChange={(e) => chooseModel('llm', { id: e.target.value })}>
          <optgroup label={`WebLLM (puce graphique seulement${s.env?.gpu ? '' : ', pas disponible ici'})`}>{web.map((m) => <option key={m.id} value={m.id} disabled={!s.env?.gpu}>{m.label.replace(' (writes code)', ' (écrit du code)')}</option>)}</optgroup>
          <optgroup label="transformers.js (puce graphique ou processeur)">{tjs.map((m) => <option key={m.id} value={m.id}>{m.label} · ≈ {m.mb[dev]} Mo</option>)}</optgroup>
        </select>
      </ModelRow>
      <ModelRow k="tts" label="Synthèse vocale (TTS)" s={s}>
        <select value={tts.engine} onChange={(e) => { const v = TTS_ENGINES.find((x) => x.id === e.target.value)?.voices[s.lang]?.[0]?.[0] ?? ''; chooseModel('tts', { engine: e.target.value, voice: v }); }}>{TTS_ENGINES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select>
        {voices.length ? <select value={tts.voice} onChange={(e) => chooseModel('tts', { voice: e.target.value })}>{voices.map(([v, mb]) => <option key={v} value={v}>{v} · {mb} Mo</option>)}</select> : <span className="bad">pas de voix pour cette langue avec ce moteur</span>}
      </ModelRow>
    </>
  );
}

function Robot({ s }) {
  const r = s.robot;
  return (
    <>
      {r.status !== 'on' && <p className="muted small">Le robot se connecte avec le bouton en haut à droite.</p>}
      {r.status === 'on' && <Row label={r.name}><button type="button" className="btn" onClick={stopTheRobot}>Arrêter le robot</button></Row>}
      {r.status === 'on' && (r.battery != null || r.firmware) && (
        <p className="muted small">{[r.battery != null && `Batterie : ${charge(r.battery)} % (${r.battery.toFixed(2).replace('.', ',')} V, lue à la connexion)`, r.firmware && `Micrologiciel : ${r.firmware}`].filter(Boolean).join(' · ')}</p>
      )}
      {!r.supported && <p className="bad">Ce navigateur n’a pas le Bluetooth (Chrome sur ordinateur, ou Bluefy sur iPad).</p>}
      {r.error && <p className="bad">{r.error}</p>}
      {r.status === 'on' && (
        <>
          <Row label="Phrases gardées sur le robot">
            <button type="button" className="btn" onClick={storeSounds} disabled={r.sounds.status === 'storing' || s.models.tts.status !== 'ready'}>{r.sounds.status === 'ready' ? 'Les enregistrer à nouveau' : 'Enregistrer les 3 phrases'}</button>
            <button type="button" className="btn" onClick={refreshStored}>Relire les fichiers</button>
            {r.files.some((f) => f.mine && !/^vc_(think|ok|sorry)\.mp3$/.test(f.name)) && <button type="button" className="btn" onClick={deleteOldSounds}>Effacer les anciens sons d’essai</button>}
          </Row>
          {r.sounds.text && <p className="muted small">{r.sounds.text}</p>}
        </>
      )}
    </>
  );
}

const SLIDERS = [
  ['redemptionMs', 'Silence qui termine une phrase', 300, 2000, 50, 'ms'],
  ['preSpeechPadMs', 'Son gardé avant la voix', 0, 1000, 50, 'ms'],
  ['minSpeechMs', 'Phrase la plus courte', 100, 1500, 50, 'ms'],
  ['positiveSpeechThreshold', 'Sensibilité (seuil de parole)', 0.2, 0.9, 0.05, ''],
];

function Listening({ s }) {
  return (
    <>
      <div className="grid">
        {SLIDERS.map(([k, label, min, max, step, unit]) => (
          <label key={k}>{label} : <b>{s.settings[k]} {unit}</b><input type="range" min={min} max={max} step={step} value={s.settings[k]} onChange={(e) => setSettings({ [k]: +e.target.value, ...(k === 'positiveSpeechThreshold' ? { negativeSpeechThreshold: Math.max(0.1, +e.target.value - 0.15) } : {}) })} /></label>
        ))}
        <label>Pause permise après « Thymio » seul : <b>{s.settings.afterNameMs} ms</b><input type="range" min={0} max={6000} step={250} value={s.settings.afterNameMs} onChange={(e) => setSettings({ afterNameMs: +e.target.value })} /></label>
      </div>
      <p className="muted small">Les quatre premiers réglages servent à la prochaine écoute (arrête puis relance le micro) ; la pause après « Thymio » tout de suite.</p>
    </>
  );
}

function Trials({ s }) {
  const fileRef = useRef(null);
  const [info, setInfo] = useState('');
  const withFile = async (fn) => {
    const f = fileRef.current?.files?.[0];
    if (!f) return setInfo('Choisis d’abord un fichier son.');
    const audio = await decodeTo16k(await f.arrayBuffer());
    setInfo(`${f.name} : ${(audio.length / 16000).toFixed(1)} s`);
    await fn(audio);
  };
  return (
    <>
      <Row label="Phrase d’essai">
        <select value="" onChange={(e) => { if (e.target.value !== '') sayTyped(`Thymio, ${TESTS[s.lang][+e.target.value].text}`); }} disabled={s.models.llm.status !== 'ready' || s.models.tts.status !== 'ready'}>
          <option value="">choisir…</option>
          {TESTS[s.lang].map((t, i) => <option key={i} value={i}>{t.text}</option>)}
        </select>
      </Row>
      <Row label="Un enregistrement">
        <input ref={fileRef} type="file" accept="audio/*" />
        <button type="button" className="btn" onClick={() => withFile(feedAudio)} disabled={s.models.stt.status !== 'ready'}>Donner vite</button>
        <button type="button" className="btn" onClick={() => withFile(playAsMicrophone)} disabled={s.models.stt.status !== 'ready'}>Jouer comme un micro</button>
      </Row>
      {info && <p className="muted small">{info}</p>}
    </>
  );
}

const DECISION = { command: 'pour le robot', 'name-only': 'le prénom seul', ignore: 'pas pour le robot', busy: 'robot occupé', error: 'problème' };

function Journal({ s }) {
  if (!s.sentences.length) return <p className="muted small">Rien pour le moment.</p>;
  return (
    <ul className="journal">
      {s.sentences.map((item) => (
        <li key={item.id}>
          <details>
            <summary><span className="badge">{DECISION[item.decision.type] ?? item.decision.type}</span> {item.text || item.decision.text}</summary>
            {item.result?.code && <pre>{item.result.code.trim()}</pre>}
            {item.result?.say && <p>réponse : {item.result.say}</p>}
            {item.result?.problems?.length > 0 && <p className="bad">{item.result.problems.join(' · ')}</p>}
            {item.result?.notes?.map((n, i) => <p key={i} className="muted small">{n}</p>)}
            {item.error && <p className="bad">{item.error}</p>}
            {item.spans.length > 0 && (
              <table><tbody>{item.spans.map((x) => <tr key={x.number}><td>{x.number}</td><td>{x.station}</td><td>{x.name}</td><td>{x.device ?? '–'}</td><td>{x.status === 'error' ? x.error : x.ms != null ? seconds(x.ms) : '…'}</td></tr>)}</tbody></table>
            )}
          </details>
        </li>
      ))}
    </ul>
  );
}

export default function Settings({ s, onClose, onShowLink }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-label="Paramètres">
        <header className="modal-head">
          <h2>Paramètres</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" /></button>
        </header>
        <Row label="Langue parlée">
          <Seg value={s.lang} options={Object.entries(LANGS).map(([k, v]) => [k, v.name])} onChange={setLang} />
        </Row>
        <Row label="Apparence">
          <Seg value={s.theme} options={[['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']]} onChange={setTheme} />
        </Row>
        <Row label="Montrer le programme (mode Assistant)">
          <Seg value={s.showProgram} options={[[true, 'Oui'], [false, 'Non']]} onChange={setShowProgram} />
        </Row>
        <Row label="Lien vers l’application">
          <button type="button" className="btn" onClick={() => onShowLink('web')}><Icon name="qr" size={16} />Code QR générique</button>
          <button type="button" className="btn" onClick={() => onShowLink('ios')}><Icon name="qr" size={16} />iOS · Bluefy</button>
        </Row>
        <p className="muted small">Affiche en plein écran un code QR à scanner avec la caméra d’un autre appareil. Le code générique ouvre son navigateur ; le code Bluefy ouvre Bluefy (à installer) sur iPad et iPhone. L’application a besoin d’environ 1,5 Go de modèles : elle n’a pas été essayée sur tablette ni téléphone. Adresse : <a className="app-link" href={APP_URL} target="_blank" rel="noopener noreferrer">{APP_URL.replace(/^https:\/\//, '')}</a></p>
        <h3>Robot</h3>
        <Robot s={s} />
        <details><summary>Modèles</summary><Models s={s} /></details>
        <details><summary>Écoute</summary><Listening s={s} /></details>
        <details><summary>Essayer sans parler</summary><Trials s={s} /></details>
        <details><summary>Journal des phrases</summary><Journal s={s} /></details>
      </section>
    </div>
  );
}
