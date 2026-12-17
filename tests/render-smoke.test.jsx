// Render smoke test: every screen and dialog renders its first step without
// throwing, using the real baked D-I rosters. (Server-side render: no browser
// needed, so it runs in the normal test suite.)
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import raw from '../src/data/ncaaD1Rosters.json';
import { normalizeTeams, sortTeams } from '../src/data/ncaaTeams.js';
import { createGame } from '../src/writers/createGame.js';
import { appendEvents } from '../src/writers/appendEvent.js';
import SetupScreen from '../src/components/SetupScreen.jsx';
import GameScreen from '../src/components/GameScreen.jsx';
import FoulWizardModal from '../src/components/FoulWizardModal.jsx';
import TimeoutDialog from '../src/components/TimeoutDialog.jsx';
import SubDialog from '../src/components/SubDialog.jsx';
import BoxScoreModal from '../src/components/BoxScoreModal.jsx';
import StatPrompt from '../src/components/StatPrompt.jsx';
import { onCourtReducer } from '../src/reducers/onCourtReducer.js';

const teams = sortTeams(normalizeTeams(raw));
const noop = () => {};

function liveGame() {
  const [home, away] = teams;
  let g = createGame({
    home: { team: home, starterIds: home.players.slice(0, 5).map((p) => p.playerId) },
    away: { team: away, starterIds: away.players.slice(0, 5).map((p) => p.playerId) },
  });
  g = appendEvents(g, [{ type: 'PERIOD_START', payload: { period: 1 } }]);
  g = appendEvents(g, [{ type: 'SHOT_MADE', team: 'home', playerId: home.players[0].playerId, payload: { points: 3 } }]);
  return g;
}

describe('baked rosters', () => {
  it('has 363 D-I teams, 54 of them featured, every player with a jersey field, position and class field', () => {
    expect(teams).toHaveLength(363);
    expect(teams.filter((t) => t.featured)).toHaveLength(54);
    expect(teams[0].featured.apRank).toBe(1);
    for (const t of teams) {
      expect(t.color).toMatch(/^#[0-9a-f]{6}$/i);
      for (const p of t.players) {
        expect(p).toHaveProperty('jersey');
        expect(p).toHaveProperty('position');
        expect(p).toHaveProperty('cls');
      }
    }
  });
});

describe('screens render', () => {
  const game = liveGame();
  const onCourt = onCourtReducer(game.events, game.rosters);

  it('setup screen', () => {
    expect(renderToString(<SetupScreen teams={teams} onComplete={noop} />)).toContain('game setup');
  });
  it('game screen (live)', () => {
    const html = renderToString(
      <GameScreen game={game} undoAvailable redoAvailable={false} pendingConfirm={false} onCommitGroup={noop} onExtendGroup={noop} onUndo={noop} onUndoGroups={noop} onRedo={noop} onCorrect={noop} onImport={noop} onDismissConfirm={noop} onExit={noop} saved />,
    );
    expect(html).toContain('OREB');
    expect(html).toContain('Saved');
    // carried over from the original scorebook
    for (const text of ['TOV', 'FT ✓', 'FT ✗', 'On court', 'Bench', '30s TO', 'Full TO', 'Media TO', '10:00', 'Start', 'press / to type']) {
      expect(html).toContain(text);
    }
    expect(html).not.toMatch(/>TO</);
  });
  it('dialogs', () => {
    expect(renderToString(<FoulWizardModal game={game} onCommitGroup={noop} onClose={noop} />)).toContain('who committed it');
    expect(renderToString(<TimeoutDialog game={game} onCommitGroup={noop} onClose={noop} />)).toContain('Media timeout');
    expect(renderToString(<SubDialog game={game} onCommitGroup={noop} onClose={noop} />)).toContain('which team');
    const box = renderToString(<BoxScoreModal game={game} onClose={noop} />);
    expect(box).toContain('DREB');
    expect(box).toContain('+/-');
    expect(box).toContain('TOV');
    expect(box).toContain('On the court');
    expect(renderToString(<TimeoutDialog game={game} excessiveFor="home" onCommitGroup={noop} onClose={noop} />)).toContain('Excessive timeout');
  });
  it('every follow-up prompt', () => {
    const home = game.rosters.home.players[0].playerId;
    for (const prompt of [
      { kind: 'assist', team: 'home', exclude: home },
      { kind: 'block', team: 'away', shotTeam: 'home' },
      { kind: 'rebound', shotTeam: 'home' },
      { kind: 'steal', team: 'away' },
      { kind: 'lostBall', team: 'home' },
    ]) {
      expect(renderToString(<StatPrompt prompt={prompt} game={game} onCourt={onCourt} onAnswer={noop} />)).toMatch(/Skip|No block/);
    }
  });
});
