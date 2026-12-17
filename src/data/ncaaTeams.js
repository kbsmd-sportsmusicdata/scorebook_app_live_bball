// Turns the baked roster file (src/data/ncaaD1Rosters.json, built by
// scripts/build_ncaa_rosters.py) into the team objects the app uses.
//
// Team shape: { teamId, espnId, name, abbr, conference, color, altColor, logo,
//               featured: { group, apRank } | null, players: [...], coaches: [...] }
//
// color is always a readable '#rrggbb' on a white background: when ESPN's
// primary color is too light (yellow, white, pale gold), the alternate color
// is used, and if that is light too, the primary is darkened.

function luminance(hex) {
  const n = parseInt(hex, 16);
  const channel = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function darken(hex, factor = 0.55) {
  const n = parseInt(hex, 16);
  const part = (shift) => Math.round(((n >> shift) & 255) * factor).toString(16).padStart(2, '0');
  return `${part(16)}${part(8)}${part(0)}`;
}

const isHex = (v) => typeof v === 'string' && /^[0-9a-fA-F]{6}$/.test(v);

// White text on the color must stay readable: luminance above ~0.4 is too pale.
export function readableColor(primary, alt) {
  if (isHex(primary) && luminance(primary) < 0.4) return `#${primary}`;
  if (isHex(alt) && luminance(alt) < 0.4) return `#${alt}`;
  if (isHex(primary)) return `#${darken(primary)}`;
  return '#334155';
}

export function normalizeTeams(raw) {
  return raw.teams.map((t) => ({
    teamId: t.teamId,
    espnId: t.espnId,
    name: t.name,
    abbr: t.abbr,
    conference: t.conference,
    color: readableColor(t.color, t.altColor),
    altColor: isHex(t.altColor) ? `#${t.altColor}` : null,
    logo: t.logo,
    featured: t.featured ?? null,
    players: t.players.map((p) => ({ ...p, jersey: p.jersey ?? null })),
    // ESPN rosters carry no staff; one head-coach slot lets the scorer charge
    // a coach technical (counts toward the coach's own ejection, not a DQ).
    coaches: [{ coachId: `${t.teamId}-hc`, name: 'Head coach', role: 'Head Coach' }],
  }));
}

// Featured teams first (AP rank order, then watchlist A to Z), then everyone else A to Z.
export function sortTeams(teams) {
  const rank = (t) => (t.featured ? (t.featured.apRank ?? 100) : 1000);
  return [...teams].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export async function loadTeams() {
  const mod = await import('./ncaaD1Rosters.json');
  return sortTeams(normalizeTeams(mod.default ?? mod));
}

// School class as a short label for tight spaces ("Junior" → "Jr"). Blank stays blank.
const CLASS_SHORT = { Freshman: 'Fr', Sophomore: 'So', Junior: 'Jr', Senior: 'Sr', Graduate: 'Gr' };
export function classShort(cls) {
  if (!cls) return '';
  return CLASS_SHORT[cls] ?? cls;
}
