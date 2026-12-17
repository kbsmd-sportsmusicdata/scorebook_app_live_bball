import { RULES } from '../rules/ncaa.js';

// The game clock and the timeout countdown, pure and UI-free.
//
// The clock is NOT part of the event log: the log stays the source of truth
// for the score and stats, and the clock is a scorer's aid that you keep in
// step with the TV. Each event is stamped with the clock reading at the moment
// it was saved (event.clock, e.g. "9:37"), so the play-by-play shows the time.
//
// Clock state: { gameId, period, remainingMs, running, runningSince }
//   runningSince: Date.now() when the clock was last started (null if stopped)

export const CLOCK_KEY = 'scorebook.ncaaWbb.clock.v1';

export function periodLengthMs(period) {
  const minutes = period != null && period > RULES.periods ? RULES.overtime.minutes : RULES.periodMinutes;
  return minutes * 60 * 1000;
}

export function clockForPeriod(gameId, period) {
  return { gameId, period, remainingMs: period == null ? periodLengthMs(1) : periodLengthMs(period), running: false, runningSince: null };
}

export function remainingAt(state, now) {
  if (!state.running || state.runningSince == null) return state.remainingMs;
  return Math.max(0, state.remainingMs - (now - state.runningSince));
}

export function startClock(state, now) {
  if (state.running || state.remainingMs <= 0) return state;
  return { ...state, running: true, runningSince: now };
}

export function pauseClock(state, now) {
  if (!state.running) return state;
  return { ...state, running: false, runningSince: null, remainingMs: remainingAt(state, now) };
}

export function setClock(state, remainingMs, now) {
  const capped = Math.max(0, Math.min(remainingMs, periodLengthMs(state.period)));
  return { ...state, remainingMs: capped, runningSince: state.running ? now : null };
}

// "9:37" above a minute; "45.3" (tenths) in the last minute (Rule 1-18.2).
export function formatClock(ms) {
  const safe = Math.max(0, ms);
  if (safe < RULES.clock.tenthsUnderSeconds * 1000) {
    const tenths = Math.floor(safe / 100);
    return `${Math.floor(tenths / 10)}.${tenths % 10}`;
  }
  const totalSeconds = Math.ceil(safe / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Accepts "9:37", "937", "0:45.3", "45.3", "45". Returns ms, or null.
export function parseClockInput(text) {
  const t = String(text ?? '').trim();
  let m = t.match(/^(\d{1,2}):(\d{2})(?:\.(\d))?$/);
  if (m) return (Number(m[1]) * 60 + Number(m[2])) * 1000 + (m[3] ? Number(m[3]) * 100 : 0);
  m = t.match(/^(\d{1,2})(\d{2})$/);
  if (m) return (Number(m[1]) * 60 + Number(m[2])) * 1000;
  m = t.match(/^(\d{1,2})(?:\.(\d))?$/);
  if (m) return Number(m[1]) * 1000 + (m[2] ? Number(m[2]) * 100 : 0);
  return null;
}

// ---- timeouts ----------------------------------------------------------------

export function timeoutSeconds(toType) {
  return RULES.timeouts.length[toType] ?? RULES.timeouts.length.thirty;
}

// The timeout that a saved group starts, if any: { team, toType } | null.
export function timeoutIn(inputs) {
  const t = (inputs ?? []).find((i) => i.type === 'TIMEOUT');
  return t ? { team: t.team, toType: t.payload?.toType ?? 'thirty' } : null;
}

// ---- persistence (this device only) ------------------------------------------

function defaultStore() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function saveClock(state, store = defaultStore()) {
  if (!store) return;
  try {
    store.setItem(CLOCK_KEY, JSON.stringify(state));
  } catch {
    // storage full or blocked: the clock just won't survive a refresh
  }
}

export function loadClock(gameId, store = defaultStore()) {
  if (!store) return null;
  try {
    const raw = store.getItem(CLOCK_KEY);
    if (!raw) return null;
    const state = JSON.parse(raw);
    return state?.gameId === gameId && typeof state.remainingMs === 'number' ? state : null;
  } catch {
    return null;
  }
}
