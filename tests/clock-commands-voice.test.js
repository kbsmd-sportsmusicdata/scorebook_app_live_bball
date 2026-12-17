// Game clock, typed commands and voice entry (features carried over from the
// original WPBA scorebook). Pure writers only; the UI wires them up.
import { describe, it, expect } from 'vitest';
import { RULES } from '../src/rules/ncaa.js';
import {
  clockForPeriod,
  formatClock,
  parseClockInput,
  pauseClock,
  remainingAt,
  setClock,
  startClock,
  timeoutIn,
  timeoutSeconds,
  saveClock,
  loadClock,
} from '../src/writers/gameClock.js';
import { parseCommand } from '../src/writers/commands.js';
import { speechToCommand } from '../src/writers/voice.js';
import { promptAfter } from '../src/writers/statPrompts.js';
import { appendEvents } from '../src/writers/appendEvent.js';

const roster = (prefix, n) => Array.from({ length: n }, (_, i) => ({ playerId: `${prefix}${i + 1}`, name: `${prefix}${i + 1}`, jersey: String(i + 1), position: 'G' }));
const rosters = {
  home: { teamId: 't1', name: 'Connecticut Huskies', abbr: 'UCONN', color: '#111', starterIds: ['H1', 'H2', 'H3', 'H4', 'H5'], players: [...roster('H', 8), { playerId: 'H44', name: 'Forty Four', jersey: '44' }, { playerId: 'H00', name: 'Double', jersey: '00' }] },
  away: { teamId: 't2', name: 'South Carolina Gamecocks', abbr: 'SC', color: '#222', starterIds: ['A1', 'A2', 'A3', 'A4', 'A5'], players: roster('A', 12) },
};
const game = { gameId: 'g1', rosters, events: [] };
const onCourt = { home: ['H1', 'H2', 'H3', 'H4', 'H44'], away: ['A1', 'A2', 'A3', 'A4', 'A5'] };

describe('game clock', () => {
  it('quarters are 10:00, overtime 5:00 (Rules 5-4, 5-8)', () => {
    expect(clockForPeriod('g', 1).remainingMs).toBe(10 * 60 * 1000);
    expect(clockForPeriod('g', 5).remainingMs).toBe(5 * 60 * 1000);
  });
  it('runs, stops and never goes below zero', () => {
    let c = clockForPeriod('g', 1);
    c = startClock(c, 1000);
    expect(remainingAt(c, 1000 + 23_000)).toBe(600_000 - 23_000);
    c = pauseClock(c, 1000 + 23_000);
    expect(c.running).toBe(false);
    expect(remainingAt(c, 999_999)).toBe(577_000);
    c = startClock(c, 0);
    expect(remainingAt(c, 10_000_000)).toBe(0);
  });
  it('shows m:ss, and tenths in the last minute (Rule 1-18.2)', () => {
    expect(formatClock(577_000)).toBe('9:37');
    expect(formatClock(60_000)).toBe('1:00');
    expect(formatClock(45_300)).toBe('45.3');
    expect(formatClock(0)).toBe('0.0');
  });
  it('accepts a typed time to match the broadcast, capped at the quarter length', () => {
    expect(parseClockInput('9:37')).toBe(577_000);
    expect(parseClockInput('937')).toBe(577_000);
    expect(parseClockInput('45.3')).toBe(45_300);
    expect(parseClockInput('0:45.3')).toBe(45_300);
    expect(parseClockInput('abc')).toBe(null);
    expect(setClock(clockForPeriod('g', 1), 15 * 60 * 1000, 0).remainingMs).toBe(600_000);
  });
  it('saves per game on this device', () => {
    const store = new Map();
    const fake = { setItem: (k, v) => store.set(k, v), getItem: (k) => store.get(k) ?? null };
    saveClock({ ...clockForPeriod('g1', 2), remainingMs: 5000 }, fake);
    expect(loadClock('g1', fake).remainingMs).toBe(5000);
    expect(loadClock('other', fake)).toBe(null);
  });
});

describe('timeouts: lengths and auto-pause trigger', () => {
  it('30-second 30 s, full 60 s (Rule 5-14.5), warning horn at 15 s (5-14.6)', () => {
    expect(timeoutSeconds('thirty')).toBe(30);
    expect(timeoutSeconds('full')).toBe(60);
    expect(timeoutSeconds('excessive')).toBe(30);
    expect(timeoutSeconds('media')).toBe(RULES.timeouts.length.media);
    expect(RULES.timeouts.warningHornSeconds).toBe(15);
  });
  it('a saved group that holds a TIMEOUT starts the countdown', () => {
    expect(timeoutIn([{ type: 'TIMEOUT', team: 'home', payload: { toType: 'full' } }])).toEqual({ team: 'home', toType: 'full' });
    expect(timeoutIn([{ type: 'SHOT_MADE', team: 'home', payload: { points: 2 } }])).toBe(null);
  });
  it('events carry the clock reading when one is given', () => {
    let g = appendEvents({ ...game }, [{ type: 'PERIOD_START', payload: { period: 1 } }]);
    g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'home', playerId: 'H1', payload: { points: 2 }, clock: '9:37' }]);
    expect(g.events.at(-1).clock).toBe('9:37');
    expect(g.events[0].clock).toBeUndefined();
  });
});

describe('typed commands (original scorebook grammar)', () => {
  const cmd = (t) => parseCommand(t, game, onCourt);
  it('shots and free throws', () => {
    expect(cmd('h44 2').action.input).toMatchObject({ type: 'SHOT_MADE', team: 'home', playerId: 'H44', payload: { points: 2 } });
    expect(cmd('a5 3').action.input).toMatchObject({ type: 'SHOT_MADE', payload: { points: 3 } });
    expect(cmd('h1 4').action.input).toMatchObject({ type: 'SHOT_MISSED', payload: { shotValue: 2 } });
    expect(cmd('h1 5').action.input).toMatchObject({ type: 'SHOT_MISSED', payload: { shotValue: 3 } });
    expect(cmd('h 2 m').action.input.type).toBe('FT_MADE');
    expect(cmd('a2 x').action.input.type).toBe('FT_MISSED');
  });
  it('assist rides on a made shot only, never the shooter', () => {
    const r = cmd('h44 2 a3');
    expect(r.action.assist).toMatchObject({ type: 'ASSIST', team: 'home', playerId: 'H3' });
    expect(cmd('h44 4 a3').ok).toBe(false);
    expect(cmd('h44 2 a44').ok).toBe(false);
  });
  it('stats, team stats, TOV', () => {
    expect(cmd('a10 d').action.input).toMatchObject({ type: 'REBOUND', payload: { offensive: false } });
    expect(cmd('h3 o').action.input).toMatchObject({ type: 'REBOUND', payload: { offensive: true } });
    expect(cmd('h3 r').action.fromPrompt).toBe(true);
    expect(cmd('ht d').action.input).toMatchObject({ type: 'REBOUND', playerId: null });
    expect(cmd('at t').action.input).toMatchObject({ type: 'TURNOVER', team: 'away', playerId: null });
    expect(cmd('h4 tov').action.input.type).toBe('TURNOVER');
    expect(cmd('a2 s').action.input.type).toBe('STEAL');
    expect(cmd('a2 b').action.input.type).toBe('BLOCK');
    expect(cmd('h12 ast').ok).toBe(false); // no #12 on home
    expect(cmd('ht s').ok).toBe(false); // a steal needs a player
  });
  it('fouls open the foul flow; TO means timeout', () => {
    expect(cmd('a10 f').action).toMatchObject({ kind: 'foul', team: 'away', playerId: 'A10' });
    expect(cmd('h to30').action).toEqual({ kind: 'timeout', team: 'home', toType: 'thirty' });
    expect(cmd('a tofull').action).toEqual({ kind: 'timeout', team: 'away', toType: 'full' });
    expect(cmd('media').action).toEqual({ kind: 'timeout', team: 'league', toType: 'media' });
  });
  it('jerseys: 0 and 00 differ, and the error names what was wrong', () => {
    expect(cmd('h00 2').action.input.playerId).toBe('H00');
    expect(cmd('h99 2')).toMatchObject({ ok: false });
    expect(cmd('z1 2')).toMatchObject({ ok: false });
    expect(cmd('h1 q')).toMatchObject({ ok: false });
  });
});

describe('voice entry', () => {
  const say = (t) => speechToCommand(t, rosters);
  it('turns a spoken play into a command', () => {
    expect(say('home forty four two')).toEqual({ ok: true, command: 'h44 2' });
    expect(say('away five three pointer')).toEqual({ ok: true, command: 'a5 3' });
    expect(say('home twenty one free throw made')).toEqual({ ok: true, command: 'h21 m' });
    expect(say('away ten missed three')).toEqual({ ok: true, command: 'a10 5' });
    expect(say('home forty four made three pointer')).toEqual({ ok: true, command: 'h44 3' });
    expect(say('away five made a three')).toEqual({ ok: true, command: 'a5 3' });
    expect(say('home twelve made layup')).toEqual({ ok: true, command: 'h12 2' });
    expect(say('home 3 layup assist twelve')).toEqual({ ok: true, command: 'h3 2 a12' });
    expect(say('away team rebound')).toEqual({ ok: true, command: 'at r' });
    expect(say('home double zero defensive rebound')).toEqual({ ok: true, command: 'h00 d' });
    expect(say('Gamecocks number 4 turnover')).toEqual({ ok: true, command: 'a4 t' });
    expect(say('UConn 2 steal')).toEqual({ ok: true, command: 'h2 s' });
  });
  it('timeouts by voice', () => {
    expect(say('home timeout')).toEqual({ ok: true, command: 'h to30' });
    expect(say('away full timeout')).toEqual({ ok: true, command: 'a tofull' });
    expect(say('media timeout')).toEqual({ ok: true, command: 'media' });
  });
  it('says what it missed', () => {
    expect(say('forty four two').ok).toBe(false);
    expect(say('home forty four').ok).toBe(false);
    expect(say('').ok).toBe(false);
  });
});

describe('quick free throw from the scoring surface', () => {
  it('a missed free throw with no foul attached asks for the rebound', () => {
    expect(promptAfter([{ type: 'FT_MISSED', team: 'home', playerId: 'H1', payload: {} }])).toEqual({ kind: 'rebound', shotTeam: 'home' });
    expect(promptAfter([{ type: 'FT_MADE', team: 'home', playerId: 'H1', payload: {} }])).toBe(null);
  });
});

describe('undo and redo keep the clock reading', () => {
  it('popLastGroup carries clock into the redo inputs', async () => {
    const { popLastGroup } = await import('../src/writers/undo.js');
    const events = [{ seq: 1, groupSeq: 1, type: 'SHOT', team: 'home', playerId: 'p1', payload: { made: true, value: 2 }, clock: '9:37' }];
    const [rest, removed] = popLastGroup(events);
    expect(rest).toEqual([]);
    expect(removed[0].clock).toBe('9:37');
  });
});
