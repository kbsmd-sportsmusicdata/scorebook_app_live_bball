// NCAA D-I women's basketball scenarios. Each one names the rule it checks in
// the official 2025-26 and 2026-27 NCAA Women's Basketball Rules Book.
import { describe, it, expect } from 'vitest';
import { RULES } from '../src/rules/ncaa.js';
import { appendEvents, appendToLastGroup } from '../src/writers/appendEvent.js';
import { popLastGroup } from '../src/writers/undo.js';
import { teamFoulsReducer } from '../src/reducers/teamFoulsReducer.js';
import { playerStatsReducer, statsFor } from '../src/reducers/playerStatsReducer.js';
import { timeoutsReducer } from '../src/reducers/timeoutsReducer.js';
import { scoreReducer } from '../src/reducers/scoreReducer.js';
import { gamePhaseReducer } from '../src/reducers/gamePhaseReducer.js';
import { boxScoreReducer, formatPct, plusMinusReducer } from '../src/reducers/boxScoreReducer.js';
import { periodLabel } from '../src/reducers/periodLabel.js';
import { resolveFoul, buildFoulGroup, buildExcessiveTimeoutGroup } from '../src/writers/foulWizard.js';
import { promptAfter, answerPrompt } from '../src/writers/statPrompts.js';
import { saveGame, loadSavedGame, clearSavedGame } from '../src/writers/autosave.js';
import { readableColor, normalizeTeams, sortTeams, classShort } from '../src/data/ncaaTeams.js';
import { createGame } from '../src/writers/createGame.js';

const roster = (prefix, n) => Array.from({ length: n }, (_, i) => ({ playerId: `${prefix}${i + 1}`, name: `${prefix}${i + 1}`, jersey: String(i + 1), position: 'G', cls: 'Junior' }));
const rosters = {
  home: { teamId: 't1', name: 'Home', abbr: 'HOM', color: '#111111', starterIds: ['H1', 'H2', 'H3', 'H4', 'H5'], players: roster('H', 8), coaches: [{ coachId: 't1-hc', name: 'Head coach', role: 'Head Coach' }] },
  away: { teamId: 't2', name: 'Away', abbr: 'AWY', color: '#222222', starterIds: ['A1', 'A2', 'A3', 'A4', 'A5'], players: roster('A', 8), coaches: [{ coachId: 't2-hc', name: 'Head coach', role: 'Head Coach' }] },
};
const newGame = () => ({ gameId: 'ncaa-test', meta: { rules: 'NCAA-WBB' }, rosters, events: [] });
const start = (g, period) => appendEvents(g, [{ type: 'PERIOD_START', payload: { period } }]);
const end = (g, period) => appendEvents(g, [{ type: 'PERIOD_END', payload: { period } }]);
const foul = (g, team, playerId, payload = { foulType: 'personal', shooting: false }) =>
  appendEvents(g, [{ type: 'FOUL', team, playerId, payload }]);

describe('rules file: NCAA D-I numbers', () => {
  it('four 10-minute quarters, 5-minute overtime, 30-second shot clock, 5 fouls to DQ', () => {
    expect(RULES.periods).toBe(4);
    expect(RULES.periodMinutes).toBe(10);
    expect(RULES.overtime.minutes).toBe(5);
    expect(RULES.shotClockSeconds).toBe(30);
    expect(RULES.playerFoulLimit).toBe(5);
    expect(RULES.bonus).toMatchObject({ atTeamFouls: 5, freeThrows: 2 });
  });
  it('period labels: Q1 to Q4, then OT, 2OT', () => {
    expect([1, 2, 3, 4, 5, 6].map(periodLabel)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'OT', '2OT']);
  });
});

describe('Rule 8-2: bonus on the 5th team foul of a quarter', () => {
  it('4 fouls: no bonus; the 5th puts the opponent in the bonus with 2 FTs', () => {
    let g = start(newGame(), 1);
    for (let i = 1; i <= 4; i++) g = foul(g, 'away', `A${i}`);
    expect(teamFoulsReducer(g.events).bonus.home).toBe(false);
    const r = resolveFoul({ team: 'away', playerId: 'A5', foulType: 'personal', shooting: false, fouledPlayer: 'H1' }, { game: g });
    expect(r.freeThrows.count).toBe(2);
    g = foul(g, 'away', 'A5');
    expect(teamFoulsReducer(g.events)).toMatchObject({ teamFouls: { away: 5 }, bonus: { home: true } });
  });
  it('a non-shooting foul before the 5th awards no free throws', () => {
    let g = start(newGame(), 1);
    const r = resolveFoul({ team: 'away', playerId: 'A1', foulType: 'personal', shooting: false, fouledPlayer: 'H1' }, { game: g });
    expect(r.freeThrows).toBeNull();
  });
  it('team fouls reset each quarter', () => {
    let g = start(newGame(), 1);
    for (let i = 1; i <= 5; i++) g = foul(g, 'away', `A${i}`);
    g = start(end(g, 1), 2);
    expect(teamFoulsReducer(g.events)).toMatchObject({ teamFouls: { home: 0, away: 0 }, bonus: { home: false } });
  });
  it('Rule 5-9.4: overtime is an extension of Q4, so Q4 team fouls carry into OT', () => {
    let g = start(newGame(), 4);
    for (let i = 1; i <= 5; i++) g = foul(g, 'away', `A${(i % 5) + 1}`);
    g = start(end(g, 4), 5);
    expect(teamFoulsReducer(g.events)).toMatchObject({ teamFouls: { away: 5 }, bonus: { home: true } });
  });
});

describe('offensive fouls', () => {
  it('count as a personal AND team foul and a turnover, but never shoot free throws, even in the bonus', () => {
    let g = start(newGame(), 1);
    for (let i = 1; i <= 5; i++) g = foul(g, 'away', `A${i}`);
    for (let i = 1; i <= 5; i++) g = foul(g, 'home', `H${i}`, { foulType: 'offensive' });
    const r = resolveFoul({ team: 'home', playerId: 'H1', foulType: 'offensive' }, { game: g });
    expect(r.freeThrows).toBeNull();
    expect(teamFoulsReducer(g.events).teamFouls.home).toBe(5);
    expect(statsFor(playerStatsReducer(g.events), 'H1')).toMatchObject({ fouls: 1, tov: 1 });
  });
});

describe('shooting fouls (Rule 10-10)', () => {
  it('and-one gives 1 FT; a missed 2 gives 2; a missed 3 gives 3', () => {
    const g = start(newGame(), 1);
    const base = { team: 'away', playerId: 'A1', foulType: 'personal', shooting: true, fouledPlayer: 'H1' };
    expect(resolveFoul({ ...base, made: true }, { game: g }).freeThrows.count).toBe(1);
    expect(resolveFoul({ ...base, made: false, shotValue: 2 }, { game: g }).freeThrows.count).toBe(2);
    expect(resolveFoul({ ...base, made: false, shotValue: 3 }, { game: g }).freeThrows.count).toBe(3);
  });
});

describe('Rule 4-12: disqualification on the 5th foul', () => {
  it('fouls 1 to 4 keep her in; the 5th disqualifies, and technicals count toward the five', () => {
    let g = start(newGame(), 1);
    for (let i = 0; i < 3; i++) g = foul(g, 'away', 'A1');
    g = foul(g, 'away', 'A1', { foulType: 'technical' });
    expect(statsFor(playerStatsReducer(g.events), 'A1')).toMatchObject({ fouls: 4, dq: false });
    g = foul(g, 'away', 'A1');
    expect(statsFor(playerStatsReducer(g.events), 'A1')).toMatchObject({ fouls: 5, dq: true, ejected: false });
  });
  it('a flagrant 2 does not count toward the five (it ejects instead)', () => {
    let g = start(newGame(), 1);
    g = foul(g, 'away', 'A2', { foulType: 'flagrant2' });
    expect(statsFor(playerStatsReducer(g.events), 'A2')).toMatchObject({ fouls: 0, ejected: true });
  });
});

describe('Rule 4-13.2: ejection ladder', () => {
  const ejectedAfter = (payloads) => {
    let g = start(newGame(), 1);
    for (const p of payloads) g = foul(g, 'away', 'A3', p);
    return statsFor(playerStatsReducer(g.events), 'A3').ejected;
  };
  it('one technical: still in; two technicals: ejected', () => {
    expect(ejectedAfter([{ foulType: 'technical' }])).toBe(false);
    expect(ejectedAfter([{ foulType: 'technical' }, { foulType: 'technical' }])).toBe(true);
  });
  it('two flagrant 1s eject; one technical + one flagrant 1 ejects', () => {
    expect(ejectedAfter([{ foulType: 'flagrant1' }])).toBe(false);
    expect(ejectedAfter([{ foulType: 'flagrant1' }, { foulType: 'flagrant1' }])).toBe(true);
    expect(ejectedAfter([{ foulType: 'technical' }, { foulType: 'flagrant1' }])).toBe(true);
  });
  it('technicals: 2 FTs by any player in the game; flagrants: 2, or 3 on a missed three', () => {
    const g = start(newGame(), 1);
    const tech = resolveFoul({ team: 'away', playerId: 'A1', foulType: 'technical' }, { game: g });
    expect(tech.freeThrows).toMatchObject({ count: 2, shooterRule: 'anyInGame' });
    const ff = resolveFoul({ team: 'away', playerId: 'A1', foulType: 'flagrant1', fouledPlayer: 'H2', onMissedThree: false }, { game: g });
    expect(ff.freeThrows.count).toBe(2);
    const ff3 = resolveFoul({ team: 'away', playerId: 'A1', foulType: 'flagrant1', fouledPlayer: 'H2', onMissedThree: true }, { game: g });
    expect(ff3.freeThrows.count).toBe(3);
  });
  it('a head-coach technical counts as a team foul but never toward a player DQ', () => {
    let g = start(newGame(), 1);
    g = foul(g, 'away', 't2-hc', { foulType: 'technical', coach: true });
    expect(teamFoulsReducer(g.events).teamFouls.away).toBe(1);
    g = foul(g, 'away', 't2-hc', { foulType: 'technical', coach: true });
    expect(statsFor(playerStatsReducer(g.events), 't2-hc')).toMatchObject({ technicals: 2, ejected: true });
  });
});

describe('the foul wizard commits one undo-group', () => {
  it('foul + its FTs undo together', () => {
    let g = start(newGame(), 1);
    const answers = { team: 'away', playerId: 'A1', foulType: 'personal', shooting: true, made: false, shotValue: 2, fouledPlayer: 'H1' };
    const resolution = resolveFoul(answers, { game: g });
    g = appendEvents(g, buildFoulGroup({ answers, resolution, ftResults: [{ made: true, shooterId: 'H1' }, { made: false, shooterId: 'H1' }] }));
    expect(scoreReducer(g.events).home).toBe(1);
    const [remaining] = popLastGroup(g.events);
    expect(remaining).toHaveLength(1);
  });
});

describe('timeouts (Rule 5-14.9 / 5-14.10)', () => {
  it('media game: 3 thirty-second + 1 full per GAME, not per half', () => {
    let g = start(newGame(), 1);
    g = appendEvents(g, [{ type: 'TIMEOUT', team: 'home', payload: { toType: 'thirty' } }]);
    g = start(end(g, 2), 3);
    const t = timeoutsReducer(g.events);
    expect(t.allotment).toEqual({ thirty: 3, full: 1 });
    expect(t.home).toEqual({ thirty: 2, full: 1, remaining: 3 });
  });
  it('each overtime adds one 30-second timeout on top of what is unused', () => {
    let g = start(newGame(), 4);
    for (let i = 0; i < 3; i++) g = appendEvents(g, [{ type: 'TIMEOUT', team: 'away', payload: { toType: 'thirty' } }]);
    g = start(end(g, 4), 5);
    expect(timeoutsReducer(g.events).away.thirty).toBe(1);
    g = start(end(g, 5), 6);
    expect(timeoutsReducer(g.events).away.thirty).toBe(2);
  });
  it('the media timeout is charged to neither team, once per quarter, none in overtime', () => {
    let g = start(newGame(), 1);
    g = appendEvents(g, [{ type: 'TIMEOUT', team: 'league', payload: { toType: 'media' } }]);
    const t = timeoutsReducer(g.events);
    expect(t.home.remaining).toBe(4);
    expect(t.mediaAvailableThisPeriod).toBe(false);
    g = start(end(g, 1), 2);
    expect(timeoutsReducer(g.events).mediaAvailableThisPeriod).toBe(true);
    g = start(end(g, 4), 5);
    expect(timeoutsReducer(g.events).mediaAvailableThisPeriod).toBe(false);
  });
  it('Rule 5-17: an excessive timeout is a team technical, 2 FTs, no player charged', () => {
    let g = start(newGame(), 1);
    g = appendEvents(g, buildExcessiveTimeoutGroup({ team: 'home', ftResults: [{ made: true, shooterId: 'A1' }, { made: true, shooterId: 'A1' }] }));
    expect(scoreReducer(g.events).away).toBe(2);
    expect(teamFoulsReducer(g.events).teamFouls.home).toBe(1);
    expect(timeoutsReducer(g.events).home.remaining).toBe(4);
    expect(g.events.filter((e) => e.type === 'FOUL')[0].playerId).toBeNull();
  });
});

describe('game phase: no sudden death in NCAA', () => {
  it('a second overtime is just another overtime; the game ends only on GAME_END', () => {
    let g = start(newGame(), 6);
    expect(gamePhaseReducer(g.events)).toEqual({ phase: 'live', period: 6 });
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'home', playerId: 'H1', payload: { points: 2 } }]);
    expect(gamePhaseReducer(g.events).phase).toBe('live');
    g = appendEvents(g, [{ type: 'GAME_END', payload: {} }]);
    expect(gamePhaseReducer(g.events).phase).toBe('ended');
  });
});

describe('follow-up prompts (GameChanger style)', () => {
  it('a make asks for an assist from a teammate, never the shooter', () => {
    expect(promptAfter([{ type: 'SHOT_MADE', team: 'home', playerId: 'H1', payload: { points: 2 } }])).toEqual({ kind: 'assist', team: 'home', exclude: 'H1' });
  });
  it('a miss asks block, then rebound; skipping the block still asks for the rebound', () => {
    const p = promptAfter([{ type: 'SHOT_MISSED', team: 'home', playerId: 'H1', payload: { shotValue: 3 } }]);
    expect(p).toEqual({ kind: 'block', team: 'away', shotTeam: 'home' });
    const skipped = answerPrompt(p, { skip: true });
    expect(skipped.inputs).toEqual([]);
    expect(skipped.next).toEqual({ kind: 'rebound', shotTeam: 'home' });
  });
  it('a rebound by the shooting team is offensive; by the other team, defensive; team rebounds have no player', () => {
    const p = { kind: 'rebound', shotTeam: 'home' };
    expect(answerPrompt(p, { side: 'home', playerId: 'H4' }).inputs[0]).toMatchObject({ type: 'REBOUND', team: 'home', playerId: 'H4', payload: { offensive: true } });
    expect(answerPrompt(p, { side: 'away', playerId: null }).inputs[0]).toMatchObject({ type: 'REBOUND', team: 'away', playerId: null, payload: { offensive: false } });
  });
  it('a turnover asks for a steal; a steal asks who lost it', () => {
    expect(promptAfter([{ type: 'TURNOVER', team: 'home', playerId: 'H2', payload: {} }])).toEqual({ kind: 'steal', team: 'away' });
    expect(promptAfter([{ type: 'STEAL', team: 'away', playerId: 'A2', payload: {} }])).toEqual({ kind: 'lostBall', team: 'home' });
  });
  it('a missed LAST free throw on a live ball asks for the rebound; a technical FT does not', () => {
    const ft = (context, n, of) => ({ type: 'FT_MISSED', team: 'home', playerId: 'H1', payload: { attemptOf: { n, of }, context } });
    expect(promptAfter([{ type: 'FOUL' }, ft('bonus', 2, 2)])).toEqual({ kind: 'rebound', shotTeam: 'home' });
    expect(promptAfter([{ type: 'FOUL' }, ft('bonus', 1, 2), { type: 'FT_MADE', payload: {} }])).toBeNull();
    expect(promptAfter([{ type: 'FOUL' }, ft('technical', 2, 2)])).toBeNull();
  });
  it('one undo removes the miss, its block and its rebound together; redo restores all three', () => {
    let g = start(newGame(), 1);
    g = appendEvents(g, [{ type: 'SHOT_MISSED', team: 'home', playerId: 'H1', payload: { shotValue: 2 } }]);
    g = appendToLastGroup(g, [{ type: 'BLOCK', team: 'away', playerId: 'A5', payload: {} }]);
    g = appendToLastGroup(g, [{ type: 'REBOUND', team: 'away', playerId: 'A4', payload: { offensive: false } }]);
    const [remaining, removed] = popLastGroup(g.events);
    expect(remaining).toHaveLength(1);
    expect(removed.map((e) => e.type)).toEqual(['SHOT_MISSED', 'BLOCK', 'REBOUND']);
    const redone = appendEvents({ ...g, events: remaining }, removed);
    expect(playerStatsReducer(redone.events)).toEqual(playerStatsReducer(g.events));
  });
});

describe('box score', () => {
  const played = () => {
    let g = start(newGame(), 1);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'home', playerId: 'H1', payload: { points: 3 } }, { type: 'ASSIST', team: 'home', playerId: 'H2', payload: {} }]);
    g = appendEvents(g, [{ type: 'SHOT_MISSED', team: 'home', playerId: 'H1', payload: { shotValue: 2 } }, { type: 'REBOUND', team: 'home', playerId: null, payload: { offensive: true } }]);
    g = appendEvents(g, [{ type: 'SHOT_MISSED', team: 'home', playerId: 'H1', payload: { shotValue: 2 } }, { type: 'BLOCK', team: 'away', playerId: 'A1', payload: {} }, { type: 'REBOUND', team: 'away', playerId: 'A2', payload: { offensive: false } }]);
    g = appendEvents(g, [{ type: 'SUB_OUT', team: 'home', playerId: 'H5', payload: {} }, { type: 'SUB_IN', team: 'home', playerId: 'H6', payload: {} }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'away', playerId: 'A1', payload: { points: 2 } }]);
    g = appendEvents(g, [{ type: 'TURNOVER', team: 'away', playerId: 'A3', payload: {} }, { type: 'STEAL', team: 'home', playerId: 'H6', payload: {} }]);
    return g;
  };

  it('tracks OREB, DREB, REB, AST, TO, STL, BLK per player, with team rebounds in totals', () => {
    const box = boxScoreReducer(played().events, rosters);
    const row = (side, id) => box.rows[side].find((r) => r.playerId === id);
    expect(row('home', 'H1')).toMatchObject({ pts: 3, fgm: 1, fga: 3, fg3m: 1, fg3a: 1 });
    expect(row('home', 'H2').ast).toBe(1);
    expect(row('home', 'H6').stl).toBe(1);
    expect(row('away', 'A1').blk).toBe(1);
    expect(row('away', 'A2')).toMatchObject({ dreb: 1, reb: 1 });
    expect(row('away', 'A3').tov).toBe(1);
    expect(box.totals.home).toMatchObject({ oreb: 1, teamOreb: 1, reb: 1 });
    expect(row('home', 'H1').cls).toBe('Junior');
  });

  it('percentages: whole numbers show no decimal; no attempts shows a dash', () => {
    const box = boxScoreReducer(played().events, rosters);
    const h1 = box.rows.home.find((r) => r.playerId === 'H1');
    expect(formatPct(h1.fgPct)).toBe('33.3');
    expect(formatPct(h1.fg3Pct)).toBe('100');
    expect(formatPct(h1.ftPct)).toBe('—');
    expect(formatPct(50)).toBe('50');
    expect(formatPct(9.0)).toBe('9');
  });

  it('+/- follows who was on the floor for each basket', () => {
    const pm = plusMinusReducer(played().events, rosters);
    expect(pm.H1).toBe(1); // on for +3 and -2
    expect(pm.H5).toBe(3); // subbed out before the away basket
    expect(pm.H6).toBe(-2); // only on for the away basket
    expect(pm.A1).toBe(-1);
  });
});

describe('autosave', () => {
  const memoryStore = () => {
    const data = {};
    return { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = v), removeItem: (k) => delete data[k] };
  };
  it('saves the game document and restores it exactly; Exit clears it', () => {
    const store = memoryStore();
    const g = appendEvents(start(newGame(), 1), [{ type: 'SHOT_MADE', team: 'home', playerId: 'H1', payload: { points: 2 } }]);
    expect(saveGame(g, store)).toBe(true);
    expect(loadSavedGame(store)).toEqual(g);
    clearSavedGame(store);
    expect(loadSavedGame(store)).toBeNull();
  });
  it('ignores a corrupt save instead of crashing', () => {
    const store = memoryStore();
    store.setItem('scorebook.ncaaWbb.currentGame.v1', '{not json');
    expect(loadSavedGame(store)).toBeNull();
  });
});

describe('NCAA team data', () => {
  it('keeps dark team colors and swaps pale ones for something readable', () => {
    expect(readableColor('592d82', null)).toBe('#592d82');
    expect(readableColor('ffcc00', '000000')).toBe('#000000');
    expect(readableColor('ffffff', null)).not.toBe('#ffffff');
  });
  it('featured teams sort first by AP rank, then watchlist, then everyone else', () => {
    const teams = normalizeTeams({
      teams: [
        { teamId: 't3', name: 'Zed', color: '000000', players: [], featured: null },
        { teamId: 't2', name: 'Watch', color: '000000', players: [], featured: { group: 'Watchlist', apRank: null } },
        { teamId: 't1', name: 'Ranked', color: '000000', players: [], featured: { group: 'Top 25', apRank: 3 } },
      ],
    });
    expect(sortTeams(teams).map((t) => t.name)).toEqual(['Ranked', 'Watch', 'Zed']);
    expect(teams[0].coaches[0].role).toBe('Head Coach');
  });
  it('class shows short; a blank class stays blank', () => {
    expect(classShort('Sophomore')).toBe('So');
    expect(classShort(null)).toBe('');
  });
  it('new games are stamped with the NCAA rules profile', () => {
    const g = createGame({ home: { team: rosters.home, starterIds: [] }, away: { team: rosters.away, starterIds: [] } });
    expect(g.meta.rules).toBe('NCAA-WBB');
    expect(g.gameId).toMatch(/^ncaa-\d{4}-\d{2}-\d{2}-hom-awy$/);
  });
});
