// Phase 5 fixtures (WPBA's S12 7-point standings test was removed with the
// standings feature): S14 (export → wipe → import round-trip), plus the new derived-view
// reducers and their edge cases.
import { describe, it, expect } from 'vitest';
import { runningScoreReducer } from '../src/reducers/runningScoreReducer.js';
import { boxScoreReducer } from '../src/reducers/boxScoreReducer.js';
import { timeoutsReducer } from '../src/reducers/timeoutsReducer.js';
import { scoreReducer } from '../src/reducers/scoreReducer.js';
import { teamFoulsReducer } from '../src/reducers/teamFoulsReducer.js';
import { playerStatsReducer, statsFor } from '../src/reducers/playerStatsReducer.js';
import { logReducer } from '../src/reducers/logReducer.js';
import { gamePhaseReducer } from '../src/reducers/gamePhaseReducer.js';
import { onCourtReducer } from '../src/reducers/onCourtReducer.js';
import { appendEvents } from '../src/writers/appendEvent.js';
import { createGame } from '../src/writers/createGame.js';
import { exportGame, toJson, importGame, fileNameFor } from '../src/writers/exportGame.js';

const rosters = {
  home: {
    teamId: '675230',
    name: 'Home',
    color: '#111',
    starterIds: ['H1', 'H2', 'H3', 'H4', 'H5'],
    players: ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].map((id) => ({ playerId: id, name: id, jersey: id.slice(1), position: 'G' })),
    coaches: [{ name: 'HC', role: 'Head Coach', coachId: '675230-coach-hc' }],
  },
  away: {
    teamId: '675231',
    name: 'Away',
    color: '#222',
    starterIds: ['A1', 'A2', 'A3', 'A4', 'A5'],
    players: ['A1', 'A2', 'A3', 'A4', 'A5'].map((id) => ({ playerId: id, name: id, jersey: id.slice(1), position: 'G' })),
    coaches: [{ name: 'AC', role: 'Head Coach', coachId: '675231-coach-ac' }],
  },
};

const newGame = () => ({
  gameId: 'ncaa-test',
  meta: { homeTeamId: '675230', awayTeamId: '675231', rules: 'NCAA-WBB', createdAt: 0 },
  rosters,
  events: [],
});

describe('runningScoreReducer', () => {
  it('emits one row per scoring event, carrying both cumulative totals', () => {
    let g = newGame();
    g = appendEvents(g, [{ type: 'PERIOD_START', payload: { period: 1 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'home', playerId: 'H1', payload: { points: 3 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MISSED', team: 'home', playerId: 'H1', payload: { shotValue: 2 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'away', playerId: 'A1', payload: { points: 2 } }]);
    g = appendEvents(g, [{ type: 'FT_MADE', team: 'home', playerId: 'H1', payload: { attemptOf: { n: 1, of: 2 }, context: 'bonus' } }]);
    const rows = runningScoreReducer(g.events);
    expect(rows.map((r) => r.points)).toEqual([3, 2, 1]);
    expect(rows.map((r) => r.cumulative)).toEqual([
      { home: 3, away: 0 },
      { home: 3, away: 2 },
      { home: 4, away: 2 },
    ]);
    expect(rows.map((r) => r.team)).toEqual(['home', 'away', 'home']);
  });

  it('a CORRECTION-voided basket does not appear as a running-score row (S15)', () => {
    let g = newGame();
    g = appendEvents(g, [{ type: 'PERIOD_START', payload: { period: 1 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'home', playerId: 'H1', payload: { points: 3 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'away', playerId: 'A1', payload: { points: 2 } }]);
    g = appendEvents(g, [{ type: 'CORRECTION', payload: { voidsSeq: 2, reason: 'ref waved off' } }]);
    const rows = runningScoreReducer(g.events);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ team: 'away', points: 2, cumulative: { home: 0, away: 2 } });
  });
});

describe('boxScoreReducer', () => {
  it('produces per-team totals matching scoreReducer and lists every rostered player', () => {
    let g = newGame();
    g = appendEvents(g, [{ type: 'PERIOD_START', payload: { period: 1 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'home', playerId: 'H1', payload: { points: 3 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'home', playerId: 'H2', payload: { points: 2 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'away', playerId: 'A1', payload: { points: 2 } }]);
    const box = boxScoreReducer(g.events, rosters);
    expect(box.totals.home.pts).toBe(5);
    expect(box.totals.away.pts).toBe(2);
    expect(box.rows.home).toHaveLength(rosters.home.players.length); // all 6, including bench
    const h6 = box.rows.home.find((p) => p.playerId === 'H6');
    expect(h6).toMatchObject({ pts: 0, fgm: 0, fga: 0, fouls: 0 });
  });
});

describe('Scenario 14 — export → import round-trip', () => {
  const scriptedHalfCoveringEveryTaxonomyType = () => {
    let g = newGame();
    g = appendEvents(g, [{ type: 'PERIOD_START', payload: { period: 1 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'home', playerId: 'H1', payload: { points: 3 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MISSED', team: 'away', playerId: 'A1', payload: { shotValue: 2 } }]);
    g = appendEvents(g, [
      // foul + FT sequence — verifies groupSeq round-trips
      { type: 'FOUL', team: 'away', playerId: 'A2', payload: { foulType: 'personal', shooting: true, shotValue: 2, made: false, fouledPlayer: 'H1' } },
      { type: 'FT_MADE', team: 'home', playerId: 'H1', payload: { attemptOf: { n: 1, of: 2 }, context: 'shootingFoul' } },
      { type: 'FT_MISSED', team: 'home', playerId: 'H1', payload: { attemptOf: { n: 2, of: 2 }, context: 'shootingFoul' } },
    ]);
    g = appendEvents(g, [{ type: 'TIMEOUT', team: 'home', payload: { toType: 'thirty' } }]);
    g = appendEvents(g, [{ type: 'TIMEOUT', team: 'league', payload: { toType: 'media' } }]);
    g = appendEvents(g, [
      { type: 'SUB_OUT', team: 'home', playerId: 'H1', payload: {} },
      { type: 'SUB_IN', team: 'home', playerId: 'H6', payload: {} },
    ]);
    g = appendEvents(g, [
      { type: 'SHOT_MISSED', team: 'home', playerId: 'H2', payload: { shotValue: 3 } },
      { type: 'BLOCK', team: 'away', playerId: 'A3', payload: {} },
      { type: 'REBOUND', team: 'away', playerId: null, payload: { offensive: false } },
    ]);
    g = appendEvents(g, [
      { type: 'SHOT_MADE', team: 'away', playerId: 'A4', payload: { points: 2 } },
      { type: 'ASSIST', team: 'away', playerId: 'A5', payload: {} },
    ]);
    g = appendEvents(g, [
      { type: 'TURNOVER', team: 'home', playerId: 'H3', payload: {} },
      { type: 'STEAL', team: 'away', playerId: 'A1', payload: {} },
    ]);
    g = appendEvents(g, [{ type: 'POSSESSION_ARROW_FLIP', payload: {} }]);
    g = appendEvents(g, [{ type: 'CORRECTION', payload: { voidsSeq: 2, reason: 'ref waved off the 3' } }]);
    g = appendEvents(g, [{ type: 'PERIOD_END', payload: { period: 1 } }]);
    return g;
  };

  const source = scriptedHalfCoveringEveryTaxonomyType();

  it('exportGame produces ONLY { gameId, meta, rosters, events } — no derived fields', () => {
    // Even if the caller sneaks a cached-state field onto the game object, export strips it
    const contaminated = { ...source, score: { home: 999 }, byPeriod: [{ home: 42 }] };
    const exported = exportGame(contaminated);
    expect(Object.keys(exported).sort()).toEqual(['events', 'gameId', 'meta', 'rosters']);
    expect(exported).not.toHaveProperty('score');
    expect(exported).not.toHaveProperty('byPeriod');
  });

  it('toJson → parse → importGame produces a game whose reducers match the source exactly', () => {
    const json = toJson(source);
    const restored = importGame(json);

    for (const reducer of [scoreReducer, teamFoulsReducer, playerStatsReducer, gamePhaseReducer]) {
      expect(reducer(restored.events)).toEqual(reducer(source.events));
    }
    for (const reducer of [logReducer, boxScoreReducer]) {
      expect(reducer(restored.events, restored.rosters)).toEqual(reducer(source.events, source.rosters));
    }
    expect(onCourtReducer(restored.events, restored.rosters)).toEqual(onCourtReducer(source.events, source.rosters));
    expect(runningScoreReducer(restored.events)).toEqual(runningScoreReducer(source.events));
    expect(timeoutsReducer(restored.events)).toEqual(timeoutsReducer(source.events));
  });

  it('importGame rejects a malformed document with an actionable error', () => {
    expect(() => importGame('{}')).toThrow(/missing meta/);
    expect(() => importGame(JSON.stringify({ meta: {}, rosters: {}, events: [] }))).toThrow(/rosters\.home/);
    expect(() => importGame(JSON.stringify({ meta: {}, rosters: { home: {}, away: {} }, events: 'oops' }))).toThrow(/events must be an array/);
    expect(() => importGame('not-json')).toThrow();
  });

  it('createGame + exportGame round-trip preserves the setup document', () => {
    const setupGame = createGame({
      home: { team: { ...rosters.home }, starterIds: rosters.home.starterIds },
      away: { team: { ...rosters.away }, starterIds: rosters.away.starterIds },
    });
    const restored = importGame(toJson(setupGame));
    expect(restored.gameId).toBe(setupGame.gameId);
    expect(restored.rosters.home.starterIds).toEqual(setupGame.rosters.home.starterIds);
  });

  it('fileNameFor uses gameId and is safe for filesystems', () => {
    const name = fileNameFor(source);
    expect(name).toMatch(/^ncaa-test--\d{4}-\d{2}-\d{2}T/);
    expect(name).toMatch(/\.json$/);
    expect(name).not.toMatch(/[/\\:]/);
  });

  it('fileNameFor sanitizes hostile characters in gameId', () => {
    const evil = { gameId: '../../../etc/passwd:leak?' };
    const name = fileNameFor(evil);
    expect(name).not.toMatch(/[/\\:?]/);
    expect(name).not.toContain('..');
    expect(name).toMatch(/\.json$/);
  });
});
