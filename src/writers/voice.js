// Voice entry: turns what the browser heard into a typed command (see
// writers/commands.js), so voice and keyboard share one path. Pure and
// UI-free; the browser's speech recognition lives in components/CommandBar.
//
//   "home forty four two"              → h44 2
//   "away five three pointer"          → a5 3
//   "home twenty one free throw made"  → h21 m
//   "away ten missed three"            → a10 5
//   "home three layup assist twelve"   → h3 2 a12
//   "away team rebound"                → at r
//   "home timeout" / "media timeout"   → h to30 / media
//
// Team words: home / away / visitor(s), or any word of either team's name or
// its abbreviation ("Wildcats", "UConn").

const UNITS = { zero: 0, oh: 0, o: 0, one: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8, ate: 8, nine: 9 };
const TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// Multi-word actions first (longest match wins).
const ACTIONS = [
  [['free', 'throw', 'made'], 'm'], [['free', 'throw', 'good'], 'm'], [['free', 'throw', 'make'], 'm'],
  [['free', 'throw', 'missed'], 'x'], [['free', 'throw', 'miss'], 'x'], [['free', 'throw', 'no', 'good'], 'x'],
  [['missed', 'free', 'throw'], 'x'], [['made', 'free', 'throw'], 'm'],
  [['missed', 'three', 'pointer'], '5'], [['missed', 'three'], '5'], [['miss', 'three'], '5'], [['three', 'pointer', 'missed'], '5'], [['three', 'missed'], '5'],
  [['missed', 'two'], '4'], [['miss', 'two'], '4'], [['missed', 'layup'], '4'], [['missed', 'jumper'], '4'], [['missed', 'shot'], '4'], [['two', 'missed'], '4'],
  [['made', 'three', 'pointer'], '3'], [['made', 'three'], '3'], [['made', 'a', 'three'], '3'], [['three', 'pointer', 'made'], '3'], [['three', 'made'], '3'],
  [['made', 'two'], '2'], [['made', 'layup'], '2'], [['made', 'jumper'], '2'], [['made', 'shot'], '2'], [['two', 'made'], '2'],
  [['three', 'pointer'], '3'], [['three'], '3'], [['trey'], '3'],
  [['two'], '2'], [['layup'], '2'], [['jumper'], '2'], [['bucket'], '2'], [['basket'], '2'], [['dunk'], '2'], [['made'], '2'],
  [['offensive', 'rebound'], 'o'], [['offensive', 'board'], 'o'],
  [['defensive', 'rebound'], 'd'], [['defensive', 'board'], 'd'],
  [['rebound'], 'r'], [['board'], 'r'],
  [['turnover'], 't'], [['turn', 'over'], 't'],
  [['steal'], 's'], [['block'], 'b'], [['blocked'], 'b'], [['assist'], 'ast'], [['foul'], 'f'],
];

function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[#.,!?]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\bnumber\b/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

// Read a jersey number starting at words[i]: digits, "double zero",
// "twenty two", "fourteen", "five". Returns { value, next } or null.
function readNumber(words, i) {
  const w = words[i];
  if (w == null) return null;
  if (/^\d{1,2}$/.test(w)) return { value: w, next: i + 1 };
  if (w === 'double' && (words[i + 1] === 'zero' || words[i + 1] === 'oh' || words[i + 1] === 'o')) return { value: '00', next: i + 2 };
  if (w in TEENS) return { value: String(TEENS[w]), next: i + 1 };
  if (w in TENS) {
    const u = words[i + 1];
    if (u in UNITS && UNITS[u] > 0) return { value: String(TENS[w] + UNITS[u]), next: i + 2 };
    return { value: String(TENS[w]), next: i + 1 };
  }
  if (w in UNITS) return { value: String(UNITS[w]), next: i + 1 };
  return null;
}

function matchAction(words, i) {
  for (const [phrase, code] of ACTIONS) {
    if (phrase.every((p, k) => words[i + k] === p)) return { code, next: i + phrase.length };
  }
  return null;
}

function teamWords(team) {
  const words = new Set();
  for (const w of normalize(team?.name)) if (w.length > 2) words.add(w);
  if (team?.abbr) words.add(String(team.abbr).toLowerCase());
  return words;
}

export function speechToCommand(transcript, rosters) {
  const words = normalize(transcript);
  if (words.length === 0) return { ok: false, error: "Didn't catch that" };

  if (words.includes('media')) return { ok: true, command: 'media' };

  const homeWords = teamWords(rosters?.home);
  const awayWords = teamWords(rosters?.away);
  let side = null;
  let i = 0;
  for (; i < words.length; i++) {
    const w = words[i];
    if (w === 'home') side = 'h';
    else if (w === 'away' || w === 'visitor' || w === 'visitors' || w === 'road') side = 'a';
    else if (homeWords.has(w) && !awayWords.has(w)) side = 'h';
    else if (awayWords.has(w) && !homeWords.has(w)) side = 'a';
    if (side) break;
  }
  if (!side) return { ok: false, error: 'Say home or away (or a team name) first' };
  i += 1;
  // skip any further words of the same team name ("north carolina tar heels")
  const sameTeam = side === 'h' ? homeWords : awayWords;
  while (i < words.length && sameTeam.has(words[i])) i += 1;

  // "home timeout", "away full timeout", "home thirty second time out"
  const TIMEOUT_WORDS = new Set(['full', 'thirty', '30', 'second', 'sixty', '60', 'a']);
  let j = i;
  while (j < words.length && TIMEOUT_WORDS.has(words[j])) j += 1;
  if (words[j] === 'timeout' || (words[j] === 'time' && words[j + 1] === 'out')) {
    const kind = words.slice(i, j);
    const full = kind.includes('full') || kind.includes('sixty') || kind.includes('60') || words.slice(j).includes('full');
    return { ok: true, command: `${side} ${full ? 'tofull' : 'to30'}` };
  }

  let who;
  if (words[i] === 'team') {
    who = 't';
    i += 1;
  } else {
    const n = readNumber(words, i);
    if (!n) return { ok: false, error: 'Say the jersey number after the team' };
    who = n.value;
    i = n.next;
  }

  const action = matchAction(words, i);
  if (!action) return { ok: false, error: `Didn't hear a play after #${who}` };
  i = action.next;

  let assist = '';
  const at = words.indexOf('assist', i);
  if (at !== -1 && action.code !== 'ast') {
    const n = readNumber(words, at + (words[at + 1] === 'by' ? 2 : 1));
    if (n) assist = ` a${n.value}`;
  }
  return { ok: true, command: `${side}${who} ${action.code}${assist}` };
}

export function speechRecognitionSupported() {
  return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}
