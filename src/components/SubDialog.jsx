import { useState } from 'react';
import { onCourtReducer } from '../reducers/onCourtReducer.js';
import { playerStatsReducer, statsFor } from '../reducers/playerStatsReducer.js';
import { Modal, PlayerChip } from './ui.jsx';

// Substitution flow, driven by onCourtReducer. Records subs; does not police
// legality beyond blocking players who are disqualified or ejected (NCAA has
// no re-entry exception for a disqualified player).
//
// Multi-swap: tap who goes out, then who comes in; repeat for more pairs, then
// save. All pairs commit as one undo-group (a dead-ball line change).

export default function SubDialog({ game, onCommitGroup, onClose }) {
  const { rosters } = game;
  const onCourt = onCourtReducer(game.events, rosters);
  const stats = playerStatsReducer(game.events);
  const [team, setTeam] = useState(null);
  const [outId, setOutId] = useState(null);
  const [pairs, setPairs] = useState([]); // [{ out, in }]

  if (!team) {
    return (
      <Modal title="Substitution: which team?" onClose={onClose}>
        <div className="flex gap-2">
          {['home', 'away'].map((side) => (
            <button key={side} type="button" onClick={() => setTeam(side)} className="flex-1 rounded-xl px-4 py-4 text-sm font-bold text-white" style={{ backgroundColor: rosters[side].color }}>
              {rosters[side].name}
            </button>
          ))}
        </div>
      </Modal>
    );
  }

  const roster = rosters[team];
  const playerById = (id) => roster.players.find((p) => p.playerId === id) ?? { playerId: id, name: id, jersey: null };
  const pendingOut = new Set(pairs.map((p) => p.out));
  const pendingIn = new Set(pairs.map((p) => p.in));
  const courtNow = onCourt[team].filter((id) => !pendingOut.has(id));
  const bench = roster.players.filter((p) => !onCourt[team].includes(p.playerId) && !pendingIn.has(p.playerId));

  const save = (finalPairs) => {
    const inputs = finalPairs.flatMap((pair) => [
      { type: 'SUB_OUT', team, playerId: pair.out, payload: {} },
      { type: 'SUB_IN', team, playerId: pair.in, payload: {} },
    ]);
    if (inputs.length > 0) onCommitGroup(inputs);
    onClose();
  };

  return (
    <Modal title={`Substitution: ${roster.name}`} onClose={onClose}>
      {pairs.length > 0 && (
        <ul className="mb-3 flex flex-col gap-1 text-sm">
          {pairs.map((pair) => (
            <li key={pair.out} className="rounded bg-slate-50 px-2 py-1 text-slate-700">
              {playerById(pair.in).name} in for {playerById(pair.out).name}
            </li>
          ))}
        </ul>
      )}

      <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">Going out</p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {courtNow.map((id) => (
          <PlayerChip
            key={id}
            player={playerById(id)}
            color={roster.color}
            selected={outId === id}
            onClick={() => setOutId(outId === id ? null : id)}
            note={statsFor(stats, id).dq ? 'DQ' : statsFor(stats, id).ejected ? 'EJ' : `${statsFor(stats, id).fouls}F`}
          />
        ))}
      </div>

      <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">Coming in</p>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {bench.map((p) => {
          const s = statsFor(stats, p.playerId);
          return (
            <PlayerChip
              key={p.playerId}
              player={p}
              color={roster.color}
              disabled={!outId || s.dq || s.ejected}
              note={s.ejected ? 'EJ' : s.dq ? 'DQ' : `${s.fouls}F`}
              onClick={() => {
                setPairs([...pairs, { out: outId, in: p.playerId }]);
                setOutId(null);
              }}
            />
          );
        })}
      </div>

      <button
        type="button"
        disabled={pairs.length === 0}
        onClick={() => save(pairs)}
        className="w-full rounded-xl bg-slate-800 px-4 py-3 text-sm font-bold text-white hover:bg-slate-700 disabled:opacity-40"
      >
        Save {pairs.length > 1 ? `${pairs.length} subs` : 'sub'}
      </button>
    </Modal>
  );
}
