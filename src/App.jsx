// The shell: the top bar (the app's icon, which opens the settings, as in the other Thymio apps; the mode; the robot), one of the two modes,
// and the settings panel.
import { useCallback, useEffect, useState } from 'react';
import { store, setMode, setView, connectToRobot, disconnectFromRobot, nextStep } from './assistant.js';
import { charge } from './battery.js';
import { t, now, num } from './i18n.js';
import Assistant from './views/Assistant.jsx';
import Journey from './views/Journey.jsx';
import Start from './views/Start.jsx';
import Counter from './views/Counter.jsx';
import Memory from './views/Memory.jsx';
import Settings from './views/Settings.jsx';
import QrShow from './ui/QrShow.jsx';
import { APP_LINKS } from './share.js';
import Talk from './ui/Talk.jsx';
import Safe from './ui/Safe.jsx';
import { Icon, useStore } from './ui/common.jsx';

export default function App() {
  const s = useStore();
  const [settings, setSettingsOpen] = useState(false);
  const close = useCallback(() => setSettingsOpen(false), []);
  const [qr, setQr] = useState(null);                  // 'web' | 'ios': the QR code of the application, over the page
  const closeQr = useCallback(() => setQr(null), []);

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
    <div className="app" lang={s.lang}>
      <header className="top">
        <div className="brand">
          <button type="button" className="logo" onClick={() => setSettingsOpen(true)} aria-label={t('Paramètres')} title={t('Paramètres (D)')} aria-haspopup="dialog"><Icon name="robot" size={22} /></button>
          <h1>Thymio assistant</h1>
        </div>
        <nav className="seg big" aria-label={t('Mode')}>
          {[['assistant', t('Assistant')], ['transparent', t('Transparent')]].map(([mode, label]) => <button key={mode} type="button" className={s.mode === mode ? 'on' : ''} aria-pressed={s.mode === mode} onClick={() => setMode(mode)}>{label}</button>)}
        </nav>
        <div className="top-end">
          {r.status === 'on' ? (
            <>
              <div className="robot-chip on" title={r.battery != null ? t('Batterie {v} V, lue à la connexion', { v: num(r.battery, { digits: 2, min: 2 }) }) : undefined}>
                <span className="dot" />
                <span className="robot-info">
                  <b>{r.name}</b>
                  {(r.battery != null || r.firmware) && <small>{r.battery != null && <span>{t('batterie {n} %', { n: charge(r.battery) })}</span>}{r.firmware && <span className="fw">{t('micrologiciel {v}', { v: r.firmware })}</span>}</small>}
                </span>
              </div>
              <button type="button" className="btn" onClick={disconnectFromRobot}>{t('Déconnecter')}</button>
            </>
          ) : <button type="button" className="robot-chip" onClick={connectToRobot} disabled={!r.supported || r.status === 'connecting'} title={now(r.error) ?? ''}><Icon name="bluetooth" size={16} />{r.status === 'connecting' ? t('Connexion…') : t('Connecter le robot')}</button>}
        </div>
      </header>

      <Safe key={s.mode}>
        {transparent ? (
          <main className="transparent">
            <Counter s={s} />
            <Talk s={s} compact />
            <Start s={s} />
            <nav className="subtabs" aria-label={t('Que regarder ?')}>
              {[['journey', t('Analyse du traitement')], ['memory', t('Modèles et mémoire')]].map(([view, label]) => <button key={view} type="button" className={s.view === view ? 'on' : ''} aria-pressed={s.view === view} onClick={() => setView(view)}>{label}</button>)}
            </nav>
            {s.view === 'journey' ? <Journey s={s} /> : <Memory s={s} />}
          </main>
        ) : <Assistant s={s} />}
      </Safe>

      {settings && <Settings s={s} onClose={close} onShowLink={(kind) => { setSettingsOpen(false); setQr(kind); }} />}
      {qr && <QrShow text={APP_LINKS[qr]} label={qr === 'ios' ? t('Code QR pour Bluefy (iPad, iPhone)') : t('Code QR de l’application')} onClose={closeQr} />}
    </div>
  );
}
