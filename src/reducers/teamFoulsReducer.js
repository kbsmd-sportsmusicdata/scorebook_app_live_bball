import { RULES } from '../rules/ncaa.js';
import { activeEvents } from './voids.js';

// Pure function over events[]: team fouls THIS quarter + bonus flags.
//
// NCAA women's (src/rules/ncaa.js):
//   - team fouls reset at the start of each regulation quarter;
//   - overtime is an extension of the 4th quarter, so Q4's count carries into
//     every OT period (no reset at an OT PERIOD_START);
//   - offensive fouls, flagrants and technicals all count toward the team
//     total; the bonus (2 FTs) starts with the team's 5th foul.
//
// Returns:
//   {
//     period,                    // current period (null before the opener)
//     teamFouls: { home, away }, // fouls COMMITTED by each team in the count window
//     bonus: { home, away },     // bonus.home === home SHOOTS bonus FTs
//   }                            //   (i.e. away's fouls reached the threshold)

export function countsTowardTeamFouls(payload) {
  const c = RULES.countsTowardTeamFouls;
  switch (payload?.foulType) {
    case 'offensive':
      return c.offensive;
    case 'technical':
      if (payload.source === 'excessiveTimeout') return c.teamTechnical;
      if (payload.coach) return c.coachTechnical;
      return c.technical;
    case 'flagrant1':
      return c.flagrant1;
    case 'flagrant2':
      return c.flagrant2;
    default:
      return c.personal;
  }
}

export function resetsTeamFouls(period) {
  if (!RULES.teamFouls.resetEachQuarter) return period === 1;
  if (period > RULES.periods && RULES.teamFouls.overtimeIsExtensionOfQ4) return false;
  return true;
}

export function teamFoulsReducer(events) {
  let period = null;
  let fouls = { home: 0, away: 0 };

  for (const event of activeEvents(events)) {
    if (event.type === 'PERIOD_START') {
      period = event.period;
      if (resetsTeamFouls(event.period)) fouls = { home: 0, away: 0 };
    } else if (event.type === 'FOUL') {
      if ((event.team === 'home' || event.team === 'away') && countsTowardTeamFouls(event.payload)) {
        fouls[event.team] += 1;
      }
    }
  }

  const inBonus = (committedBy) => fouls[committedBy] >= RULES.bonus.atTeamFouls;
  return {
    period,
    teamFouls: { ...fouls },
    bonus: { home: inBonus('away'), away: inBonus('home') },
  };
}
