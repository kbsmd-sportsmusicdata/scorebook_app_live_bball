import { activeEvents } from './voids.js';

// Pure function over events[]: where the game is in its lifecycle
// (Regulation → OT → OT2 … → Ended). NCAA has no sudden death: overtimes
// continue until the score is not tied at the end of one (Rule 5-9.2).
//
//   phase: 'pregame' | 'live' | 'break' | 'ended'

export function gamePhaseReducer(events) {
  let phase = 'pregame';
  let period = null;

  for (const event of activeEvents(events)) {
    if (event.type === 'PERIOD_START') {
      phase = 'live';
      period = event.period;
    } else if (event.type === 'PERIOD_END') {
      phase = 'break';
    } else if (event.type === 'GAME_END') {
      phase = 'ended';
    }
  }

  return { phase, period };
}
