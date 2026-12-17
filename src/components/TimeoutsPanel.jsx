import { RULES } from '../rules/ncaa.js';
import { timeoutsReducer } from '../reducers/timeoutsReducer.js';

// Timeouts left per team for the game (NCAA allots per game, not per half;
// each overtime adds one 30-second timeout), plus whether this quarter's
// media timeout has happened.

function Pips({ total, left, color }) {
  return Array.from({ length: total }, (_, i) => {
    const available = i < left;
    return (
      <span
        key={i}
        className={`inline-block h-3 w-5 rounded-sm ${available ? '' : 'bg-slate-200'}`}
        style={available ? { backgroundColor: color } : undefined}
      />
    );
  });
}

export default function TimeoutsPanel({ game }) {
  const t = timeoutsReducer(game.events);
  const inRegulation = t.period != null && t.period <= RULES.periods;

  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Timeouts</h2>
        <span className="text-xs font-semibold text-slate-400">{RULES.timeouts.format === 'media' ? 'media game' : 'non-media game'}</span>
      </div>
      <div className="flex flex-col gap-2">
        {['home', 'away'].map((side) => (
          <div key={side} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 p-2">
            <span className="text-sm font-semibold" style={{ color: game.rosters[side].color }}>
              {game.rosters[side].abbr ?? game.rosters[side].name}
            </span>
            <div className="flex items-center gap-1">
              <span className="mr-1 text-[10px] font-bold uppercase text-slate-400">30s</span>
              <Pips total={t.allotment.thirty} left={t[side].thirty} color={game.rosters[side].color} />
              <span className="ml-3 mr-1 text-[10px] font-bold uppercase text-slate-400">Full</span>
              <Pips total={t.allotment.full} left={t[side].full} color={game.rosters[side].color} />
            </div>
          </div>
        ))}
        <div className="mt-1 flex items-center justify-between rounded-lg bg-slate-50 p-2 text-xs">
          <span className="font-semibold text-slate-600">Media timeout (under 5:00)</span>
          <span className={t.mediaAvailableThisPeriod ? 'font-semibold text-emerald-600' : 'text-slate-400'}>
            {!inRegulation ? 'none in overtime' : t.mediaAvailableThisPeriod ? 'still to come this quarter' : 'taken'}
          </span>
        </div>
      </div>
    </section>
  );
}
