// An order was given and there was no robot to carry it out: said loudly, with what to do about it. The same in both modes.
import { connectToRobot } from '../assistant.js';
import { NO_ROBOT } from '../chain.js';
import { Icon } from './common.jsx';

export const notRun = (item) => !!item?.result?.notes?.includes(NO_ROBOT);

export default function NoRobot({ robot }) {
  const on = robot.status === 'on';                // (connected since: only the sentence is left to say again)
  return (
    <div className="no-robot" role="alert">
      <Icon name="warning" size={30} />
      <div>
        <b>Le robot n’est pas connecté</b>
        <p>Ton ordre n’a pas été exécuté.</p>
        {on && <p>Il est connecté maintenant : redis ton ordre.</p>}
        {!on && robot.supported && (
          <>
            <p>Connecte le robot, puis redis ton ordre.</p>
            <button type="button" className="btn primary" onClick={connectToRobot} disabled={robot.status === 'connecting'}>
              <Icon name="bluetooth" size={16} />{robot.status === 'connecting' ? 'Connexion…' : 'Connecter le robot'}
            </button>
          </>
        )}
        {!on && !robot.supported && <p>Ce navigateur ne peut pas se connecter au robot : ouvre la page avec Chrome.</p>}
        {robot.error && !on && <p className="small">{robot.error}</p>}
      </div>
    </div>
  );
}
