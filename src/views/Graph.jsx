// Who computes, when, and how much: one lane per processor or link. The length of a line is its time, its thickness the calculations per
// second (estimated, see work.js). Transmission and the robot do not compute for the models: their lines are hatched, all of the same thickness.
import { LANES, laneOf, opOf, stationOfSpan } from '../ops.js';
import { partsOf, powerOf, perSecond } from '../work.js';
import { squeeze } from '../draw.js';
import { seconds } from '../ui/common.jsx';
import { t } from '../i18n.js';

export const drawnOf = (sentence, now) => sentence.spans.filter((x) => x.start != null).map((x) => ({ ...x, end: x.end ?? now }));

// the scales shared by the attempts that are shown, so that they can be compared: the longest, and the strongest
export function scaleOf(sentences, now) {
  let length = 1, power = 1;
  for (const sentence of sentences) {
    const drawn = drawnOf(sentence, now);
    length = Math.max(length, squeeze(drawn).length);
    for (const span of drawn) if (span.status === 'done') for (const part of partsOf(span)) power = Math.max(power, powerOf(part) ?? 0);
  }
  return { length, power };
}

export default function Graph({ sentence, scale, current, onPick, compact = false, enlarge = false, now }) {
  const drawn = drawnOf(sentence, now);
  if (!drawn.length) return null;
  const axis = squeeze(drawn);
  const x = (t) => (100 * axis.at(t)) / scale.length;
  const lanes = compact ? LANES.filter((lane) => drawn.some((span) => laneOf(span) === lane.id)) : LANES;
  const height = compact ? 18 : 46;
  return (
    <div className={`graph ${compact ? 'compact' : ''}`}>
      {lanes.map((lane) => (
        <div className="lane" key={lane.id}>
          <span className="lane-name">{t(lane.name)}</span>
          <div className="lane-track" style={{ height }}>
            {drawn.filter((span) => laneOf(span) === lane.id).flatMap((span) => partsOf(span, span.end).map((part, i) => {
              const power = powerOf(part);
              const unknown = part.calc === undefined && span.status === 'running';
              const share = power == null ? 0 : enlarge ? Math.sqrt(power / scale.power) : power / scale.power;
              const thick = !lane.computes ? height * 0.34 : unknown ? height * 0.34 : Math.max(2.5, share * (height - 4));
              const width = Math.max(0.5, x(part.to) - x(part.from));
              return (
                <button type="button" key={`${span.id}-${i}`} className={`bar ${span.status} ${!lane.computes || unknown ? 'hatched' : ''} ${current?.id === span.id ? 'current' : ''}`}
                  style={{ left: `${x(part.from)}%`, width: `${width}%`, '--c': stationOfSpan(span).colour, '--thick': `${thick}px` }} onClick={() => onPick(span.id)}
                  title={[`${opOf(span)[0]}${part.what ? ` (${t(part.what)})` : ''}`, seconds(part.to - part.from), lane.computes && power != null ? perSecond(power) : null].filter(Boolean).join(' · ')}
                  aria-label={opOf(span)[0]}>
                  <i />
                  {!compact && width > 3 && <span>{span.number}</span>}
                </button>
              );
            }))}
          </div>
        </div>
      ))}
    </div>
  );
}
