// A QR code over the whole page and as large as the screen allows, for the other screens of the room to scan. A touch anywhere (or Esc) puts it
// away. White with a quiet zone of four modules, whatever the theme: a camera reads dark on light.
import { useEffect, useMemo } from 'react';
import { qrMatrix, qrPath } from '../qr.js';
import { t } from '../i18n.js';
import { Icon } from './common.jsx';

const QUIET = 4;

export default function QrShow({ text, label, onClose }) {
  const code = useMemo(() => qrMatrix(text), [text]);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const side = code.size + 2 * QUIET;                                  // (an address always fits in a code)
  return (
    <div className="qr-back" role="dialog" aria-modal="true" aria-label={label} onClick={onClose}>
      <div className="qr-card">
        <svg className="qr-code" viewBox={`${-QUIET} ${-QUIET} ${side} ${side}`} shapeRendering="crispEdges" role="img" aria-label={label}>
          <rect x={-QUIET} y={-QUIET} width={side} height={side} fill="#fff" />
          <path d={qrPath(code)} fill="#000" />
        </svg>
      </div>
      <button type="button" className="qr-close" onClick={onClose} aria-label={t('Fermer')}><Icon name="close" size={22} /></button>
    </div>
  );
}
