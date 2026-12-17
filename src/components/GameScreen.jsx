import { useMemo, useState } from 'react';
import ScoreBar from './ScoreBar.jsx';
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

  // Single commit path for every input flow. Saving a play replaces any open
  // follow-up question with the one this play raises (if any).
  const commitGroup = (inputs) => {
    onCommitGroup(inputs);
    setPrompt(promptAfter(inputs));
  };

  // A prompt answer joins the play's undo-group, so one undo removes both.
  const answer = (choice) => {
    const { inputs, next } = answerPrompt(prompt, choice);
    if (inputs.length > 0) onExtendGroup(inputs);
    setPrompt(next);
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

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <div>
          <h1 className="text-lg font-bold text-slate-800">
            {game.rosters.home.name} vs {game.rosters.away.name}
          </h1>
          <p className="font-mono text-xs text-slate-400">{game.gameId}</p>
        </div>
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
      </header>

      <div className="mx-auto flex max-w-6xl flex-col gap-4 p-3 md:p-6">
        <ScoreBar score={score} rosters={game.rosters} teamFouls={teamFouls} />
        <StatPrompt prompt={phase.phase === 'live' ? prompt : null} game={game} onCourt={onCourt} onAnswer={answer} />
        <ScoringSurface
          game={game}
          phase={phase}
          onCourt={onCourt}
          playerStats={playerStats}
          onCommitGroup={commitGroup}
          onOpenFoul={() => setDialog('foul')}
          onOpenSub={() => setDialog('sub')}
          onOpenTimeout={() => setDialog('timeout')}
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <TimeoutsPanel game={game} />
          <RunningScorePanel game={game} />
        </div>
        <FoulsPanel teamFouls={teamFouls} playerStats={playerStats} rosters={game.rosters} />
        <EventInspector game={game} onAppend={(input) => commitGroup([input])} />
      </div>

      {dialog === 'foul' && <FoulWizardModal game={game} onCommitGroup={commitGroup} onClose={() => setDialog(null)} />}
      {dialog === 'sub' && <SubDialog game={game} onCommitGroup={commitGroup} onClose={() => setDialog(null)} />}
      {dialog === 'timeout' && <TimeoutDialog game={game} onCommitGroup={commitGroup} onClose={() => setDialog(null)} />}
      {dialog === 'history' && (
        <HistoryModal
          game={game}
          onUndoToSeq={(_seq, n) => {
            setPrompt(null);
            onUndoGroups(n);
            setDialog(null);
          }}
          onCorrect={(voidsSeq, reason) => {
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
