// The assistant: a calm screen. The button, the conversation, and only what is useful.
import { storeSounds } from '../assistant.js';
import Talk from '../ui/Talk.jsx';
import NoRobot, { notRun } from '../ui/NoRobot.jsx';
import { Icon } from '../ui/common.jsx';

function reply(item, showProgram) {
  const r = item.result;
  if (item.error) return { text: 'Je n’ai pas réussi.', small: item.error, bad: true };
  if (!r) return { text: '…', pending: true };
  if (r.kind === 'answer') return { text: r.say };
  if (r.kind === 'refused') return { text: 'Je ne sais pas faire ça.', bad: true };
  if (notRun(item)) return { noRobot: true, code: showProgram ? r.code?.trim() : null };
  return { text: r.said || 'D’accord !', code: showProgram ? r.code?.trim() : null, small: r.notes?.[0] };
}

function Exchange({ item, showProgram, robot }) {
  if (item.decision.type === 'ignore') return item.text ? <div className="aside">pas pour moi : « {item.text} »</div> : null;
  if (item.decision.type === 'name-only') return <><div className="bubble me">{item.text}</div><div className="bubble robot">Oui ?</div></>;
  if (item.decision.type === 'error') return <div className="bubble robot bad">{item.decision.text}</div>;
  if (item.decision.type !== 'command') return null;
  const a = reply(item, showProgram);
  return (
    <>
      <div className="bubble me">{item.text}</div>
      {a.noRobot ? (
        <>
          <NoRobot robot={robot} />
          {a.code && <div className="bubble robot"><pre>{a.code}</pre></div>}
        </>
      ) : (
        <div className={`bubble robot ${a.bad ? 'bad' : ''} ${a.pending ? 'pending' : ''}`}>
          {a.text}
          {a.code && <pre>{a.code}</pre>}
          {a.small && <small>{a.small}</small>}
        </div>
      )}
    </>
  );
}

export default function Assistant({ s }) {
  // the last exchanges, oldest first; what was not for the robot is shown only while it is the latest thing
  const shown = s.sentences.filter((x, i) => x.decision.type === 'command' || x.decision.type === 'name-only' || x.decision.type === 'error' || (x.decision.type === 'ignore' && i === 0)).slice(0, 3).reverse();
  const missingPhrases = s.robot.status === 'on' && s.robot.sounds.status !== 'ready' && s.models.tts.status === 'ready';
  return (
    <main className="assistant">
      <Talk s={s} />
      {missingPhrases && (
        <div className="notice">
          <span>{s.robot.sounds.status === 'storing' ? s.robot.sounds.text : 'Le robot n’a pas encore ses trois phrases (« Je réfléchis »…).'}</span>
          {s.robot.sounds.status !== 'storing' && <button type="button" className="btn" onClick={storeSounds}>Les enregistrer sur le robot</button>}
        </div>
      )}
      {s.robot.status !== 'on' && <div className="hint-line"><Icon name="robot" size={16} />Sans robot, les réponses sortent sur l’ordinateur et les ordres ne sont pas exécutés.</div>}
      <div className="chat" aria-live="polite">
        {shown.map((item) => <Exchange key={item.id} item={item} showProgram={s.showProgram} robot={s.robot} />)}
      </div>
    </main>
  );
}
