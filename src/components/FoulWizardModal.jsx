import { useState } from 'react';
import { RULES } from '../rules/ncaa.js';
import { resolveFoul, buildFoulGroup } from '../writers/foulWizard.js';
import { onCourtReducer } from '../reducers/onCourtReducer.js';
import { playerStatsReducer, statsFor } from '../reducers/playerStatsReducer.js';
import { logReducer } from '../reducers/logReducer.js';
import { Modal, ChoiceButton, PlayerChip } from './ui.jsx';

// The foul wizard UI (NCAA D-I women's basketball). All rules logic lives in
// writers/foulWizard.js (pure); this component only sequences the questions
// and records FT results. The whole outcome commits as ONE undo-group.
//
// Excessive timeouts are not here: their only entry point is the Timeout flow.

const other = (team) => (team === 'home' ? 'away' : 'home');

export default function FoulWizardModal({ game, preset = null, onCommitGroup, onClose }) {
  const { rosters } = game;
  const onCourt = onCourtReducer(game.events, rosters);
  const stats = playerStatsReducer(game.events);

  // preset: a typed "a10 f" already named the player, so the wizard starts at the foul type.
  const [answers, setAnswers] = useState({ team: preset?.team ?? null, playerId: preset?.playerId ?? null, foulType: null });
  const [resolution, setResolution] = useState(null);
  const [shooterId, setShooterId] = useState(null);
  const [preFtSub, setPreFtSub] = useState(null);
  const [ftResults, setFtResults] = useState([]);

  const coachIds = new Set(['home', 'away'].flatMap((s) => (rosters[s].coaches ?? []).map((c) => c.coachId)));

  const playerById = (side, id) => {
    const player = rosters[side].players.find((p) => p.playerId === id);
    if (player) return player;
    const coach = (rosters[side].coaches ?? []).find((c) => c.coachId === id);
    if (coach) return { playerId: id, name: coach.name, jersey: null };
    return { playerId: id, name: id, jersey: null };
  };

  const resolve = (nextAnswers) => {
    const r = resolveFoul(nextAnswers, { game });
    setAnswers(nextAnswers);
    setResolution(r);
    setShooterId(r.freeThrows?.defaultShooterId ?? null);
  };

  const commit = () => {
    onCommitGroup(buildFoulGroup({ answers, resolution, ftResults, preFtSub }));
    onClose();
  };

  // ---- step: committing player ---------------------------------------------
  if (!answers.playerId) {
    return (
      <Modal title="Foul: who committed it?" onClose={onClose}>
        {['home', 'away'].map((side) => (
          <div key={side} className="mb-4">
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wide" style={{ color: rosters[side].color }}>
              {rosters[side].name}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {onCourt[side].map((id) => (
                <PlayerChip
                  key={id}
                  player={playerById(side, id)}
                  color={rosters[side].color}
                  onClick={() => setAnswers({ team: side, playerId: id, foulType: null })}
                  note={`${statsFor(stats, id).fouls}F`}
                />
              ))}
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-semibold text-slate-500">Bench or head coach</summary>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {rosters[side].players
                  .filter((p) => !onCourt[side].includes(p.playerId))
                  .map((p) => (
                    <PlayerChip
                      key={p.playerId}
                      player={p}
                      color="#94a3b8"
                      onClick={() => setAnswers({ team: side, playerId: p.playerId, foulType: null })}
                      note="bench"
                    />
                  ))}
                {(rosters[side].coaches ?? []).map((c) => (
                  <PlayerChip
                    key={c.coachId}
                    player={{ name: c.name, jersey: null }}
                    color="#94a3b8"
                    onClick={() => resolve({ team: side, playerId: c.coachId, foulType: 'technical', coach: true })}
                    note="tech"
                  />
                ))}
              </div>
            </details>
          </div>
        ))}
      </Modal>
    );
  }

  // ---- step: foul type -------------------------------------------------------
  if (!answers.foulType) {
    const pick = (foulType) => {
      const next = { ...answers, foulType };
      if (foulType === 'offensive' || foulType === 'technical') resolve(next);
      else setAnswers(next);
    };
    return (
      <Modal title="Foul type" onClose={onClose}>
        <div className="flex flex-col gap-2">
          <ChoiceButton onClick={() => pick('personal')} sub="shooting or not, asked next">Personal</ChoiceButton>
          <ChoiceButton onClick={() => pick('offensive')} sub="team foul + turnover, never free throws">Offensive</ChoiceButton>
          <ChoiceButton onClick={() => pick('technical')} sub={`${RULES.technicals.freeThrows} FTs by any opposing player in the game`}>Technical</ChoiceButton>
          <ChoiceButton onClick={() => pick('flagrant1')} sub="2 FTs (3 on a missed 3) + ball; a second one ejects">Flagrant 1</ChoiceButton>
          <ChoiceButton onClick={() => pick('flagrant2')} sub="2 FTs (3 on a missed 3) + ball; immediate ejection">Flagrant 2</ChoiceButton>
        </div>
      </Modal>
    );
  }

  // ---- step: branch questions ------------------------------------------------
  if (!resolution) {
    const isFlagrant = answers.foulType === 'flagrant1' || answers.foulType === 'flagrant2';
    if (answers.foulType === 'personal' && answers.shooting == null) {
      return (
        <Modal title="Shooting foul?" onClose={onClose}>
          <div className="flex flex-col gap-2">
            <ChoiceButton onClick={() => setAnswers({ ...answers, shooting: true })}>Yes, on a shot attempt</ChoiceButton>
            <ChoiceButton
              onClick={() => setAnswers({ ...answers, shooting: false })}
              sub={`bonus free throws start with the team's ${RULES.bonus.atTeamFouls}th foul of the quarter`}
            >
              No
            </ChoiceButton>
          </div>
        </Modal>
      );
    }
    if (answers.foulType === 'personal' && answers.shooting && answers.made == null) {
      return (
        <Modal title="Was the shot made?" onClose={onClose}>
          <div className="flex flex-col gap-2">
            <ChoiceButton onClick={() => setAnswers({ ...answers, made: true })} sub="and-one: log the basket on the scoring screen, 1 FT here">
              Yes, and-one
            </ChoiceButton>
            <ChoiceButton onClick={() => setAnswers({ ...answers, made: false })}>No, missed</ChoiceButton>
          </div>
        </Modal>
      );
    }
    if (answers.foulType === 'personal' && answers.shooting && answers.made === false && !answers.shotValue) {
      return (
        <Modal title="2-point or 3-point attempt?" onClose={onClose}>
          <div className="flex flex-col gap-2">
            <ChoiceButton onClick={() => setAnswers({ ...answers, shotValue: 2 })} sub="2 free throws">2-point attempt</ChoiceButton>
            <ChoiceButton onClick={() => setAnswers({ ...answers, shotValue: 3 })} sub="3 free throws">3-point attempt</ChoiceButton>
          </div>
        </Modal>
      );
    }
    if (isFlagrant && answers.onMissedThree == null) {
      return (
        <Modal title="Was it on a missed 3-point try?" onClose={onClose}>
          <div className="flex flex-col gap-2">
            <ChoiceButton onClick={() => setAnswers({ ...answers, onMissedThree: false })} sub="2 free throws">No</ChoiceButton>
            <ChoiceButton onClick={() => setAnswers({ ...answers, onMissedThree: true })} sub="3 free throws">Yes</ChoiceButton>
          </div>
        </Modal>
      );
    }
    // Every remaining branch needs the fouled player before resolving
    const side = other(answers.team);
    return (
      <Modal title="Who was fouled?" onClose={onClose}>
        <div className="flex flex-wrap gap-1.5">
          {onCourt[side].map((id) => (
            <PlayerChip key={id} player={playerById(side, id)} color={rosters[side].color} onClick={() => resolve({ ...answers, fouledPlayer: id })} />
          ))}
        </div>
      </Modal>
    );
  }

  // ---- step: FT recording ------------------------------------------------------
  const ft = resolution.freeThrows;
  if (ft && ftResults.length < ft.count) {
    const side = other(answers.team);
    // The owed shooter may already be out of the game, so a substitute shoots
    // (logged before the FTs). Track the ORIGINAL shooter so re-picking always
    // subs out the original, never a previous substitute.
    const originalShooterId = preFtSub ? preFtSub.out : shooterId;
    const originalStats = originalShooterId ? statsFor(stats, originalShooterId) : null;
    const shooterNeedsSub = ft.shooterRule === 'fouledPlayer' && originalStats && (originalStats.dq || originalStats.ejected);
    const shooterStats = shooterId ? statsFor(stats, shooterId) : null;
    const shooterOut = shooterStats && (shooterStats.dq || shooterStats.ejected);
    const bench = rosters[side].players.filter((p) => !onCourt[side].includes(p.playerId));

    return (
      <Modal title={`Free throw ${ftResults.length + 1} of ${ft.count}`} onClose={onClose}>
        <p className="mb-2 text-xs text-slate-500">{resolution.possession}</p>
        <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          Shooter {ft.shooterRule === 'fouledPlayer' ? '(fouled player)' : '(any player in the game)'}
        </p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {ft.pool.map((id) => (
            <PlayerChip
              key={id}
              player={playerById(side, id)}
              color={rosters[side].color}
              selected={shooterId === id}
              onClick={() => {
                setShooterId(id);
                setPreFtSub(null);
              }}
            />
          ))}
        </div>

        {shooterNeedsSub && (
          <div className="mb-3 rounded-lg bg-red-50 p-3 text-xs text-red-800">
            <p className="mb-2 font-bold">That shooter is out of the game. Pick the substitute who shoots.</p>
            <div className="flex flex-wrap gap-1.5">
              {bench
                .filter((p) => !statsFor(stats, p.playerId).dq && !statsFor(stats, p.playerId).ejected)
                .map((p) => (
                  <PlayerChip
                    key={p.playerId}
                    player={p}
                    color={rosters[side].color}
                    selected={preFtSub?.in === p.playerId}
                    onClick={() => {
                      setPreFtSub({ team: side, out: originalShooterId, in: p.playerId });
                      setShooterId(p.playerId);
                    }}
                  />
                ))}
            </div>
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!shooterId || shooterOut}
            onClick={() => setFtResults([...ftResults, { made: true, shooterId }])}
            className="flex-1 rounded-xl bg-emerald-600 px-4 py-4 text-base font-bold text-white disabled:opacity-40"
          >
            Made
          </button>
          <button
            type="button"
            disabled={!shooterId || shooterOut}
            onClick={() => setFtResults([...ftResults, { made: false, shooterId }])}
            className="flex-1 rounded-xl bg-slate-600 px-4 py-4 text-base font-bold text-white disabled:opacity-40"
          >
            Missed
          </button>
        </div>
      </Modal>
    );
  }

  // ---- step: review + commit (one undo-group) ----------------------------------
  const group = buildFoulGroup({ answers, resolution, ftResults, preFtSub });
  let projSeq = game.events.length > 0 ? game.events[game.events.length - 1].seq : 0;
  const projectedEvents = group.map((input) => ({
    seq: ++projSeq,
    ts: 0,
    period: 0,
    team: input.team ?? null,
    playerId: input.playerId ?? null,
    type: input.type,
    payload: input.payload ?? {},
  }));
  const projected = playerStatsReducer([...game.events, ...projectedEvents]);
  const nameOf = (id) => {
    if (coachIds.has(id)) return 'Head coach';
    const side = rosters.home.players.some((p) => p.playerId === id) ? 'home' : 'away';
    return playerById(side, id).name;
  };
  const newlyDq = Object.entries(projected).filter(([id, s]) => s.dq && !statsFor(stats, id).dq && !coachIds.has(id));
  const newlyEjected = Object.entries(projected).filter(([id, s]) => s.ejected && !statsFor(stats, id).ejected);

  return (
    <Modal title="Confirm foul" onClose={onClose}>
      <ul className="mb-3 flex flex-col gap-1 text-sm text-slate-700">
        {logReducer(projectedEvents, rosters).map((entry) => (
          <li key={entry.seq} className="rounded bg-slate-50 px-2 py-1">
            {entry.text}
          </li>
        ))}
      </ul>
      <p className="mb-2 text-xs text-slate-500">{resolution.possession}</p>
      {newlyDq.map(([id]) => (
        <p key={id} className="mb-1 rounded bg-red-50 px-2 py-1 text-xs font-bold text-red-700">
          {nameOf(id)} has {RULES.playerFoulLimit} fouls and is disqualified. Sub her out next.
        </p>
      ))}
      {newlyEjected.map(([id]) => (
        <p key={id} className="mb-1 rounded bg-red-600 px-2 py-1 text-xs font-bold text-white">
          {nameOf(id)} is ejected.
        </p>
      ))}
      <button type="button" onClick={commit} className="mt-2 w-full rounded-xl bg-slate-800 px-4 py-3 text-sm font-bold text-white hover:bg-slate-700">
        Save foul
      </button>
    </Modal>
  );
}
