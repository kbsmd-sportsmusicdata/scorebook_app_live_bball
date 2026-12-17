import { RULES } from '../rules/ncaa.js';
import { teamFoulsReducer, countsTowardTeamFouls } from '../reducers/teamFoulsReducer.js';
import { onCourtAsOf } from '../reducers/onCourtReducer.js';

// The foul wizard's decision logic, pure and UI-free, for NCAA D-I women's
// basketball. Every number comes from src/rules/ncaa.js.
//
// resolveFoul(answers, ctx) → {
//   foulPayload,           // payload for the FOUL event
//   freeThrows: { count, shooterRule, defaultShooterId, pool, context } | null,
//   possession,            // display string for the scorer, not an event
// }
//
// answers: { team, playerId, foulType, coach?, shooting?, made?, shotValue?,
//            fouledPlayer?, onMissedThree? }
// ctx: { game } (events + rosters)

const opponent = (team) => (team === 'home' ? 'away' : 'home');

function shooterPool(game, team) {
  return onCourtAsOf(game.events, game.rosters)[team];
}

// Would this foul (once committed) put the fouling team in the bonus? The
// count includes the foul being committed (bonus "beginning with the fifth").
export function foulPutsInBonus(game, team, payload) {
  const current = teamFoulsReducer(game.events);
  const after = current.teamFouls[team] + (countsTowardTeamFouls(payload) ? 1 : 0);
  return after >= RULES.bonus.atTeamFouls;
}

export function resolveFoul(answers, { game }) {
  const { team, foulType } = answers;
  const shootingTeam = opponent(team);
  const base = { foulType };

  if (foulType === 'offensive') {
    // Counts as a personal AND team foul, but never awards FTs (Rule 8-2.1).
    return {
      foulPayload: base,
      freeThrows: null,
      possession: 'Possession flips — throw-in (offensive fouls never shoot FTs). Also counts as a turnover.',
    };
  }

  if (foulType === 'personal' && !answers.shooting) {
    const payload = { ...base, shooting: false };
    const inBonus = foulPutsInBonus(game, team, payload);
    return {
      foulPayload: payload,
      freeThrows: inBonus
        ? {
            count: RULES.bonus.freeThrows,
            shooterRule: 'fouledPlayer',
            defaultShooterId: answers.fouledPlayer ?? null,
            pool: shooterPool(game, shootingTeam),
            context: 'bonus',
          }
        : null,
      possession: inBonus ? `Bonus — ${RULES.bonus.freeThrows} free throws` : 'No free throws — throw-in',
    };
  }

  if (foulType === 'personal' && answers.shooting && answers.made) {
    // And-one: basket already logged from the scoring surface; exactly 1 FT.
    return {
      foulPayload: { ...base, shooting: true, andOne: true, fouledPlayer: answers.fouledPlayer },
      freeThrows: {
        count: RULES.andOneFreeThrows,
        shooterRule: 'fouledPlayer',
        defaultShooterId: answers.fouledPlayer,
        pool: shooterPool(game, shootingTeam),
        context: 'andOne',
      },
      possession: 'Basket counts + 1 free throw',
    };
  }

  if (foulType === 'personal' && answers.shooting) {
    // Missed attempt: FTs equal the shot value. No SHOT_MISSED is logged — a
    // fouled, missed try is not a field-goal attempt.
    return {
      foulPayload: { ...base, shooting: true, shotValue: answers.shotValue, made: false, fouledPlayer: answers.fouledPlayer },
      freeThrows: {
        count: answers.shotValue,
        shooterRule: 'fouledPlayer',
        defaultShooterId: answers.fouledPlayer,
        pool: shooterPool(game, shootingTeam),
        context: 'shootingFoul',
      },
      possession: `${answers.shotValue} free throws`,
    };
  }

  if (foulType === 'technical') {
    return {
      foulPayload: answers.coach ? { ...base, coach: true } : base,
      freeThrows: {
        count: RULES.technicals.freeThrows,
        shooterRule: 'anyInGame',
        defaultShooterId: null,
        pool: shooterPool(game, shootingTeam),
        context: 'technical',
      },
      possession: RULES.technicals.resume,
    };
  }

  if (foulType === 'flagrant1' || foulType === 'flagrant2') {
    const cfg = foulType === 'flagrant1' ? RULES.flagrant.FF1 : RULES.flagrant.FF2;
    return {
      foulPayload: { ...base, fouledPlayer: answers.fouledPlayer ?? null, ...(answers.onMissedThree ? { onMissedThree: true } : {}) },
      freeThrows: {
        count: answers.onMissedThree ? cfg.freeThrowsOnMissedThree : cfg.freeThrows,
        shooterRule: 'anyInGame',
        defaultShooterId: answers.fouledPlayer ?? null,
        pool: shooterPool(game, shootingTeam),
        context: foulType,
      },
      possession: RULES.flagrant.resume,
    };
  }

  throw new Error(`Unresolvable foul answers: ${JSON.stringify(answers)}`);
}

// Assemble the full undo-group for a resolved foul: the FOUL event, any
// pre-FT substitution (the fouled shooter is disqualified/ejected, so a
// substitute shoots — Rule 8-3.2.c; SUB logged BEFORE the FTs), then the FT
// events as the scorer recorded them.
export function buildFoulGroup({ answers, resolution, ftResults = [], preFtSub = null }) {
  const inputs = [
    { type: 'FOUL', team: answers.team, playerId: answers.playerId, payload: resolution.foulPayload },
  ];

  if (preFtSub) {
    inputs.push(
      { type: 'SUB_OUT', team: preFtSub.team, playerId: preFtSub.out, payload: {} },
      { type: 'SUB_IN', team: preFtSub.team, playerId: preFtSub.in, payload: { ftSubstitute: true } },
    );
  }

  const shootingTeam = opponent(answers.team);
  ftResults.forEach((result, i) => {
    inputs.push({
      type: result.made ? 'FT_MADE' : 'FT_MISSED',
      team: shootingTeam,
      playerId: result.shooterId,
      payload: { attemptOf: { n: i + 1, of: ftResults.length }, context: resolution.freeThrows?.context ?? 'bonus' },
    });
  });

  return inputs;
}

// The excessive-timeout team technical's ONLY entry point: the TIMEOUT flow,
// once timeoutsReducer reports zero remaining. Emits the linked TIMEOUT +
// team-technical FOUL (no individual is charged — playerId null) and the
// technical's FTs.
export function buildExcessiveTimeoutGroup({ team, ftResults = [] }) {
  const inputs = [
    { type: 'TIMEOUT', team, payload: { toType: 'excessive' } },
    { type: 'FOUL', team, playerId: null, payload: { foulType: 'technical', source: 'excessiveTimeout' } },
  ];
  ftResults.forEach((result, i) => {
    inputs.push({
      type: result.made ? 'FT_MADE' : 'FT_MISSED',
      team: opponent(team),
      playerId: result.shooterId,
      payload: { attemptOf: { n: i + 1, of: ftResults.length }, context: 'technical' },
    });
  });
  return inputs;
}
