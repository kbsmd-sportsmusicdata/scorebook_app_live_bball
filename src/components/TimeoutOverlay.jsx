import { RULES } from '../rules/ncaa.js';

// Shown the moment a timeout is saved: the game clock is already stopped.
// Counts the timeout down (30-second, full, media), flags the 15-second
// warning horn (Rule 5-14.6), and at 0 asks to restart the game clock.

const LABEL = { thirty: '30-second timeout', full: 'Full timeout', media: 'Media timeout', excessive: 'Excessive timeout' };

export default function TimeoutOverlay({ run, rosters, secondsLeft, gameClock, onResume, onClose, onAddTime }) {
  const who = run.team === 'home' || run.team === 'away' ? rosters[run.team] : null;
  const over = secondsLeft <= 0;
  const warning = !over && secondsLeft <= RULES.timeouts.warningHornSeconds;
  const m = Math.floor(Math.max(0, secondsLeft) / 60);
  const s = Math.max(0, secondsLeft) % 60;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4" role="dialog" aria-modal="true" aria-label={LABEL[run.toType]}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-xl" style={who ? { borderTop: `8px solid ${who.color}` } : undefined}>
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
          {who ? who.name : 'TV'} · {LABEL[run.toType] ?? 'Timeout'}
        </p>
        <p className="mt-1 text-xs text-slate-400">Game clock stopped at {gameClock}</p>
        {over ? (
          <p className="my-6 text-2xl font-bold text-slate-800">Timeout over. Restart the game clock?</p>
        ) : (
          <p className={`my-4 font-mono text-7xl font-bold tabular-nums ${warning ? 'text-red-600' : 'text-slate-900'}`}>
            {m}:{String(s).padStart(2, '0')}
          </p>
        )}
        {warning && <p className="-mt-2 mb-3 text-xs font-bold uppercase text-red-600">Warning horn</p>}
        <div className="flex flex-col gap-2">
          <button type="button" onClick={onResume} className="min-h-12 rounded-xl bg-emerald-600 px-4 text-base font-bold text-white hover:bg-emerald-700">
            ▶ Resume game clock
          </button>
          <div className="flex gap-2">
            {run.toType === 'media' && !over && (
              <button type="button" onClick={() => onAddTime(30)} className="min-h-11 flex-1 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                +30s
              </button>
            )}
            <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              {over ? 'Not yet' : 'End timeout, keep clock stopped'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
