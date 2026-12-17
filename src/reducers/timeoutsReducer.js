import { RULES } from '../rules/ncaa.js';
import { activeEvents } from './voids.js';
import { currentPeriod } from '../writers/appendEvent.js';

// Pure function over events[]: charged timeouts remaining per team.
//
// NCAA women's (Rule 5-14.9 / 5-14.10): the allotment is per GAME, not per
// half — 3 thirty-second + 1 full (media format) or + 2 full (non-media).
// Each overtime adds one more 30-second timeout on top of whatever is unused.
// Media timeouts are charged to neither team; excessive timeouts never
// decrement (there was nothing left — they cost a team technical instead).

export function timeoutAllotment(period) {
  const base = RULES.timeouts[RULES.timeouts.format];
  const otPeriodsStarted = period != null && period > RULES.periods ? period - RULES.periods : 0;
  return {
    thirty: base.thirty + otPeriodsStarted * RULES.timeouts.overtimeExtraThirty,
    full: base.full,
  };
}

export function timeoutsReducer(events) {
  const active = activeEvents(events);
  const period = currentPeriod(active);
  const allotment = timeoutAllotment(period);

  const used = { home: { thirty: 0, full: 0 }, away: { thirty: 0, full: 0 } };
  let mediaThisPeriod = 0;

  for (const event of active) {
    if (event.type !== 'TIMEOUT') continue;
    const toType = event.payload?.toType;
    if ((toType === 'thirty' || toType === 'full') && (event.team === 'home' || event.team === 'away')) {
      used[event.team][toType] += 1;
    }
    if (toType === 'media' && event.period === period) mediaThisPeriod += 1;
  }

  const side = (team) => {
    const thirty = Math.max(0, allotment.thirty - used[team].thirty);
    const full = Math.max(0, allotment.full - used[team].full);
    return { thirty, full, remaining: thirty + full };
  };

  return {
    period,
    allotment,
    home: side('home'),
    away: side('away'),
    mediaAvailableThisPeriod:
      period != null && period <= RULES.periods && mediaThisPeriod < RULES.timeouts.mediaTimeout.perQuarter,
  };
}
