import { RULES } from '../rules/ncaa.js';
import { playerStatsReducer, statsFor, emptyStats } from './playerStatsReducer.js';
import { activeEvents } from './voids.js';

// Pure function over (events, rosters): print-ready per-player rows + team
// totals. Bench players with zero stats are included so the roster is fully
// documented.
//
// Derived columns: REB = OREB + DREB, shooting percentages (null when there
// are no attempts), and +/- from the on-court five at every scoring event.
// Team rows add TEAM rebounds and TEAM turnovers (playerId null) to totals.

const STAT_KEYS = ['pts', 'fgm', 'fga', 'fg3m', 'fg3a', 'ftm', 'fta', 'oreb', 'dreb', 'ast', 'tov', 'stl', 'blk', 'fouls'];

export function pct(made, attempted) {
  return attempted > 0 ? (made / attempted) * 100 : null;
}

// +/- : walk the log keeping the on-court five; every point scored credits
// the scoring team's five and debits the opponent's five.
export function plusMinusReducer(events, rosters) {
  const pm = {};
  const onCourt = {
    home: new Set(rosters?.home?.starterIds ?? []),
    away: new Set(rosters?.away?.starterIds ?? []),
  };
  const add = (id, n) => {
    pm[id] = (pm[id] ?? 0) + n;
  };

  for (const event of activeEvents(events)) {
    if (event.team !== 'home' && event.team !== 'away') continue;
    if (event.type === 'SUB_IN') onCourt[event.team].add(event.playerId);
    else if (event.type === 'SUB_OUT') onCourt[event.team].delete(event.playerId);
    else {
      const points =
        event.type === 'SHOT_MADE' ? (event.payload?.points ?? 0) : event.type === 'FT_MADE' ? RULES.freeThrowPoints : 0;
      if (points > 0) {
        const other = event.team === 'home' ? 'away' : 'home';
        for (const id of onCourt[event.team]) add(id, points);
        for (const id of onCourt[other]) add(id, -points);
      }
    }
  }
  return pm;
}

export function boxScoreReducer(events, rosters) {
  const stats = playerStatsReducer(events);
  const pm = plusMinusReducer(events, rosters);
  const rowsBySide = { home: [], away: [] };
  const totalsBySide = { home: emptyStats(), away: emptyStats() };
  const teamOnly = { home: { oreb: 0, dreb: 0, tov: 0 }, away: { oreb: 0, dreb: 0, tov: 0 } };

  for (const event of activeEvents(events)) {
    if (event.playerId || (event.team !== 'home' && event.team !== 'away')) continue;
    if (event.type === 'REBOUND') teamOnly[event.team][event.payload?.offensive ? 'oreb' : 'dreb'] += 1;
    else if (event.type === 'TURNOVER') teamOnly[event.team].tov += 1;
  }

  for (const side of ['home', 'away']) {
    for (const player of rosters?.[side]?.players ?? []) {
      const s = statsFor(stats, player.playerId);
      rowsBySide[side].push({
        playerId: player.playerId,
        name: player.name,
        jersey: player.jersey,
        position: player.position,
        cls: player.cls ?? null,
        ...Object.fromEntries(STAT_KEYS.map((k) => [k, s[k]])),
        reb: s.oreb + s.dreb,
        fgPct: pct(s.fgm, s.fga),
        fg3Pct: pct(s.fg3m, s.fg3a),
        ftPct: pct(s.ftm, s.fta),
        plusMinus: pm[player.playerId] ?? 0,
        technicals: s.technicals,
        dq: s.dq,
        ejected: s.ejected,
      });
      const t = totalsBySide[side];
      for (const k of STAT_KEYS) t[k] += s[k];
    }
    const t = totalsBySide[side];
    t.teamOreb = teamOnly[side].oreb;
    t.teamDreb = teamOnly[side].dreb;
    t.teamTov = teamOnly[side].tov;
    t.oreb += teamOnly[side].oreb;
    t.dreb += teamOnly[side].dreb;
    t.tov += teamOnly[side].tov;
    t.reb = t.oreb + t.dreb;
    t.fgPct = pct(t.fgm, t.fga);
    t.fg3Pct = pct(t.fg3m, t.fg3a);
    t.ftPct = pct(t.ftm, t.fta);
  }

  return { rows: rowsBySide, totals: totalsBySide };
}

// Display helper (Krystal's rule): whole numbers never show a decimal —
// "50" not "50.0"; otherwise one decimal place.
export function formatPct(value) {
  if (value == null) return '—';
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
