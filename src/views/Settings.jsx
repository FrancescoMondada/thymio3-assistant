// Every parameter of the page, in one panel (gear, or key D). The screens themselves only hold what is used all the time.
import { useEffect, useRef, useState } from 'react';
import {
  loadModel, chooseModel, feedAudio, playAsMicrophone, decodeTo16k, setLang, setSettings, sayTyped, setTheme, setShowProgram,
  stopTheRobot, storeSounds, deleteOldSounds, refreshStored,
} from '../assistant.js';
import { STT_MODELS, LLM_MODELS, TTS_ENGINES, LANGS, webllmProblem } from '../models.js';
import { TESTS } from '../sentences.js';
import { charge } from '../battery.js';
import { APP_URL } from '../share.js';
import { storedPlan } from '../stored.js';
import { Icon, seconds } from '../ui/common.jsx';
import { t, m, now, num } from '../i18n.js';
import { problemText } from '../problems.js';

const Row = ({ label, children }) => <div className="row"><span className="row-label">{label}</span><div className="row-value">{children}</div></div>;
const Seg = ({ value, options, onChange }) => <div className="seg">{options.map(([v, label]) => <button key={String(v)} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>)}</div>;

function ModelRow({ k, label, s, children }) {
  const model = s.models[k];
  return (
    <div className="model">
      <b>{label}</b>
      <div className="choose">{children}</div>
      <button type="button" className="btn" onClick={() => loadModel(k)} disabled={model.status === 'loading'}>{model.status === 'ready' ? t('Recharger') : t('Charger')}</button>
      <div className="mstatus">
        {model.status === 'idle' && t('pas chargé')}
        {model.status === 'loading' && <>{t('chargement…')} {Math.round(model.progress * 100)} %<progress value={model.progress} max="1" /></>}
        {model.status === 'ready' && <span className="ok">{model.device === 'webgpu' ? t('prêt · chargé en {time} · sur la puce graphique', { time: seconds(model.loadMs) }) : t('prêt · chargé en {time} · sur le processeur', { time: seconds(model.loadMs) })}</span>}
        {model.status === 'error' && <b className="bad">{model.error}</b>}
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
      <ModelRow k="stt" label={t('Transcription (STT)')} s={s}>
        <select value={s.models.stt.id} onChange={(e) => chooseModel('stt', { id: e.target.value })}>{STT_MODELS.map((x) => <option key={x.id} value={x.id}>{x.label} · ≈ {t('{n} Mo', { n: x.mb[dev] })}</option>)}</select>
      </ModelRow>
      <ModelRow k="llm" label={t('Modèle de langage (LLM)')} s={s}>
        <select value={s.models.llm.id} onChange={(e) => chooseModel('llm', { id: e.target.value })}>
          <optgroup label={s.env && !webllmProblem(s.env) ? t('WebLLM (puce graphique seulement)') : t('WebLLM (puce graphique seulement, pas disponible ici)')}>{web.map((x) => <option key={x.id} value={x.id} disabled={!s.env || !!webllmProblem(s.env)}>{x.label.replace(' (writes code)', ` ${t('(écrit du code)')}`)}</option>)}</optgroup>
          <optgroup label={t('transformers.js (puce graphique ou processeur)')}>{tjs.map((x) => <option key={x.id} value={x.id}>{x.label} · ≈ {t('{n} Mo', { n: x.mb[dev] })}</option>)}</optgroup>
        </select>
      </ModelRow>
      <ModelRow k="tts" label={t('Synthèse vocale (TTS)')} s={s}>
        <select value={tts.engine} onChange={(e) => { const v = TTS_ENGINES.find((x) => x.id === e.target.value)?.voices[s.lang]?.[0]?.[0] ?? ''; chooseModel('tts', { engine: e.target.value, voice: v }); }}>{TTS_ENGINES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select>
        {voices.length ? <select value={tts.voice} onChange={(e) => chooseModel('tts', { voice: e.target.value })}>{voices.map(([v, mb]) => <option key={v} value={v}>{v} · {t('{n} Mo', { n: mb })}</option>)}</select> : <span className="bad">{t('pas de voix pour cette langue avec ce moteur')}</span>}
      </ModelRow>
    </>
  );
}

function Robot({ s }) {
  const r = s.robot;
  return (
    <>
      {r.status !== 'on' && <p className="muted small">{t('Le robot se connecte avec le bouton en haut à droite.')}</p>}
      {r.status === 'on' && <Row label={r.name}><button type="button" className="btn" onClick={stopTheRobot}>{t('Arrêter le robot')}</button></Row>}
      {r.status === 'on' && (r.battery != null || r.firmware) && (
        <p className="muted small">{[r.battery != null && t('Batterie : {n} % ({v} V, lue à la connexion)', { n: charge(r.battery), v: num(r.battery, { digits: 2, min: 2 }) }), r.firmware && t('Micrologiciel : {v}', { v: r.firmware })].filter(Boolean).join(' · ')}</p>
      )}
      {!r.supported && <p className="bad">{t('Ce navigateur n’a pas le Bluetooth (Chrome sur ordinateur, ou Bluefy sur iPad).')}</p>}
      {r.error && <p className="bad">{now(r.error)}</p>}
      {r.status === 'on' && (
        <>
          <Row label={t('Phrases gardées sur le robot')}>
            <button type="button" className="btn" onClick={storeSounds} disabled={r.sounds.status === 'storing' || s.models.tts.status !== 'ready'}>{r.sounds.status === 'ready' ? t('Les enregistrer à nouveau') : t('Enregistrer les 3 phrases')}</button>
            <button type="button" className="btn" onClick={refreshStored}>{t('Relire les fichiers')}</button>
            {r.files.some((f) => f.mine && !storedPlan(s.lang).some((p) => p.name === f.name)) && <button type="button" className="btn" onClick={deleteOldSounds}>{t('Effacer les anciens sons')}</button>}
          </Row>
          {r.sounds.text && <p className="muted small">{r.sounds.text}</p>}
        </>
      )}
    </>
  );
}

const SLIDERS = [
  ['redemptionMs', m('Silence qui termine une phrase'), 300, 2000, 50, 'ms'],
  ['preSpeechPadMs', m('Son gardé avant la voix'), 0, 1000, 50, 'ms'],
  ['minSpeechMs', m('Phrase la plus courte'), 100, 1500, 50, 'ms'],
  ['positiveSpeechThreshold', m('Sensibilité (seuil de parole)'), 0.2, 0.9, 0.05, ''],
];

function Listening({ s }) {
  return (
    <>
      <div className="grid">
        {SLIDERS.map(([k, label, min, max, step, unit]) => (
          <label key={k}>{t('{label} :', { label: t(label) })} <b>{s.settings[k]} {unit}</b><input type="range" min={min} max={max} step={step} value={s.settings[k]} onChange={(e) => setSettings({ [k]: +e.target.value, ...(k === 'positiveSpeechThreshold' ? { negativeSpeechThreshold: Math.max(0.1, +e.target.value - 0.15) } : {}) })} /></label>
        ))}
        <label>{t('Pause permise après « Thymio » seul :')} <b>{s.settings.afterNameMs} ms</b><input type="range" min={0} max={6000} step={250} value={s.settings.afterNameMs} onChange={(e) => setSettings({ afterNameMs: +e.target.value })} /></label>
      </div>
      <p className="muted small">{t('Les quatre premiers réglages servent à la prochaine écoute (arrête puis relance le micro) ; la pause après « Thymio » tout de suite.')}</p>
    </>
  );
}

function Trials({ s }) {
  const fileRef = useRef(null);
  const [info, setInfo] = useState('');
  const withFile = async (fn) => {
    const f = fileRef.current?.files?.[0];
    if (!f) return setInfo(t('Choisis d’abord un fichier son.'));
    const audio = await decodeTo16k(await f.arrayBuffer());
    setInfo(`${f.name} : ${num(audio.length / 16000, { digits: 1, min: 1 })} s`);
    await fn(audio);
  };
  return (
    <>
      <Row label={t('Phrase d’essai')}>
        <select value="" onChange={(e) => { if (e.target.value !== '') sayTyped(`Thymio, ${TESTS[s.lang][+e.target.value].text}`); }} disabled={s.models.llm.status !== 'ready' || s.models.tts.status !== 'ready'}>
          <option value="">{t('choisir…')}</option>
          {TESTS[s.lang].map((x, i) => <option key={i} value={i}>{x.text}</option>)}
        </select>
      </Row>
      <Row label={t('Un enregistrement')}>
        <input ref={fileRef} type="file" accept="audio/*" />
        <button type="button" className="btn" onClick={() => withFile(feedAudio)} disabled={s.models.stt.status !== 'ready'}>{t('Donner vite')}</button>
        <button type="button" className="btn" onClick={() => withFile(playAsMicrophone)} disabled={s.models.stt.status !== 'ready'}>{t('Jouer comme un micro')}</button>
      </Row>
      {info && <p className="muted small">{info}</p>}
    </>
  );
}

const DECISION = { command: m('pour le robot'), 'name-only': m('le prénom seul'), ignore: m('pas pour le robot'), busy: m('robot occupé'), error: m('problème') };

function Journal({ s }) {
  if (!s.sentences.length) return <p className="muted small">{t('Rien pour le moment.')}</p>;
  return (
    <ul className="journal">
      {s.sentences.map((item) => (
        <li key={item.id}>
          <details>
            <summary><span className="badge">{DECISION[item.decision.type] ? t(DECISION[item.decision.type]) : item.decision.type}</span> {item.text || now(item.decision.text)}</summary>
            {item.result?.code && <pre>{item.result.code.trim()}</pre>}
            {item.result?.say && <p>{t('réponse : {text}', { text: item.result.say })}</p>}
            {item.result?.problems?.length > 0 && <p className="bad">{item.result.problems.map(problemText).join(' · ')}</p>}
            {item.result?.notes?.map((n, i) => <p key={i} className="muted small">{now(n)}</p>)}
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
      <section className="modal" role="dialog" aria-modal="true" aria-label={t('Paramètres')}>
        <header className="modal-head">
          <h2>{t('Paramètres')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Fermer')}><Icon name="close" /></button>
        </header>
        <Row label={t('Langue')}>
          <Seg value={s.lang} options={Object.entries(LANGS).map(([k, v]) => [k, v.name])} onChange={setLang} />
        </Row>
        <Row label={t('Apparence')}>
          <Seg value={s.theme} options={[['auto', t('Auto')], ['light', t('Clair')], ['dark', t('Sombre')]]} onChange={setTheme} />
        </Row>
        <Row label={t('Montrer le programme (mode Assistant)')}>
          <Seg value={s.showProgram} options={[[true, t('Oui')], [false, t('Non')]]} onChange={setShowProgram} />
        </Row>
        <Row label={t('Lien vers l’application')}>
          <button type="button" className="btn" onClick={() => onShowLink('web')}><Icon name="qr" size={16} />{t('Code QR générique')}</button>
          <button type="button" className="btn" onClick={() => onShowLink('ios')}><Icon name="qr" size={16} />iOS · Bluefy</button>
        </Row>
        <p className="muted small">{t('Affiche en plein écran un code QR à scanner avec la caméra d’un autre appareil. Le code générique ouvre son navigateur ; le code Bluefy ouvre Bluefy (à installer) sur iPad et iPhone. L’application a besoin d’environ 1,5 Go de modèles : elle n’a pas été essayée sur tablette ni téléphone. Adresse :')} <a className="app-link" href={APP_URL} target="_blank" rel="noopener noreferrer">{APP_URL.replace(/^https:\/\//, '')}</a></p>
        <h3>{t('Robot')}</h3>
        <Robot s={s} />
        <details><summary>{t('Modèles')}</summary><Models s={s} /></details>
        <details><summary>{t('Écoute')}</summary><Listening s={s} /></details>
        <details><summary>{t('Essayer sans parler')}</summary><Trials s={s} /></details>
        <details><summary>{t('Journal des phrases')}</summary><Journal s={s} /></details>
      </section>
    </div>
  );
}
