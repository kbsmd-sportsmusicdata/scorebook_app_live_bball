import { describe, it, expect } from 'vitest';
import { logReducer } from '../src/reducers/logReducer.js';

const rosters = {
  home: {
    name: 'Oakland Swish',
    color: '#394F6E',
    players: [
      { playerId: '675230-3', name: 'Alayna Contreras', jersey: '3', position: 'G' },
      { playerId: '675230-rokia-doumbia', name: 'Rokia Doumbia', jersey: null, position: 'G' },
    ],
  },
  away: {
    name: 'Alameda Wolves',
    color: '#8A2B46',
    players: [{ playerId: '675231-22', name: 'Bianca Mcgee', jersey: '22', position: 'G' }],
  },
};

let seq = 0;
const ev = (period, type, team = null, playerId = null, payload = {}) => ({
  seq: ++seq,
  ts: 0,
  period,
  type,
  team,
  playerId,
  payload,
});

describe('logReducer', () => {
  seq = 0;
  const events = [
    ev(1, 'PERIOD_START'),
    ev(1, 'SHOT_MADE', 'home', '675230-3', { points: 2 }),
    ev(1, 'FOUL', 'away', '675231-22', { foulType: 'personal', shooting: true }),
    ev(1, 'FT_MISSED', 'home', '675230-3', { attemptOf: { n: 1, of: 2 }, context: 'bonus' }),
    ev(1, 'TIMEOUT', 'league', null, { toType: 'media' }),
    ev(1, 'SUB_IN', 'home', '675230-rokia-doumbia'),
    ev(1, 'REBOUND', 'home', null, { offensive: true }),
    ev(1, 'CORRECTION', null, null, { voidsSeq: 2, reason: 'wrong shooter' }),
    ev(1, 'PERIOD_END'),
  ];
  const log = logReducer(events, rosters);

  it('resolves player names, jerseys, and team names', () => {
    expect(log[1].text).toBe('#3 Alayna Contreras (Oakland Swish) made a 2-point shot');
    expect(log[2].text).toBe('Personal foul, shooting on #22 Bianca Mcgee (Alameda Wolves)');
    expect(log[3].text).toBe('#3 Alayna Contreras (Oakland Swish) missed free throw 1 of 2 (bonus)');
  });

  it('handles a no-jersey player via the slug playerId', () => {
    expect(log[5].text).toBe('Rokia Doumbia (Oakland Swish) checks in');
  });

  it('media timeout entry', () => {
    expect(log[4].text).toBe('Media timeout');
  });

  it('team rebounds read as the team, not a player', () => {
    expect(log[6].text).toBe('Offensive team rebound — Oakland Swish');
  });

  it('labels clock events with period names', () => {
    expect(log[0].text).toBe('Start of Q1');
    expect(log[8].text).toBe('End of Q1');
  });

  it('Scenario 15: voided events stay in the log, flagged voided, with the correction visible', () => {
    expect(log).toHaveLength(events.length);
    expect(log[1].voided).toBe(true);
    expect(log[7].voided).toBe(false);
    expect(log[7].text).toBe('Correction: voids event #2 — wrong shooter');
  });

  it('renders malformed events without crashing or inventing values', () => {
    const malformed = [
      { seq: 1, ts: 0, period: 1, type: 'SHOT_MADE', team: 'home', playerId: '675230-3', payload: {} },
      { seq: 2, ts: 0, period: 1, type: 'FT_MADE', team: 'home', playerId: '675230-3', payload: null },
      { seq: 3, ts: 0, period: 1, type: 'CORRECTION', team: null, playerId: null, payload: null },
    ];
    const out = logReducer(malformed, rosters);
    expect(out[0].text).toContain('?-point shot'); // no fabricated point value
    expect(out[1].text).toBe('#3 Alayna Contreras (Oakland Swish) made free throw');
    expect(out[2].voided).toBe(false); // a CORRECTION without voidsSeq voids nothing
  });

  it('labels OT periods correctly', () => {
    const otLog = logReducer([{ seq: 1, ts: 0, period: 5, type: 'PERIOD_START', team: null, playerId: null, payload: { period: 5 } }], rosters);
    const doubleOtLog = logReducer([{ seq: 1, ts: 0, period: 6, type: 'PERIOD_START', team: null, playerId: null, payload: { period: 6 } }], rosters);
    expect(otLog[0].text).toBe('Start of OT');
    expect(doubleOtLog[0].text).toBe('Start of 2OT');
  });
});
