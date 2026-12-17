import { RULES } from '../rules/ncaa.js';
import { activeEvents } from './voids.js';

// Pure function over events[]: per-player box-score stats, foul standing,
// DQ and ejection flags. Returns { [playerId]: stats }. Use
// statsFor(stats, playerId) to read a player with no events yet.
//
// Team-level stats with no player (team rebounds, team turnovers) are
// tallied by boxScoreReducer, not here.

export const emptyStats = () => ({
  pts: 0,
  fgm: 0,
  fga: 0,
  fg3m: 0,
  fg3a: 0,
  ftm: 0,
  fta: 0,
  oreb: 0,
  dreb: 0,
  ast: 0,
  tov: 0,
  stl: 0,
  blk: 0,
  fouls: 0, // count toward the 5-foul DQ limit
  technicals: 0,
  flagrant1: 0,
  flagrant2: 0,
  dq: false,
  ejected: false,
});

export const statsFor = (stats, playerId) => stats[playerId] ?? emptyStats();

// The ejection ladder, derived in ONE place: every consumer must call this.
// NCAA Rule 4-13.2: a flagrant 2; two flagrant 1s; two technicals; or one
// technical + one flagrant 1. (Head-coach technicals use the same ladder at
// RULES.technicals.coachEjectionAt — coaches never reach the DQ count.)
export function isEjected(stats) {
  return (
    stats.technicals >= RULES.technicals.ejectionAt ||
    stats.flagrant1 >= RULES.flagrant.FF1.ejectionAt ||
    (RULES.flagrant.FF2.immediateEjection && stats.flagrant2 > 0) ||
    (RULES.flagrant.technicalPlusFF1Ejects && stats.technicals >= 1 && stats.flagrant1 >= 1)
  );
}

// Does this foul add to the player's count toward the foul-out limit?
export function countsTowardPlayerLimit(payload) {
  const c = RULES.countsTowardPlayerLimit;
  switch (payload?.foulType) {
    case 'technical':
      return payload.coach || payload.source === 'excessiveTimeout' ? false : c.technical;
    case 'flagrant1':
      return c.flagrant1;
    case 'flagrant2':
      return c.flagrant2;
    case 'offensive':
      return c.offensive;
    default:
      return c.personal;
  }
}

export function playerStatsReducer(events) {
  const stats = {};
  const forPlayer = (playerId) => {
    if (!stats[playerId]) stats[playerId] = emptyStats();
    return stats[playerId];
  };

  for (const event of activeEvents(events)) {
    if (!event.playerId) continue;
    const s = forPlayer(event.playerId);
    const payload = event.payload ?? {};

    switch (event.type) {
      case 'SHOT_MADE':
        s.pts += payload.points ?? 0;
        s.fgm += 1;
        s.fga += 1;
        if (payload.points === 3) {
          s.fg3m += 1;
          s.fg3a += 1;
        }
        break;
      case 'SHOT_MISSED':
        s.fga += 1;
        if (payload.shotValue === 3) s.fg3a += 1;
        break;
      case 'FT_MADE':
        s.pts += RULES.freeThrowPoints;
        s.ftm += 1;
        s.fta += 1;
        break;
      case 'FT_MISSED':
        s.fta += 1;
        break;
      case 'REBOUND':
        if (payload.offensive) s.oreb += 1;
        else s.dreb += 1;
        break;
      case 'ASSIST':
        s.ast += 1;
        break;
      case 'TURNOVER':
        s.tov += 1;
        break;
      case 'STEAL':
        s.stl += 1;
        break;
      case 'BLOCK':
        s.blk += 1;
        break;
      case 'FOUL': {
        const foulType = payload.foulType;
        if (foulType === 'technical' && !payload.source) s.technicals += 1;
        else if (foulType === 'flagrant1') s.flagrant1 += 1;
        else if (foulType === 'flagrant2') s.flagrant2 += 1;
        if (foulType === 'offensive') s.tov += 1; // an offensive foul is also a turnover (stat convention)
        if (countsTowardPlayerLimit(payload)) s.fouls += 1;
        break;
      }
      default:
        break;
    }
  }

  for (const s of Object.values(stats)) {
    s.dq = s.fouls >= RULES.playerFoulLimit; // fifth foul (Rule 4-12.1)
    s.ejected = isEjected(s);
  }

  return stats;
}
