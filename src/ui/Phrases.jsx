// The robot's three phrases are written by themselves (phrases.js): both screens say so while it happens, and offer another try if it failed.
import { storeSounds } from '../assistant.js';
import { t } from '../i18n.js';

export default function Phrases({ s }) {
  const { status, sounds } = s.robot;
  if (status !== 'on' || (sounds.status !== 'storing' && !sounds.failed)) return null;
  return (
    <div className="notice" role="status">
      <span>{sounds.text}</span>
      {sounds.failed && <button type="button" className="btn" onClick={storeSounds}>{t('Réessayer')}</button>}
    </div>
  );
}
