// An order was given and there was no robot to carry it out: said loudly, with what to do about it. The same in both modes.
import { connectToRobot } from '../assistant.js';
import { t, now } from '../i18n.js';
import { Icon } from './common.jsx';

export const notRun = (item) => !!item?.result?.notRun;

// An order that stopped before anything was made of it: the reason, where the attempt is read.
export function Stopped({ reason, robot }) {
  return (
    <div className="no-robot" role="alert">
      <Icon name="warning" size={30} />
      <div>
        <b>{t('Ton ordre n’a pas été traité')}</b>
        <p>{reason}</p>
        {robot.status !== 'on' && <p>{t('Et le robot n’est pas connecté : « Connecter le robot », en haut à droite.')}</p>}
      </div>
    </div>
  );
}

export default function NoRobot({ robot }) {
  const on = robot.status === 'on';                // (connected since: only the sentence is left to say again)
  return (
    <div className="no-robot" role="alert">
      <Icon name="warning" size={30} />
      <div>
        <b>{t('Le robot n’est pas connecté')}</b>
        <p>{t('Ton ordre n’a pas été exécuté.')}</p>
        {on && <p>{t('Il est connecté maintenant : redis ton ordre.')}</p>}
        {!on && robot.supported && (
          <>
            <p>{t('Connecte le robot, puis redis ton ordre.')}</p>
            <button type="button" className="btn primary" onClick={connectToRobot} disabled={robot.status === 'connecting'}>
              <Icon name="bluetooth" size={16} />{robot.status === 'connecting' ? t('Connexion…') : t('Connecter le robot')}
            </button>
          </>
        )}
        {!on && !robot.supported && <p>{t('Ce navigateur ne peut pas se connecter au robot : ouvre la page avec Chrome.')}</p>}
        {robot.error && !on && <p className="small">{now(robot.error)}</p>}
      </div>
    </div>
  );
}
