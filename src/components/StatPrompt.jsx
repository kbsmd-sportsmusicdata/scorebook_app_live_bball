import { PROMPT_TITLES } from '../writers/statPrompts.js';
import { PlayerChip } from './ui.jsx';

// The follow-up question after a play (assist, block, rebound, steal). It
// sits above the scoring surface and never blocks it: saving any new play
// simply replaces the question. One tap skips.

const other = (team) => (team === 'home' ? 'away' : 'home');

export default function StatPrompt({ prompt, game, onCourt, onAnswer }) {
  if (!prompt) return null;
  const { rosters } = game;
  const playerById = (side, id) => rosters[side].players.find((p) => p.playerId === id) ?? { playerId: id, name: id, jersey: null };

  const chips = (side, { exclude, choice }) =>
    onCourt[side]
      .filter((id) => id !== exclude)
      .map((id) => (
        <PlayerChip key={`${side}-${id}`} player={playerById(side, id)} color={rosters[side].color} onClick={() => onAnswer(choice(id))} />
      ));

  let body;
  if (prompt.kind === 'rebound') {
    const offense = prompt.shotTeam;
    const defense = other(offense);
    body = (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {[
          { side: defense, label: 'Defensive' },
          { side: offense, label: 'Offensive' },
        ].map(({ side, label }) => (
          <div key={side}>
            <p className="mb-1 text-xs font-bold uppercase tracking-wide" style={{ color: rosters[side].color }}>
              {label}: {rosters[side].abbr ?? rosters[side].name}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {chips(side, { choice: (id) => ({ side, playerId: id }) })}
              <button
                type="button"
                onClick={() => onAnswer({ side, playerId: null })}
                className="min-h-11 rounded-full border-2 border-dashed border-slate-400 px-3 text-sm font-semibold text-slate-600"
              >
                Team
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  } else if (prompt.kind === 'lostBall') {
    body = (
      <div className="flex flex-wrap gap-1.5">
        {chips(prompt.team, { choice: (id) => ({ playerId: id }) })}
        <button
          type="button"
          onClick={() => onAnswer({ playerId: null })}
          className="min-h-11 rounded-full border-2 border-dashed border-slate-400 px-3 text-sm font-semibold text-slate-600"
        >
          Team
        </button>
      </div>
    );
  } else {
    body = <div className="flex flex-wrap gap-1.5">{chips(prompt.team, { exclude: prompt.exclude, choice: (id) => ({ playerId: id }) })}</div>;
  }

  return (
    <div className="rounded-2xl border-2 border-slate-800 bg-white p-4 shadow-md">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-slate-800">{PROMPT_TITLES[prompt.kind]}</h2>
        <button
          type="button"
          onClick={() => onAnswer({ skip: true })}
          className="min-h-11 rounded-xl bg-slate-100 px-5 text-sm font-bold text-slate-700 hover:bg-slate-200"
        >
          {prompt.kind === 'block' ? 'No block' : 'Skip'}
        </button>
      </div>
      {body}
    </div>
  );
}
