// The shell: the top bar (mode, robot, settings), one of the two modes, and the settings panel.
import { useCallback, useEffect, useState } from 'react';
import { store, setMode, setView, connectToRobot, nextStep } from './assistant.js';
import Assistant from './views/Assistant.jsx';
import Journey from './views/Journey.jsx';
import Start from './views/Start.jsx';
import Memory from './views/Memory.jsx';
import Settings from './views/Settings.jsx';
import Talk from './ui/Talk.jsx';
import { Icon, useStore } from './ui/common.jsx';

export default function App() {
  const s = useStore();
  const [settings, setSettingsOpen] = useState(false);
  const close = useCallback(() => setSettingsOpen(false), []);

  useEffect(() => {
    if (s.theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = s.theme;
  }, [s.theme]);

  useEffect(() => {
    const on = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
      if (e.key === 'd' || e.key === 'D') setSettingsOpen((v) => !v);
      else if (e.key === ' ' && store.get().step.pending) { e.preventDefault(); nextStep(); }      // (also with a button in focus)
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const r = s.robot;
  const transparent = s.mode === 'transparent';
  return (
    <div className="app" lang="fr">
      <header className="top">
        <div className="brand"><span className="logo"><Icon name="robot" size={22} /></span><h1>Thymio assistant</h1></div>
        <nav className="seg big" aria-label="Mode">
          {[['assistant', 'Assistant'], ['transparent', 'Transparent']].map(([mode, label]) => <button key={mode} type="button" className={s.mode === mode ? 'on' : ''} aria-pressed={s.mode === mode} onClick={() => setMode(mode)}>{label}</button>)}
        </nav>
        <div className="top-end">
          {r.status === 'on'
            ? <button type="button" className="robot-chip on" onClick={() => setSettingsOpen(true)}><span className="dot" />{r.name}</button>
            : <button type="button" className="robot-chip" onClick={connectToRobot} disabled={!r.supported || r.status === 'connecting'} title={r.error ?? ''}><Icon name="bluetooth" size={16} />{r.status === 'connecting' ? 'Connexion…' : 'Connecter le robot'}</button>}
          <button type="button" className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Paramètres" title="Paramètres (D)"><Icon name="sliders" /></button>
        </div>
      </header>

      {transparent ? (
        <main className="transparent">
          <Talk s={s} compact />
          <Start s={s} />
          <nav className="subtabs" aria-label="Que regarder ?">
            {[['journey', 'Analyse du traitement'], ['memory', 'Modèles et mémoire']].map(([view, label]) => <button key={view} type="button" className={s.view === view ? 'on' : ''} aria-pressed={s.view === view} onClick={() => setView(view)}>{label}</button>)}
          </nav>
          {s.view === 'journey' ? <Journey s={s} /> : <Memory s={s} />}
        </main>
      ) : <Assistant s={s} />}

      {settings && <Settings s={s} onClose={close} />}
    </div>
  );
}
