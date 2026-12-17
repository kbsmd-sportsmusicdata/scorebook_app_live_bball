import { useState } from 'react';
import { RULES } from '../rules/ncaa.js';
import { periodLabel } from '../reducers/periodLabel.js';
import { PlayerChip } from './ui.jsx';

// The tap-friendly scoring surface. Input model is ACTION-FIRST, then
// player: tap an action to arm it, then tap the player. After a shot or
// turnover, the follow-up prompt (assist, block, rebound, steal) appears
// above this surface; see writers/statPrompts.js.
//
// Fouls and subs open their own flows (wizard/dialogs). Timeouts live on the
// scoreboard (one button per type per team, plus Media TO).
//
// Each team shows who is on the court (● tap targets) and who is on the bench
// (○ dimmed). Turnovers are TOV; "TO" is kept for timeouts.

const SHOT_ACTIONS = [
  { key: '2m', label: '2 ✓', type: 'SHOT_MADE', payload: { points: 2 }, tone: 'make' },
  { key: '2x', label: '2 ✗', type: 'SHOT_MISSED', payload: { shotValue: 2 }, tone: 'miss' },
  { key: '3m', label: '3 ✓', type: 'SHOT_MADE', payload: { points: 3 }, tone: 'make' },
  { key: '3x', label: '3 ✗', type: 'SHOT_MISSED', payload: { shotValue: 3 }, tone: 'miss' },
  // Quick free throws for when the foul itself isn't being logged (a missed
  // FT asks who got the rebound). The foul wizard still records FTs on its own.
  { key: 'ftm', label: 'FT ✓', type: 'FT_MADE', payload: {}, tone: 'make' },
  { key: 'ftx', label: 'FT ✗', type: 'FT_MISSED', payload: {}, tone: 'miss' },
];

// Stat buttons for plays that happen outside a shot (a loose-ball rebound,
// a turnover with no shot). allowsTeam: the stat can go to the team.
const STAT_ACTIONS = [
  { key: 'oreb', label: 'OREB', type: 'REBOUND', payload: { offensive: true }, allowsTeam: true },
  { key: 'dreb', label: 'DREB', type: 'REBOUND', payload: { offensive: false }, allowsTeam: true },
  { key: 'ast', label: 'AST', type: 'ASSIST', payload: {} },
  { key: 'tov', label: 'TOV', type: 'TURNOVER', payload: {}, allowsTeam: true },
  { key: 'stl', label: 'STL', type: 'STEAL', payload: {} },
  { key: 'blk', label: 'BLK', type: 'BLOCK', payload: {} },
];

const ALL_ACTIONS = [...SHOT_ACTIONS, ...STAT_ACTIONS];

export default function ScoringSurface({ game, phase, onCourt, playerStats, onCommitGroup, onOpenFoul, onOpenSub }) {
  const [armed, setArmed] = useState(null); // { team, key }
  const { rosters } = game;
  const playerById = (side, id) => rosters[side].players.find((p) => p.playerId === id) ?? { playerId: id, name: id, jersey: null };
  const armedAction = armed ? ALL_ACTIONS.find((a) => a.key === armed.key) : null;

  const commit = (team, playerId) => {
    if (!armedAction || armed.team !== team) return;
    onCommitGroup([{ type: armedAction.type, team, playerId, payload: structuredClone(armedAction.payload) }]);
    setArmed(null);
  };

  const nextPeriod = (phase.period ?? 0) + 1;

  if (phase.phase === 'ended') {
    return (
      <div className="rounded-2xl bg-slate-800 p-4 text-center text-white shadow-sm">
        <span className="text-sm font-bold uppercase tracking-wide">Final</span>
        <p className="mt-1 text-xs text-slate-300">Input is off. Undo or History can still fix the log.</p>
      </div>
    );
  }

  if (phase.phase !== 'live') {
    const regulationOver = phase.period != null && phase.period >= RULES.periods;
    return (
      <div className="flex flex-wrap items-center justify-center gap-4 rounded-2xl bg-white p-6 shadow-sm">
        <button
          type="button"
          onClick={() => onCommitGroup([{ type: 'PERIOD_START', payload: { period: nextPeriod } }])}
          className="rounded-xl bg-slate-800 px-6 py-4 text-base font-bold text-white hover:bg-slate-700"
        >
          Start {periodLabel(nextPeriod)}
          {nextPeriod > RULES.periods && ` (${RULES.overtime.minutes} min, jump ball)`}
        </button>
        {regulationOver && (
          <button
            type="button"
            onClick={() => onCommitGroup([{ type: 'GAME_END', payload: { reason: 'final' } }])}
            className="rounded-xl border-2 border-slate-800 px-6 py-4 text-base font-bold text-slate-800 hover:bg-slate-50"
          >
            End game
          </button>
        )}
      </div>
    );
  }

  const actionButton = (side, action) => {
    const on = armed?.team === side && armed?.key === action.key;
    const tone =
      action.tone === 'make'
        ? 'bg-emerald-50 text-emerald-800'
        : action.tone === 'miss'
          ? 'bg-slate-100 text-slate-700'
          : 'border border-slate-200 bg-white text-slate-700';
    return (
      <button
        key={action.key}
        type="button"
        onClick={() => setArmed(on ? null : { team: side, key: action.key })}
        className={`min-h-12 rounded-xl px-1 text-sm font-bold transition ${on ? 'text-white' : tone}`}
        style={on ? { backgroundColor: rosters[side].color } : undefined}
      >
        {action.label}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {['home', 'away'].map((side) => {
          const team = rosters[side];
          const armedHere = armed?.team === side;
          return (
            <div key={side} className="rounded-xl border border-slate-200 p-3" style={{ borderTopColor: team.color, borderTopWidth: 4 }}>
              <div className="mb-2 flex items-center gap-2">
                {team.logo && <img src={team.logo} alt="" className="h-6 w-6 object-contain" />}
                <span className="text-sm font-bold uppercase tracking-wide" style={{ color: team.color }}>
                  {team.name}
                </span>
              </div>
              <div className="mb-2 grid grid-cols-6 gap-1.5">{SHOT_ACTIONS.map((a) => actionButton(side, a))}</div>
              <div className="mb-3 grid grid-cols-6 gap-1.5">{STAT_ACTIONS.map((a) => actionButton(side, a))}</div>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-emerald-700">● On court ({onCourt[side].length})</p>
              <div className="flex flex-wrap gap-1.5">
                {onCourt[side].map((id) => {
                  const stats = playerStats[id];
                  return (
                    <PlayerChip
                      key={id}
                      player={playerById(side, id)}
                      color={team.color}
                      onClick={() => commit(side, id)}
                      disabled={!armedHere}
                      note={stats?.dq ? 'DQ' : stats?.fouls ? `${stats.fouls}F` : undefined}
                    />
                  );
                })}
                {armedHere && armedAction?.allowsTeam && (
                  <button
                    type="button"
                    onClick={() => commit(side, null)}
                    className="min-h-11 rounded-full border-2 border-dashed border-slate-400 px-3 text-sm font-semibold text-slate-600"
                  >
                    Team
                  </button>
                )}
              </div>
              {armedHere && <p className="mt-2 text-xs font-medium text-slate-500">{armedAction.label}: tap the player</p>}
              {(() => {
                const bench = team.players.filter((p) => !onCourt[side].includes(p.playerId));
                if (bench.length === 0) return null;
                return (
                  <div className="mt-3 border-t border-slate-100 pt-2">
                    <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">○ Bench ({bench.length})</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400">
                      {bench.map((p) => {
                        const st = playerStats[p.playerId];
                        return (
                          <span key={p.playerId} className={st?.dq ? 'line-through' : ''}>
                            <span className="font-mono font-semibold">#{p.jersey ?? '—'}</span> {p.name}
                            {st?.fouls ? <span className="ml-1 font-bold">{st.fouls}F</span> : null}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <button type="button" onClick={onOpenFoul} className="min-h-12 rounded-xl bg-amber-500 px-5 text-sm font-bold text-white hover:bg-amber-600">
          Foul
        </button>
        <button type="button" onClick={onOpenSub} className="min-h-12 rounded-xl bg-slate-700 px-5 text-sm font-bold text-white hover:bg-slate-600">
          Sub
        </button>
        <span className="mx-1 h-6 w-px bg-slate-200" />
        <button
          type="button"
          onClick={() => onCommitGroup([{ type: 'POSSESSION_ARROW_FLIP', payload: {} }])}
          className="min-h-12 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200"
        >
          Arrow ⇄
        </button>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => onCommitGroup([{ type: 'PERIOD_END', payload: { period: phase.period } }])}
          className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
        >
          End {periodLabel(phase.period)}
        </button>
      </div>
    </div>
  );
}
