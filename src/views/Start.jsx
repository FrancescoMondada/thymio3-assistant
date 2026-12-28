// Transparent mode: how to start, shown as long as no attempt has been made. The steps tick themselves.
import { trace, missingBytes } from '../assistant.js';
import { isAttempt } from '../trace.js';
import { size } from '../team.js';
import { gpuProblem } from '../models.js';
import { t } from '../i18n.js';
import { rich } from '../ui/common.jsx';

export default function Start({ s }) {
  if (trace.sentences.some(isAttempt) || gpuProblem(s.env, s.models.llm.id)) return null;     // (how to start: not on a computer that cannot)
  const ready = ['stt', 'llm', 'tts'].every((k) => s.models[k].status === 'ready');
  const loading = ['stt', 'llm', 'tts'].some((k) => s.models[k].status === 'loading');
  const listening = s.ears.status === 'on';
  const missing = missingBytes(s);
  const now = listening && ready ? 1 : 0;
  const steps = [
    [t('Démarrer'), <>{rich(t('Appuie sur le **bouton rond** avec le micro, ci-dessus.'))}{!ready && <> {missing ? t('La première fois, les modèles se chargent (≈ {size} à télécharger) : attends la fin.', { size: size(missing) }) : t('La première fois, les modèles se chargent : attends la fin.')}</>}{loading && <> <b>{t('Chargement en cours…')}</b></>}</>],
    [t('Parler'), rich(t('Dis **« Thymio, avance de dix centimètres »** (un ordre) ou **« Thymio, comment tu t’appelles ? »** (une question), en une seule phrase.'))],
    [t('Observer'), t('L’analyse apparaît ci-dessous. Clique sur un bloc ou sur une ligne du graphe pour voir ce qu’il a fait.')],
  ];
  return (
    <section className="howto" aria-label={t('Comment démarrer')}>
      <h2>{t('Comment démarrer')}</h2>
      <ol>
        {steps.map(([title, text], i) => (
          <li key={title} className={i < now ? 'done' : i === now ? 'now' : ''}>
            <span className="num">{i < now ? '✓' : i + 1}</span>
            <div><b className="title">{title}</b><p>{text}</p></div>
          </li>
        ))}
      </ol>
      {s.robot.status !== 'on' && <p className="muted">{t('Facultatif : « Connecter le robot », en haut à droite. Sans robot, la voix sort sur l’ordinateur et les ordres ne sont pas exécutés.')}</p>}
    </section>
  );
}
