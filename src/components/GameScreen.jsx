import { useEffect, useMemo, useRef, useState } from 'react';
import Scoreboard from './Scoreboard.jsx';
import CommandBar from './CommandBar.jsx';
import TimeoutOverlay from './TimeoutOverlay.jsx';
import EventInspector from './EventInspector.jsx';
import FoulsPanel from './FoulsPanel.jsx';
import ScoringSurface from './ScoringSurface.jsx';
import FoulWizardModal from './FoulWizardModal.jsx';
import SubDialog from './SubDialog.jsx';
import TimeoutDialog from './TimeoutDialog.jsx';
import HistoryModal from './HistoryModal.jsx';
import UndoConfirmModal from './UndoConfirmModal.jsx';
import RunningScorePanel from './RunningScorePanel.jsx';
import TimeoutsPanel from './TimeoutsPanel.jsx';
import BoxScoreModal from './BoxScoreModal.jsx';
import StatPrompt from './StatPrompt.jsx';
import ExportImportModal from './ExportImportModal.jsx';
import { scoreReducer } from '../reducers/scoreReducer.js';
import { teamFoulsReducer } from '../reducers/teamFoulsReducer.js';
import { playerStatsReducer } from '../reducers/playerStatsReducer.js';
import { onCourtReducer } from '../reducers/onCourtReducer.js';
import { gamePhaseReducer } from '../reducers/gamePhaseReducer.js';
import { timeoutsReducer } from '../reducers/timeoutsReducer.js';
import { describeLastGroup, undoStepCount } from '../writers/undo.js';
import { promptAfter, answerPrompt } from '../writers/statPrompts.js';
import { parseCommand } from '../writers/commands.js';
import {
  clockForPeriod,
  formatClock,
  loadClock,
  pauseClock,
  remainingAt,
  saveClock,
  setClock,
  startClock,
  timeoutIn,
  timeoutSeconds,
} from '../writers/gameClock.js';

const SIDE_LABEL = { home: 'Home', away: 'Away' };
const DESCRIBE = {
  SHOT_MADE: (p) => `made ${p.points}`,
  SHOT_MISSED: (p) => `missed ${p.shotValue}`,
  FT_MADE: () => 'free throw made',
  FT_MISSED: () => 'free throw missed',
  REBOUND: (p) => (p.offensive ? 'offensive rebound' : 'defensive rebound'),
  TURNOVER: () => 'turnover',
  STEAL: () => 'steal',
  BLOCK: () => 'block',
  ASSIST: () => 'assist',
};

export default function GameScreen({
  game,
  undoAvailable,
  redoAvailable,
  pendingConfirm,
  onCommitGroup,
  onExtendGroup,
  onUndo,
  onUndoGroups,
  onRedo,
  onCorrect,
  onImport,
  onDismissConfirm,
  onExit,
  saved = false,
}) {
  const [dialog, setDialog] = useState(null); // 'foul' | 'sub' | 'timeout' | 'history' | 'box' | 'export' | null
  // Undo stepper: open flag + count of undos performed inside it this visit.
  // The preview is recomputed live from game.events on every render, so each
  // confirmed pop refreshes to the next group with the modal still open.
  const [undoStepper, setUndoStepper] = useState(null); // { undone: n } | null

  const score = useMemo(() => scoreReducer(game.events), [game.events]);
  const teamFouls = useMemo(() => teamFoulsReducer(game.events), [game.events]);
  const playerStats = useMemo(() => playerStatsReducer(game.events), [game.events]);
  const onCourt = useMemo(() => onCourtReducer(game.events, game.rosters), [game.events, game.rosters]);
  const phase = useMemo(() => gamePhaseReducer(game.events), [game.events]);
  const timeouts = useMemo(() => timeoutsReducer(game.events), [game.events]);

  // The follow-up question after a play (assist / block / rebound / steal).
  // Session-only UI state: it never goes in the game document.
  const [prompt, setPrompt] = useState(null);
  const [foulPreset, setFoulPreset] = useState(null); // { team, playerId } from a typed "f"
  const [excessiveFor, setExcessiveFor] = useState(null);
  const commandRef = useRef(null);

  // ---- game clock (a scorer's aid kept on this device, not in the log) ------
  const [clock, setClockState] = useState(() => loadClock(game.gameId) ?? clockForPeriod(game.gameId, phase.period));
  const [timeoutRun, setTimeoutRun] = useState(null); // { team, toType, endsAt }
  const [now, setNow] = useState(() => Date.now());
  const ticking = clock.running || timeoutRun != null;
  useEffect(() => {
    if (!ticking) return undefined;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [ticking]);
  useEffect(() => saveClock(clock), [clock]);
  // A new quarter (or an undo back across one) resets the clock to its length.
  // A different game (an import that kept this screen mounted) loads its own clock.
  useEffect(() => {
    if (clock.gameId !== game.gameId) {
      setClockState(loadClock(game.gameId) ?? clockForPeriod(game.gameId, phase.period));
    } else if (clock.period !== phase.period) {
      setClockState(clockForPeriod(game.gameId, phase.period));
    }
  }, [phase.period, clock.period, clock.gameId, game.gameId]);
  // Stop at 0:00, and whenever the quarter or game ends.
  const remainingMs = remainingAt(clock, now);
  useEffect(() => {
    if (clock.running && (remainingMs <= 0 || phase.phase !== 'live')) setClockState((c) => pauseClock(c, Date.now()));
  }, [clock.running, remainingMs, phase.phase]);
  const toggleClock = () => {
    if (phase.phase !== 'live') return;
    const t = Date.now();
    setNow(t);
    setClockState((c) => (c.running ? pauseClock(c, t) : startClock(c, t)));
  };
  const clockStamp = () => (phase.phase === 'live' ? formatClock(remainingAt(clock, Date.now())) : null);
  const stamp = (inputs) => {
    const reading = clockStamp();
    return reading == null ? inputs : inputs.map((i) => (i.type === 'PERIOD_START' || i.clock != null ? i : { ...i, clock: reading }));
  };

  // Single commit path for every input flow. Saving a play replaces any open
  // follow-up question with the one this play raises (if any). A timeout
  // stops the game clock and starts the timeout countdown.
  const commitGroup = (inputs) => {
    onCommitGroup(stamp(inputs));
    setPrompt(promptAfter(inputs));
    const to = timeoutIn(inputs);
    if (to) {
      const t = Date.now();
      setClockState((c) => pauseClock(c, t));
      setNow(t);
      setTimeoutRun({ ...to, endsAt: t + timeoutSeconds(to.toType) * 1000 });
    }
  };

  // A prompt answer joins the play's undo-group, so one undo removes both.
  const answer = (choice) => {
    const { inputs, next } = answerPrompt(prompt, choice);
    if (inputs.length > 0) onExtendGroup(stamp(inputs));
    setPrompt(next);
  };

  const takeTimeout = (team, toType) => commitGroup([{ type: 'TIMEOUT', team, payload: { toType } }]);

  // ---- typed / spoken commands ----------------------------------------------
  const who = (input) => {
    if (!input.playerId) return `${SIDE_LABEL[input.team]} team`;
    const p = game.rosters[input.team].players.find((x) => x.playerId === input.playerId);
    return `${SIDE_LABEL[input.team]} #${p?.jersey ?? '?'} ${p?.name ?? ''}`.trim();
  };
  const runCommand = (text) => {
    if (phase.phase !== 'live') return { ok: false, error: 'Start the quarter first' };
    const parsed = parseCommand(text, game, onCourt);
    if (!parsed.ok) return parsed;
    const a = parsed.action;

    if (a.kind === 'timeout') {
      if (a.toType === 'media') {
        if (!timeouts.mediaAvailableThisPeriod) return { ok: false, error: 'The media timeout is already taken this quarter' };
        takeTimeout('league', 'media');
        return { ok: true, message: 'Media timeout' };
      }
      if (timeouts[a.team][a.toType] <= 0) {
        return { ok: false, error: `${game.rosters[a.team].name} has no ${a.toType === 'full' ? 'full' : '30-second'} timeouts left` };
      }
      takeTimeout(a.team, a.toType);
      return { ok: true, message: `${game.rosters[a.team].name} ${a.toType === 'full' ? 'full' : '30-second'} timeout` };
    }

    if (a.kind === 'foul') {
      setFoulPreset({ team: a.team, playerId: a.playerId });
      setDialog('foul');
      return { ok: true, message: 'Foul: finish it in the foul window' };
    }

    const { input } = a;
    const message = `${who(input)}: ${DESCRIBE[input.type](input.payload)}${a.assist ? `, assist ${who(a.assist).replace(/^(Home|Away) /, '')}` : ''}`;
    // A command that matches the open question answers it (same undo-group).
    if (prompt) {
      const sameTeam = input.team === prompt.team;
      const answers =
        (prompt.kind === 'assist' && input.type === 'ASSIST' && sameTeam && input.playerId && input.playerId !== prompt.exclude) ||
        (prompt.kind === 'block' && input.type === 'BLOCK' && sameTeam && input.playerId) ||
        (prompt.kind === 'steal' && input.type === 'STEAL' && sameTeam && input.playerId) ||
        (prompt.kind === 'lostBall' && input.type === 'TURNOVER' && sameTeam);
      if (answers) {
        answer({ playerId: input.playerId });
        return { ok: true, message };
      }
      // A rebound typed while "Blocked?" is open means no block, then the rebound.
      const reboundPrompt = prompt.kind === 'block' ? answerPrompt(prompt, { skip: true }).next : prompt;
      if (reboundPrompt?.kind === 'rebound' && input.type === 'REBOUND') {
        const offensive = input.team === reboundPrompt.shotTeam;
        const { inputs } = answerPrompt(reboundPrompt, { side: input.team, playerId: input.playerId });
        onExtendGroup(stamp(inputs));
        setPrompt(null);
        return { ok: true, message: `${who(input)}: ${offensive ? 'offensive' : 'defensive'} rebound` };
      }
    }
    if (a.fromPrompt) return { ok: false, error: 'No rebound question is open: use o (offensive) or d (defensive)' };
    commitGroup(a.assist ? [input, a.assist] : [input]);
    return { ok: true, message };
  };

  const tapUndo = () => {
    if (!undoAvailable) return;
    setPrompt(null);
    if (pendingConfirm) {
      setUndoStepper({ undone: 0 });
    } else {
      onUndo();
    }
  };

  // Keyboard: space starts/stops the clock, / jumps to the command bar,
  // Ctrl/Cmd+Z undoes. Ignored while typing or while a window is open.
  const keyHandler = useRef(null);
  keyHandler.current = (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    if (dialog || undoStepper || timeoutRun) return;
    if (e.key === '/') {
      e.preventDefault();
      commandRef.current?.focus();
    } else if (e.key === ' ' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      toggleClock();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      tapUndo();
    }
  };
  useEffect(() => {
    const onKey = (e) => keyHandler.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const timeoutSecondsLeft = timeoutRun ? Math.ceil((timeoutRun.endsAt - now) / 1000) : 0;

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-3 py-2 md:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="truncate text-sm font-semibold text-slate-500">
          {game.rosters.home.name} vs {game.rosters.away.name}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {saved && <span className="text-xs text-slate-400" title="Saved on this device after every tap">Saved ✓</span>}
          <button
            type="button"
            disabled={!undoAvailable}
            onClick={tapUndo}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            title={pendingConfirm ? 'Confirm the next undo step' : 'Undo the last event group'}
          >
            {pendingConfirm ? '↶ Undo…' : '↶ Undo'}
          </button>
          <button
            type="button"
            disabled={!redoAvailable}
            onClick={() => {
              setPrompt(null);
              onRedo();
            }}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            ↷ Redo
          </button>
          <button
            type="button"
            onClick={() => setDialog('history')}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            History
          </button>
          <span className="mx-1 h-6 w-px bg-slate-200" />
          <button
            type="button"
            onClick={() => setDialog('box')}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Box score
          </button>
          <button
            type="button"
            onClick={() => setDialog('export')}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Export
          </button>
          <span className="mx-1 h-6 w-px bg-slate-200" />
          <button
            type="button"
            onClick={onExit}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Exit
          </button>
        </div>
        </div>
        <div className="mx-auto mt-2 max-w-6xl">
          <Scoreboard
            rosters={game.rosters}
            score={score}
            teamFouls={teamFouls}
            timeouts={timeouts}
            phase={phase}
            remainingMs={remainingMs}
            running={clock.running}
            onToggleClock={toggleClock}
            onSetClock={(ms) => setClockState((c) => setClock(c, ms, Date.now()))}
            onTimeout={takeTimeout}
            onMedia={() => takeTimeout('league', 'media')}
            onExcessive={(side) => {
              setExcessiveFor(side);
              setDialog('timeout');
            }}
          />
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl flex-col gap-4 p-3 md:p-6">
        <CommandBar inputRef={commandRef} rosters={game.rosters} onRun={runCommand} disabled={phase.phase !== 'live'} />
        <StatPrompt prompt={phase.phase === 'live' ? prompt : null} game={game} onCourt={onCourt} onAnswer={answer} />
        <ScoringSurface
          game={game}
          phase={phase}
          onCourt={onCourt}
          playerStats={playerStats}
          onCommitGroup={commitGroup}
          onOpenFoul={() => setDialog('foul')}
          onOpenSub={() => setDialog('sub')}
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <TimeoutsPanel game={game} />
          <RunningScorePanel game={game} />
        </div>
        <FoulsPanel teamFouls={teamFouls} playerStats={playerStats} rosters={game.rosters} />
        <EventInspector game={game} onAppend={(input) => commitGroup([input])} />
      </div>

      {dialog === 'foul' && (
        <FoulWizardModal
          game={game}
          preset={foulPreset}
          onCommitGroup={commitGroup}
          onClose={() => {
            setFoulPreset(null);
            setDialog(null);
          }}
        />
      )}
      {dialog === 'sub' && <SubDialog game={game} onCommitGroup={commitGroup} onClose={() => setDialog(null)} />}
      {dialog === 'timeout' && (
        <TimeoutDialog
          game={game}
          excessiveFor={excessiveFor}
          onCommitGroup={commitGroup}
          onClose={() => {
            setExcessiveFor(null);
            setDialog(null);
          }}
        />
      )}
      {timeoutRun && (
        <TimeoutOverlay
          run={timeoutRun}
          rosters={game.rosters}
          secondsLeft={timeoutSecondsLeft}
          gameClock={formatClock(remainingMs)}
          onAddTime={(sec) => setTimeoutRun((r) => ({ ...r, endsAt: r.endsAt + sec * 1000 }))}
          onClose={() => setTimeoutRun(null)}
          onResume={() => {
            setTimeoutRun(null);
            toggleClock();
          }}
        />
      )}
      {dialog === 'history' && (
        <HistoryModal
          game={game}
          onUndoToSeq={(_seq, n) => {
            setPrompt(null);
            onUndoGroups(n);
            setDialog(null);
          }}
          onCorrect={(voidsSeq, reason) => {
            // A correction can void the play an open question is about.
            setPrompt(null);
            onCorrect(voidsSeq, reason);
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'box' && <BoxScoreModal game={game} onClose={() => setDialog(null)} />}
      {dialog === 'export' && (
        <ExportImportModal
          game={game}
          onImport={(imported) => {
            setPrompt(null);
            setTimeoutRun(null);
            onImport(imported);
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {undoStepper && (
        <UndoConfirmModal
          description={describeLastGroup(game.events, game.rosters)}
          stepsRemaining={undoStepCount(game.events)}
          undoneCount={undoStepper.undone}
          onConfirm={() => {
            onUndo();
            setUndoStepper({ undone: undoStepper.undone + 1 }); // stays open, preview refreshes
          }}
          onCancel={() => {
            setUndoStepper(null);
            onDismissConfirm();
          }}
        />
      )}
    </main>
  );
}
