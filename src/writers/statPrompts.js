// GameChanger-style follow-up prompts, pure and UI-free.
//
// After the scorer saves a play, the app asks the natural next question:
//   made shot        → "Assist?"            (a teammate on the floor, or skip)
//   missed shot      → "Blocked?" then "Rebound?"
//   missed last FT   → "Rebound?"           (live-ball free throws only)
//   turnover         → "Stolen?"            (an opponent on the floor, or skip)
//   steal            → "Who lost it?"       (an opponent, team, or skip)
// One tap skips each question. Every answer is appended into the SAME
// undo-group as the play that triggered it, so one undo removes the shot and
// its block/rebound/assist together.
//
// promptAfter(inputs) → prompt | null
//   prompt: { kind: 'assist' | 'block' | 'rebound' | 'steal' | 'lostBall',
//             team, exclude?, shotTeam? }
// answerPrompt(prompt, choice) → { inputs, next }
//   choice: { playerId } | { team: true, offensive? } | { skip: true }
//   for rebounds, choice also carries side: which team got the ball.

const other = (team) => (team === 'home' ? 'away' : 'home');

// Free throws whose miss leaves a live ball (a rebound is possible). A
// technical's or flagrant's free throws end with a throw-in instead.
const LIVE_BALL_FT_CONTEXTS = new Set(['bonus', 'andOne', 'shootingFoul']);

export function promptAfter(inputs) {
  if (!inputs || inputs.length === 0) return null;
  const last = inputs[inputs.length - 1];
  const first = inputs[0];

  if (inputs.length === 1 && first.type === 'SHOT_MADE') {
    return { kind: 'assist', team: first.team, exclude: first.playerId };
  }
  if (inputs.length === 1 && first.type === 'SHOT_MISSED') {
    return { kind: 'block', team: other(first.team), shotTeam: first.team };
  }
  if (inputs.length === 1 && first.type === 'TURNOVER') {
    return { kind: 'steal', team: other(first.team) };
  }
  if (inputs.length === 1 && first.type === 'STEAL') {
    return { kind: 'lostBall', team: other(first.team) };
  }
  if (last.type === 'FT_MISSED') {
    const { n, of } = last.payload?.attemptOf ?? {};
    const isLast = n == null || of == null || n === of;
    // A quick free throw (tapped on the surface, no foul attached) has no
    // context: offer the rebound, one tap skips it.
    const context = last.payload?.context;
    if (isLast && (context == null || LIVE_BALL_FT_CONTEXTS.has(context))) {
      return { kind: 'rebound', shotTeam: last.team };
    }
  }
  return null;
}

export function answerPrompt(prompt, choice) {
  const skip = !choice || choice.skip;
  switch (prompt.kind) {
    case 'assist':
      return { inputs: skip ? [] : [{ type: 'ASSIST', team: prompt.team, playerId: choice.playerId, payload: {} }], next: null };
    case 'block': {
      const next = { kind: 'rebound', shotTeam: prompt.shotTeam };
      return { inputs: skip ? [] : [{ type: 'BLOCK', team: prompt.team, playerId: choice.playerId, payload: {} }], next };
    }
    case 'rebound': {
      if (skip) return { inputs: [], next: null };
      // choice.side: the team that came up with the ball
      const offensive = choice.side === prompt.shotTeam;
      return {
        inputs: [{ type: 'REBOUND', team: choice.side, playerId: choice.playerId ?? null, payload: { offensive } }],
        next: null,
      };
    }
    case 'steal':
      return { inputs: skip ? [] : [{ type: 'STEAL', team: prompt.team, playerId: choice.playerId, payload: {} }], next: null };
    case 'lostBall':
      return {
        inputs: skip ? [] : [{ type: 'TURNOVER', team: prompt.team, playerId: choice.playerId ?? null, payload: {} }],
        next: null,
      };
    default:
      return { inputs: [], next: null };
  }
}

export const PROMPT_TITLES = {
  assist: 'Assist?',
  block: 'Blocked?',
  rebound: 'Rebound?',
  steal: 'Stolen?',
  lostBall: 'Who lost it?',
};
