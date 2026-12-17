import { useEffect, useState } from 'react';
import { loadTeams } from './data/ncaaTeams.js';
import { createGame } from './writers/createGame.js';
import { appendEvents, appendToLastGroup } from './writers/appendEvent.js';
import { popLastGroup } from './writers/undo.js';
import { loadSavedGame, saveGame, clearSavedGame } from './writers/autosave.js';
import SetupScreen from './components/SetupScreen.jsx';
import GameScreen from './components/GameScreen.jsx';

// The game document { meta, rosters, events } is the ONLY persistent state.
// Everything on screen derives from game.events via reducers.
//
// Autosave: the game document is written to this device (localStorage) after
// every change and restored on load, so a refresh, a closed tab or a dead
// battery never loses a game. Exit clears it.
//
// undoStack lives ALONGSIDE the game (not inside it): session-only
// scaffolding, not part of what a JSON export/import must round-trip.
export default function App() {
  const [teams, setTeams] = useState(null);
  const [game, setGame] = useState(() => loadSavedGame());
  const [undoStack, setUndoStack] = useState([]);
  // The FIRST undo after a commit fires immediately; the second-in-a-row asks
  // for confirmation. Any commit or redo resets it.
  const [pendingConfirm, setPendingConfirm] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (game) setSaved(saveGame(game));
  }, [game]);

  useEffect(() => {
    if (!game && !teams) loadTeams().then(setTeams);
  }, [game, teams]);

  if (!game) {
    if (!teams) {
      return <main className="flex min-h-screen items-center justify-center bg-slate-100 text-sm text-slate-500">Loading teams…</main>;
    }
    return (
      <SetupScreen
        teams={teams}
        onComplete={(setup) => {
          setGame(createGame(setup));
          setUndoStack([]);
          setPendingConfirm(false);
        }}
      />
    );
  }

  // Functional update: a commit that arrives late (a voice result) still
  // appends to the newest game, never to the copy it was created with.
  const commitGroup = (inputs) => {
    setGame((current) => (current ? appendEvents(current, inputs) : current));
    setUndoStack([]); // standard undo/redo semantic: any new action wipes redo history
    setPendingConfirm(false);
  };

  // A follow-up stat (assist, block, rebound, steal) joins the play it answers.
  const extendGroup = (inputs) => {
    setGame((current) => appendToLastGroup(current, inputs));
    setUndoStack([]);
    setPendingConfirm(false);
  };

  const undoOne = () => {
    const [remaining, removed] = popLastGroup(game.events);
    if (removed.length === 0) return;
    setGame({ ...game, events: remaining });
    setUndoStack([...undoStack, removed]);
    setPendingConfirm(true);
  };

  const undoGroups = (count) => {
    let events = game.events;
    const removedGroups = [];
    for (let i = 0; i < count; i++) {
      const [next, removed] = popLastGroup(events);
      if (removed.length === 0) break;
      events = next;
      removedGroups.push(removed);
    }
    if (removedGroups.length === 0) return;
    setGame({ ...game, events });
    setUndoStack([...undoStack, ...removedGroups]);
    setPendingConfirm(false); // bulk undo is intentional; next single Undo starts fresh
  };

  const redoOne = () => {
    if (undoStack.length === 0) return;
    const next = undoStack[undoStack.length - 1];
    setGame(appendEvents(game, next));
    setUndoStack(undoStack.slice(0, -1));
    setPendingConfirm(false);
  };

  const correct = (voidsSeq, reason) => commitGroup([{ type: 'CORRECTION', payload: { voidsSeq, reason } }]);

  const importGame = (restored) => {
    // Import replaces the current game with the log-derived document. Undo/redo
    // history is intentionally lost: it does not survive a JSON round-trip.
    setGame(restored);
    setUndoStack([]);
    setPendingConfirm(false);
  };

  return (
    <GameScreen
      // A different game (an import) starts with fresh screen state: its own
      // clock, no open question, no timeout countdown.
      key={game.gameId}
      game={game}
      saved={saved}
      undoAvailable={game.events.length > 0}
      redoAvailable={undoStack.length > 0}
      pendingConfirm={pendingConfirm}
      onCommitGroup={commitGroup}
      onExtendGroup={extendGroup}
      onUndo={undoOne}
      onUndoGroups={undoGroups}
      onRedo={redoOne}
      onCorrect={correct}
      onImport={importGame}
      onDismissConfirm={() => setPendingConfirm(false)}
      onExit={() => {
        if (window.confirm('Exit this game? It will be removed from this device. Export it first if you want to keep it.')) {
          clearSavedGame();
          setGame(null);
          setUndoStack([]);
          setPendingConfirm(false);
        }
      }}
    />
  );
}
