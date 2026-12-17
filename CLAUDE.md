# CLAUDE.md — Scorebook v2 Agent Brief

This file is read automatically at the start of every Claude Code session in this repo. It is the standing brief — the rules below apply to every phase, every file, every session, unless Krystal explicitly overrides one in the moment.

---

## What this project is

An event-sourced basketball scorebook for **NCAA Division I women's basketball**, used by Krystal to practice live scoring college games as she watches them and as part of her sports data portfolio. Personal tool for iPad and laptop: no auth, no multi-user, no backend. Installable and usable offline.

The app was first built for the WPBA (Women's Professional Basketball Association); it was repurposed to NCAA D-I in December 2026. `spec/` is the original WPBA-era spec set: its architecture, event taxonomy, undo and export rules still apply, but **its rule numbers and WPBA scenarios do not**. For rules, `src/rules/ncaa.js` and the official NCAA rules book are the source of truth.

---

## The one architectural rule that overrides all others

**Nothing stores computed state. Everything derives from `events[]`.**

A game is `{ gameId, meta, rosters, events: [] }`. Score, fouls, bonus status, box score, +/- — every one of these is a pure function over the event list, recomputed on read, never cached as its own piece of state. If you find yourself writing `const [bonusActive, setBonusActive] = useState(...)` — stop. That value must come from a reducer reading `events`, not from stored state.

Autosave stores exactly the game document (nothing derived) in `localStorage`, and restoring it is a replay, like a JSON import.

**The game clock is the one exception, and it is not game state.** It is a scorer's aid kept in step with the broadcast (`writers/gameClock.js`, saved per game under its own `localStorage` key). Score and stats never read it. Each event saved while a quarter is live is stamped with the clock reading (`event.clock`, e.g. `"9:37"`) so the play-by-play shows the time.

Undo pops the last undo-group. Correction (an official post-hoc change) ≠ undo — corrections append a `CORRECTION {voidsSeq}` event and leave the original visible-but-voided; they never mutate or delete array entries.

**Undo-groups:** a play and its follow-up stats are one group. A missed shot, the block on it and the rebound after it share one `groupSeq` (`appendToLastGroup`), so one undo removes all of them. Same for a make + assist, a turnover + steal, and a foul + its free throws.

---

## Rules discipline — non-negotiable

Every game-rule constant (foul limits, bonus threshold, timeout counts, OT length, free-throw counts) lives in **one file**: `src/rules/ncaa.js`. No reducer, component, or wizard branch may hardcode a rule number inline. If a number like `5`, `2`, or `30` appears in a rule conditional anywhere outside `src/rules/ncaa.js`, that's a bug — pull it into config and reference it.

Every number in `ncaa.js` cites its rule in the **2025-26 and 2026-27 NCAA Women's Basketball Rules Book** (online version updated Nov. 5, 2026) or the 2026-27 NCAA women's table crew reference sheet; both URLs are at the top of the file. Do not lean on general basketball knowledge: NCAA women's, NCAA men's, WNBA and WPBA all differ (quarters vs halves, bonus at 5 vs 7/10, DQ at 5 vs 6, timeouts per game vs per half).

---

## Testing discipline — the process rule

`tests/ncaa-scenarios.test.js` holds the NCAA scenarios, each naming the rule it checks. They are the acceptance criteria for the reducers and the foul wizard.

> **If a test expectation seems wrong to you, STOP and flag it — do not silently change the test to match your implementation.**

Run the full suite after every change (`npm test`), and `npm run build` before pushing. `tests/render-smoke.test.jsx` renders every screen and dialog with the real baked rosters, so a component crash shows up in the suite.

---

## Known traps (NCAA D-I women's)

| # | Trap | Rule |
|---|---|---|
| 1 | Four 10-minute **quarters**, not halves; OT is 5 minutes; no sudden death, play OTs until not tied | 5-6.1, 5-9 |
| 2 | Bonus = 2 FTs starting with a team's **5th** foul of each quarter; no 1-and-1, no double bonus | 8-2.1 |
| 3 | OT is an extension of Q4: Q4 team fouls **carry into** overtime | 5-9.4 |
| 4 | DQ at **5** fouls; personal, FF1 and all technicals count toward the five; FF2 does not (it ejects) | 4-12.1, App. III |
| 5 | Offensive fouls: personal + team foul + turnover, but **never** free throws, even in the bonus | 8-2.1 |
| 6 | And-one = 1 FT; missed 2 = 2; missed 3 = 3 | 10-10 |
| 7 | Technical = 2 FTs by any player in the game, then ball at the division line | App. III |
| 8 | Ejection: FF2, two FF1s, two technicals, or one technical + one FF1 | 4-13.2 |
| 9 | Timeouts are per **game**: media games 3×30s + 1 full, non-media 3×30s + 2 full; each OT adds one 30s; media timeout at/under 5:00 each quarter, charged to neither team | 5-14.9, 5-14.10 |
| 10 | Excessive timeout = team technical (2 FTs); its only entry point is the `TIMEOUT` flow, never the foul wizard | 5-17 |

---

## Open items — do not silently resolve these; they need Krystal's input

- Timeout format defaults to **media** (`RULES.timeouts.format`). Non-media games would need a toggle at setup.
- Media timeout length: the rules book leaves it to the host/TV agreement. Countdown default is 2:00 (`RULES.timeouts.length.media`), with +30s and an early end in the timeout window.
- The Media TO button is available once per quarter (Q1 to Q4) and is charged to neither team. The rules let a team timeout at or under 5:00 become the media timeout; the app doesn't convert one automatically.
- Indirect (bench/assistant) coach technicals and administrative technicals are not modeled separately; a head-coach technical counts toward team fouls.
- Rosters are the 2026-27 ESPN pull (`docs/rosters/wbb_espn_rosters_2027.parquet`). ESPN gives no coaching staff, so each team has a single "Head coach" slot for coach technicals.
- All 363 D-I programs are baked in, with Krystal's ~50 teams (AP Top 25 week of Dec 14 + her watchlist) shown first. She planned to start with just her ~50 and add the remaining Power 4 teams later; trim the D-I list if she prefers the smaller set.

---

## Tech stack

React 19 (Vite 6), Tailwind 4, Vitest 3. Static Netlify build. Service worker (`public/sw.js`) + web manifest for install and offline. No runtime network dependency once the app has been opened once.

## Folder structure

```
src/
├── rules/        ncaa.js — the ONE source of rule constants
├── reducers/     pure functions over events[]
├── components/
├── data/         ncaaD1Rosters.json (generated) + ncaaTeams.js (loader, color fix, sorting)
└── writers/      appendEvent(), foul wizard logic, follow-up stat prompts, autosave, export
docs/rosters/     source data: ESPN parquet, D-I program list, featured teams list
scripts/          build_ncaa_rosters.py (regenerates the roster JSON), make_icons.py
public/           manifest, service worker, icons
spec/             WPBA-era spec set (architecture still applies; rule numbers do not)
tests/            Vitest
```

**Rosters:** edit `docs/rosters/featured_teams_2026-27.csv` (her teams) or `docs/rosters/ncaa_d1_wbb_teams_2026-27.csv` (the D-I list), then run `python3 scripts/build_ncaa_rosters.py` (needs pandas + pyarrow) and commit the regenerated `src/data/ncaaD1Rosters.json`. Players carry `playerId`, `name`, `jersey`, `position`, `cls` (school class) and `height`.

## Phase sequence

- [x] **Phases 0–5 (WPBA)** — scaffold, event log core, rules + foul reducers, input UI, undo/redo + corrections, derived views + JSON export
- [x] **NCAA conversion (Dec 2026)**
  - [x] 1. NCAA rules file (`src/rules/ncaa.js`), reducers and foul wizard rewritten against the rules book
  - [x] 2. WPBA-only flows removed: quarter-point standings, last-2:00 trigger, sudden death, special 1-FT fouls (take foul, flop, defensive 3 seconds, away-from-play), re-entry under penalty
  - [x] 3. D-I rosters (363 teams, ESPN colors and logos), team search, her teams first; jersey, position and class per player
  - [x] 4. GameChanger-style follow-up prompts: assist after a make, block then rebound after a miss, rebound after a missed live-ball last FT, steal after a turnover; one tap skips; one undo removes the whole play
  - [x] 5. Box score: OREB, DREB, REB, AST, TOV, STL, BLK, +/-, FG/3P/FT %; whole-number percentages show no decimal
  - [x] 6. Autosave after every tap + installable offline app
  - [x] 7. Carried over from the original WPBA scorebook (amazing-douhua-92961f.netlify.app): game clock with tap-to-set, scoreboard with quarter and splits, one timeout button per type per team + Media TO, timeout auto-stops the clock with a countdown and a restart prompt at 0, typed commands (`writers/commands.js`, `/` to focus, space = clock, Ctrl/Cmd+Z = undo), voice entry (`writers/voice.js`, browser speech recognition), on-court ● / bench ○ markers, FT ✓ / FT ✗ quick buttons. Turnovers are **TOV** everywhere; **TO** means timeout.
- [ ] **Phase 6** — Real-time second screen (stretch)
- [ ] **Phase 7** — Polish (non-media timeout toggle, dark mode, play-by-play view, possession arrow on the scoreboard)

**Update the checkboxes above as work completes.** This is the fastest way for a new session to know where the project actually stands without Krystal re-explaining it.

## When unsure

Stop and ask, rather than guessing and shipping. Verify against the NCAA rules book, then write code, not the reverse.
