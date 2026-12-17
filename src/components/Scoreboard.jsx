import { useState } from 'react';
import { periodLabel } from '../reducers/periodLabel.js';
import { formatClock, parseClockInput } from '../writers/gameClock.js';

// The scoreboard at the top of the game screen: each team's score, team
// fouls, bonus/penalty and its timeout buttons (one per type), with the
// quarter, the game clock and the Media TO button in the middle, and the
// quarter-by-quarter score underneath.
//
// Bonus/penalty (from Krystal's live testing): the FOULING team shows a red
// PENALTY chip once its 5th foul lands; the team that SHOOTS shows BONUS.

const other = (side) => (side === 'home' ? 'away' : 'home');

function Pips({ left, total }) {
  return (
    <span className="ml-1 inline-flex gap-0.5" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1.5 w-1.5 rounded-full ${i < left ? 'bg-current' : 'bg-current opacity-20'}`} />
      ))}
    </span>
  );
}

function TeamBlock({ side, align, rosters, score, teamFouls, timeouts, live, onTimeout, onExcessive }) {
  const team = rosters[side];
  const t = timeouts[side];
  const inPenalty = teamFouls?.bonus?.[other(side)] ?? false;
  const shootsBonus = teamFouls?.bonus?.[side] ?? false;
  const right = align === 'right';
  const btn =
    'min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40';
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${right ? 'items-end text-right' : 'items-start'}`}>
      <div className={`flex min-w-0 items-center gap-2 ${right ? 'flex-row-reverse' : ''}`}>
        <span className="h-7 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: team.color }} />
        {team.logo && <img src={team.logo} alt="" className="h-7 w-7 shrink-0 object-contain" />}
        <span className="truncate text-sm font-bold uppercase tracking-wide text-slate-700">{team.abbr ?? team.name}</span>
      </div>
      <div className={`flex items-baseline gap-2 ${right ? 'flex-row-reverse' : ''}`}>
        <span className="text-4xl font-bold tabular-nums text-slate-900">{score[side]}</span>
        <span className="text-xs tabular-nums text-slate-400" title="Team fouls this quarter">
          TF {teamFouls?.teamFouls?.[side] ?? 0}
        </span>
        {inPenalty && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Penalty</span>}
        {shootsBonus && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Bonus</span>}
      </div>
      <div className={`flex flex-wrap gap-1.5 ${right ? 'justify-end' : ''}`}>
        <button type="button" className={btn} disabled={!live || t.thirty <= 0} onClick={() => onTimeout(side, 'thirty')} title="30-second timeout">
          30s TO <Pips left={t.thirty} total={timeouts.allotment.thirty} />
        </button>
        <button type="button" className={btn} disabled={!live || t.full <= 0} onClick={() => onTimeout(side, 'full')} title="Full (60-second) timeout">
          Full TO <Pips left={t.full} total={timeouts.allotment.full} />
        </button>
        {live && t.remaining === 0 && (
          <button type="button" className={`${btn} border-red-300 text-red-700`} onClick={() => onExcessive(side)} title="No timeouts left: team technical">
            Excessive
          </button>
        )}
      </div>
    </div>
  );
}

export default function Scoreboard({ rosters, score, teamFouls, timeouts, phase, remainingMs, running, onToggleClock, onSetClock, onTimeout, onMedia, onExcessive }) {
  const [editing, setEditing] = useState(null); // text while typing a clock time
  const live = phase.phase === 'live';
  const label =
    phase.phase === 'ended' ? 'Final' : phase.period == null ? 'Pregame' : phase.phase === 'live' ? periodLabel(phase.period) : `End ${periodLabel(phase.period)}`;

  const saveClock = () => {
    const ms = parseClockInput(editing);
    if (ms != null) onSetClock(ms);
    setEditing(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3">
        <TeamBlock side="home" align="left" rosters={rosters} score={score} teamFouls={teamFouls} timeouts={timeouts} live={live} onTimeout={onTimeout} onExcessive={onExcessive} />

        <div className="flex flex-col items-center gap-1">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</span>
          {editing != null ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveClock();
              }}
            >
              <input
                autoFocus
                value={editing}
                onChange={(e) => setEditing(e.target.value)}
                onBlur={saveClock}
                onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
                inputMode="decimal"
                aria-label="Set game clock"
                className="w-28 rounded-lg border-2 border-slate-400 px-2 py-1 text-center font-mono text-3xl font-bold tabular-nums"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(formatClock(remainingMs))}
              className={`rounded-lg px-2 font-mono text-4xl font-bold tabular-nums ${running ? 'text-slate-900' : 'text-slate-500'} ${remainingMs < 60000 ? 'text-red-600' : ''}`}
              title="Tap to set the clock to match the broadcast"
            >
              {formatClock(remainingMs)}
            </button>
          )}
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={!live || (!running && remainingMs <= 0)}
              onClick={onToggleClock}
              className={`min-h-10 rounded-lg px-3 text-xs font-bold text-white disabled:opacity-40 ${running ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
              title="Start or stop the clock (space bar)"
            >
              {running ? '⏸ Stop' : '▶ Start'}
            </button>
            <button
              type="button"
              disabled={!live || !timeouts.mediaAvailableThisPeriod}
              onClick={onMedia}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              title={timeouts.mediaAvailableThisPeriod ? 'Media timeout: charged to neither team' : 'Media timeout already taken this quarter'}
            >
              Media TO
            </button>
          </div>
        </div>

        <TeamBlock side="away" align="right" rosters={rosters} score={score} teamFouls={teamFouls} timeouts={timeouts} live={live} onTimeout={onTimeout} onExcessive={onExcessive} />
      </div>

      {score.byPeriod.length > 0 && (
        <div className="flex justify-center overflow-x-auto">
          <table className="text-xs tabular-nums">
            <thead>
              <tr className="text-slate-400">
                <th className="pr-3 text-left font-medium"> </th>
                {score.byPeriod.map((p) => (
                  <th key={p.period} className="px-2 text-center font-medium">
                    {periodLabel(p.period)}
                  </th>
                ))}
                <th className="px-2 text-center font-bold">T</th>
              </tr>
            </thead>
            <tbody>
              {['home', 'away'].map((side) => (
                <tr key={side} className="text-slate-700">
                  <td className="pr-3 font-semibold" style={{ color: rosters[side].color }}>
                    {rosters[side].abbr ?? rosters[side].name}
                  </td>
                  {score.byPeriod.map((p) => (
                    <td key={p.period} className="px-2 text-center">
                      {p[side]}
                    </td>
                  ))}
                  <td className="px-2 text-center font-bold">{score[side]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
