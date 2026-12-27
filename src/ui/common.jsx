// Small pieces shared by the screens: icons, the store, the sound outline.
import { useSyncExternalStore } from 'react';
import { store } from '../assistant.js';
import { num } from '../i18n.js';

export const useStore = () => useSyncExternalStore(store.subscribe, store.get);

const PATHS = {
  // the blocks of the processing chain
  mic: <path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3" />,
  vad: <path d="M3 11v2M7 8v8M11 4v16M15 7v10M19 10v4" />,
  stt: <path d="M3 10v4M6 6v12M9 9v6M13 7h8M13 12h8M13 17h5" />,
  wake: <path d="M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM14.500 14.500L20 20M8 10h4" />,
  llm: <path d="M5 4.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm0 12a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm7-6a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm7-6a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm0 12a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM6.200 7l4.600 4M6.200 17l4.600-4M13.200 11l4.600-4M13.200 13l4.600 4" />,
  code: <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M9.500 12l2 2 3.500-4" />,
  tts: <path d="M3 7h8M3 12h8M3 17h5M15 10v4M18 6v12M21 9v6" />,
  mp3: <path d="M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M12.500 11v7M10 15.500l2.500 2.500 2.500-2.500" />,
  bluetooth: <path d="M7 7l10 10-5 4V3l5 4L7 17" />,
  robot: <path d="M5 8h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zm7 0V4M9 13h.01M15 13h.01M9 16h6" />,
  // places
  net: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-9 9h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />,
  disk: <path d="M4 6c0-4 16-4 16 0s-16 4-16 0zm0 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0" />,
  chip: <path d="M7 7h10v10H7zM10 3v4m4-4v4m-4 10v4m4-4v4M3 10h4m-4 4h4m10-4h4m-4 4h4" />,
  page: <path d="M4 5h16v11H4zM2 20h20" />,
  // controls
  warning: <path d="M12 4l9 16H3zM12 10v4M12 17h.01" />,
  stop: <path d="M7 7h10v10H7z" fill="currentColor" />,
  play: <path d="M8 5l11 7-11 7z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" />,
  prev: <path d="M17 6l-8 6 8 6zM7 6v12" />,
  next: <path d="M7 6l8 6-8 6zM17 6v12" />,
  qr: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM20 14v2.5M17.5 17.5H20V20M14 20h2" />,
  sliders: <path d="M4 7h10M18 7h2M4 17h4M12 17h8M16 4v6M10 14v6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  keyboard: <path d="M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10" />,
};
PATHS.ble = PATHS.bluetooth;                        // (the id of its block in the chain)

export const Icon = ({ name, size = 22, className = '' }) => (
  <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
);

export function Wave({ values, className = '' }) {
  if (!values?.length) return null;
  const n = values.length;
  return (
    <svg className={`wave ${className}`} viewBox={`0 0 ${n * 4} 100`} preserveAspectRatio="none" aria-hidden="true">
      {values.map((v, i) => { const h = Math.max(2, v * 96); return <rect key={i} x={i * 4} y={50 - h / 2} width="2.6" height={h} rx="1" />; })}
    </svg>
  );
}

export const seconds = (ms) => (ms == null ? '' : ms < 10 ? `< ${num(0.01, { digits: 2 })} s` : `${num(ms / 1000, { digits: ms < 100 ? 2 : 1, min: ms < 100 ? 2 : 1 })} s`);

// **bold** in a translated sentence
export const rich = (text) => text.split('**').map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));
