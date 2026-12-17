// Typed shortcut entry, pure and UI-free. Same grammar as the original WPBA
// scorebook's command bar, plus the new stats:
//
//   [h|a][jersey] [action] [a[jersey]]
//
//   made:   2 = 2-pt made · 3 = 3-pt made · m = free throw made
//   missed: 4 = 2-pt miss · 5 = 3-pt miss · x = free throw miss
//   stats:  o = off. rebound · d = def. rebound · r = rebound (the open
//           rebound question decides off/def) · t = turnover (TOV)
//           s = steal · b = block · ast = assist · f = foul (opens the foul flow)
//   assist: add a[jersey] after a made shot:  h44 2 a12
//   team:   ht d (team rebound) · at t (team turnover)
//   timeouts: h to30 · a tofull · media
//
// parseCommand(text, game, onCourt) → { ok: true, action } | { ok: false, error }
//   action.kind: 'stat'    { input, assist? }   — one stat or shot
//                'foul'    { team, playerId }
//                'timeout' { team, toType }

const SHOTS = {
  2: { type: 'SHOT_MADE', payload: { points: 2 } },
  3: { type: 'SHOT_MADE', payload: { points: 3 } },
  4: { type: 'SHOT_MISSED', payload: { shotValue: 2 } },
  5: { type: 'SHOT_MISSED', payload: { shotValue: 3 } },
};

const STATS = {
  m: { type: 'FT_MADE', payload: {} },
  ftm: { type: 'FT_MADE', payload: {} },
  x: { type: 'FT_MISSED', payload: {} },
  ftx: { type: 'FT_MISSED', payload: {} },
  o: { type: 'REBOUND', payload: { offensive: true }, team: true },
  oreb: { type: 'REBOUND', payload: { offensive: true }, team: true },
  d: { type: 'REBOUND', payload: { offensive: false }, team: true },
  dreb: { type: 'REBOUND', payload: { offensive: false }, team: true },
  r: { type: 'REBOUND', payload: { offensive: false }, team: true, fromPrompt: true },
  reb: { type: 'REBOUND', payload: { offensive: false }, team: true, fromPrompt: true },
  t: { type: 'TURNOVER', payload: {}, team: true },
  tov: { type: 'TURNOVER', payload: {}, team: true },
  s: { type: 'STEAL', payload: {} },
  stl: { type: 'STEAL', payload: {} },
  b: { type: 'BLOCK', payload: {} },
  blk: { type: 'BLOCK', payload: {} },
  ast: { type: 'ASSIST', payload: {} },
};

const TIMEOUTS = { to30: 'thirty', to: 'thirty', tofull: 'full', to60: 'full' };

const SIDE = { h: 'home', a: 'away' };

// Find a player by jersey, preferring someone on the floor.
export function findByJersey(game, onCourt, side, jersey) {
  const players = game.rosters[side].players;
  const matches = players.filter((p) => String(p.jersey ?? '') === String(jersey));
  if (matches.length === 0) {
    // "0" and "00" are different jerseys, but a typed "05" should find "5"
    const loose = players.filter((p) => p.jersey != null && Number(p.jersey) === Number(jersey) && /^\d+$/.test(String(jersey)));
    if (loose.length === 0) return null;
    matches.push(...loose);
  }
  const floor = matches.find((p) => onCourt?.[side]?.includes(p.playerId));
  return floor ?? matches[0];
}

export function parseCommand(text, game, onCourt) {
  const raw = String(text ?? '').trim().toLowerCase();
  if (!raw) return { ok: false, error: 'Type a command, like h44 2' };
  if (raw === 'media' || raw === 'mto') return { ok: true, action: { kind: 'timeout', team: 'league', toType: 'media' } };

  let tokens = raw.split(/\s+/);
  // "h44" → ["h", "44"]; "ht" → ["h", "t(eam)"]; "h 44" stays.
  const head = tokens[0].match(/^([ha])(\d{1,2}|t|tm|team)?$/);
  if (!head) return { ok: false, error: `Start with h (home) or a (away): "${tokens[0]}"` };
  const side = SIDE[head[1]];
  tokens = head[2] ? [head[2], ...tokens.slice(1)] : tokens.slice(1);

  // Team timeout: "h to30"
  if (tokens[0] && TIMEOUTS[tokens[0]]) {
    return { ok: true, action: { kind: 'timeout', team: side, toType: TIMEOUTS[tokens[0]] } };
  }

  const [who, code, extra] = tokens;
  if (!who) return { ok: false, error: 'Add a jersey number, like h44 2' };
  if (!code) return { ok: false, error: `Add an action after ${who}, like 2, 3, m or d` };

  const isTeam = who === 't' || who === 'tm' || who === 'team';
  let player = null;
  if (!isTeam) {
    if (!/^\d{1,2}$/.test(who)) return { ok: false, error: `"${who}" isn't a jersey number` };
    player = findByJersey(game, onCourt, side, who);
    if (!player) return { ok: false, error: `No #${who} on ${game.rosters[side].name}` };
  }

  if (code === 'f') {
    if (isTeam) return { ok: false, error: 'A foul needs a player' };
    return { ok: true, action: { kind: 'foul', team: side, playerId: player.playerId } };
  }

  const shot = SHOTS[code];
  const stat = STATS[code];
  const spec = shot ?? stat;
  if (!spec) return { ok: false, error: `Unknown action "${code}". Try 2, 3, 4, 5, m, x, o, d, t, s, b, ast or f` };
  if (isTeam && !spec.team) return { ok: false, error: 'Only rebounds and turnovers can go to the team' };

  const input = { type: spec.type, team: side, playerId: player?.playerId ?? null, payload: structuredClone(spec.payload) };
  const action = { kind: 'stat', input, fromPrompt: Boolean(spec.fromPrompt), player };

  if (extra) {
    const a = extra.match(/^a(\d{1,2})$/);
    if (!a) return { ok: false, error: `Add an assist as a[jersey], like a12` };
    if (spec.type !== 'SHOT_MADE') return { ok: false, error: 'An assist only goes with a made shot' };
    const passer = findByJersey(game, onCourt, side, a[1]);
    if (!passer) return { ok: false, error: `No #${a[1]} on ${game.rosters[side].name}` };
    if (passer.playerId === player?.playerId) return { ok: false, error: "A player can't assist their own shot" };
    action.assist = { type: 'ASSIST', team: side, playerId: passer.playerId, payload: {} };
  }
  return { ok: true, action };
}

export const COMMAND_HELP = [
  ['h44 2', 'Home #44 made 2'],
  ['h44 2 a12', 'Home #44 made 2, assist #12'],
  ['a5 3', 'Away #5 made 3'],
  ['h10 4 · a7 5', 'Missed 2 · missed 3'],
  ['h21 m · h21 x', 'Free throw made · missed'],
  ['a10 d · h3 o · h3 r', 'Def. · off. rebound · rebound (off/def from the play)'],
  ['ht d · at t', 'Team rebound · team turnover'],
  ['h4 t · a2 s · a15 b', 'Turnover · steal · block'],
  ['h12 ast', 'Assist on its own'],
  ['a10 f', 'Foul by away #10 (opens the foul flow)'],
  ['h to30 · a tofull · media', '30-second · full · media timeout'],
];
