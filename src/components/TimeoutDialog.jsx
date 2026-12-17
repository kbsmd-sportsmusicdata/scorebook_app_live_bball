import { useState } from 'react';
import { RULES } from '../rules/ncaa.js';
import { timeoutsReducer } from '../reducers/timeoutsReducer.js';
import { onCourtReducer } from '../reducers/onCourtReducer.js';
import { buildExcessiveTimeoutGroup } from '../writers/foulWizard.js';
import { Modal, PlayerChip } from './ui.jsx';

// Timeout flow. This flow (never the foul wizard) is the entry point for the
// excessive-timeout team technical: it already knows a team has nothing left,
// so it offers the conversion itself and emits TIMEOUT + team-technical FOUL
// + the technical's free throws as one undo-group.

const LABEL = { thirty: '30-second', full: 'Full' };

export default function TimeoutDialog({ game, excessiveFor = null, onCommitGroup, onClose }) {
  const { rosters } = game;
  const timeouts = timeoutsReducer(game.events);
  const onCourt = onCourtReducer(game.events, rosters);
  const [excessiveTeam, setExcessiveTeam] = useState(excessiveFor);
  const [shooterId, setShooterId] = useState(null);
  const [ftResults, setFtResults] = useState([]);

  const take = (side, toType) => {
    onCommitGroup([{ type: 'TIMEOUT', team: side, payload: { toType } }]);
    onClose();
  };

  if (excessiveTeam) {
    const shootingSide = excessiveTeam === 'home' ? 'away' : 'home';
    const count = RULES.technicals.freeThrows;
    const record = (made) => {
      const next = [...ftResults, { made, shooterId }];
      if (next.length < count) {
        setFtResults(next);
        return;
      }
      onCommitGroup(buildExcessiveTimeoutGroup({ team: excessiveTeam, ftResults: next }));
      onClose();
    };
    return (
      <Modal title="Excessive timeout" onClose={onClose}>
        <p className="mb-3 text-sm text-slate-700">
          <span className="font-bold" style={{ color: rosters[excessiveTeam].color }}>{rosters[excessiveTeam].name}</span> has no
          timeouts left. An excessive timeout is a team technical: {count} free throws for the opponent, then their ball at the division line.
        </p>
        <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          Free throw {ftResults.length + 1} of {count}: shooter (any player in the game)
        </p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {onCourt[shootingSide].map((id) => {
            const p = rosters[shootingSide].players.find((x) => x.playerId === id) ?? { name: id, jersey: null };
            return <PlayerChip key={id} player={p} color={rosters[shootingSide].color} selected={shooterId === id} onClick={() => setShooterId(id)} />;
          })}
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={!shooterId} onClick={() => record(true)} className="flex-1 rounded-xl bg-emerald-600 px-4 py-4 text-base font-bold text-white disabled:opacity-40">
            Made
          </button>
          <button type="button" disabled={!shooterId} onClick={() => record(false)} className="flex-1 rounded-xl bg-slate-600 px-4 py-4 text-base font-bold text-white disabled:opacity-40">
            Missed
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Timeout" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {['home', 'away'].map((side) => {
          const t = timeouts[side];
          return (
            <div key={side} className="rounded-xl border-2 border-slate-200 p-3">
              <p className="mb-2 text-sm font-bold" style={{ color: rosters[side].color }}>
                {rosters[side].name}
              </p>
              <div className="flex flex-wrap gap-2">
                {['thirty', 'full'].map((toType) => (
                  <button
                    key={toType}
                    type="button"
                    disabled={t[toType] <= 0}
                    onClick={() => take(side, toType)}
                    className="flex-1 rounded-lg bg-slate-100 px-3 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-200 disabled:opacity-40"
                  >
                    {LABEL[toType]} <span className="text-xs text-slate-500">({t[toType]} left)</span>
                  </button>
                ))}
                {t.remaining === 0 && (
                  <button
                    type="button"
                    onClick={() => setExcessiveTeam(side)}
                    className="flex-1 rounded-lg bg-red-600 px-3 py-3 text-sm font-semibold text-white"
                  >
                    Excessive (team technical)
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <button
          type="button"
          disabled={!timeouts.mediaAvailableThisPeriod}
          onClick={() => {
            onCommitGroup([{ type: 'TIMEOUT', team: 'league', payload: { toType: 'media' } }]);
            onClose();
          }}
          className="flex items-center justify-between rounded-xl border-2 border-slate-200 px-4 py-3 text-sm font-bold text-slate-800 hover:border-slate-400 disabled:opacity-40"
        >
          <span>Media timeout</span>
          <span className="text-xs font-semibold text-slate-500">
            {timeouts.mediaAvailableThisPeriod ? 'first dead ball at or under 5:00, charged to neither team' : 'already taken this quarter'}
          </span>
        </button>
      </div>
    </Modal>
  );
}
