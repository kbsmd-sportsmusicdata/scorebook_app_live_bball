// THE one source of rule constants (CLAUDE.md rules discipline), for NCAA
// Division I women's basketball. Every number here was checked against the
// official 2025-26 and 2026-27 NCAA Women's Basketball Rules Book (online
// version updated Nov. 5, 2026) and the 2026-27 NCAA WBB Table Crew Reference
// Sheet. Rule citations sit next to each value. No reducer, component, or
// wizard branch may hardcode a rule number inline — if a foul/bonus/timeout/OT
// number appears in a conditional outside this file, that's a bug.
//
// Sources:
//   Rules Book  https://ncaaorg.s3.amazonaws.com/championships/sports/basketball/rules/women/PRWBB_RulesBook.pdf
//   Table crew  https://ncaaorg.s3.amazonaws.com/championships/sports/basketball/rules/women/2026-27PRWBB_TableCrewReferenceSheet.pdf

export const RULES = {
  id: 'NCAA-WBB',
  label: 'NCAA D-I Women',

  periods: 4, // four 10-minute quarters (Rule 5-6.1)
  periodMinutes: 10,
  halftimeMinutes: 15, // Rule 5-6.1
  shotClockSeconds: 30, // Table crew: full reset to 30
  shotClockShortResetSeconds: 20, // Table crew: reset to 20 situations

  playersOnCourt: 5,
  freeThrowPoints: 1,

  // Disqualified on the FIFTH foul, "including personal and flagrant 1 fouls
  // and all technical fouls" (Rule 4-12.1). A flagrant 2 does NOT count toward
  // DQ (Appendix III foul/penalty chart) — it ejects outright instead.
  playerFoulLimit: 5,
  countsTowardPlayerLimit: {
    personal: true,
    offensive: true, // an offensive foul is a personal foul (Appendix III)
    technical: true,
    flagrant1: true, // Rule 10-13 penalty note
    flagrant2: false, // Appendix III: Count toward DQ? No
  },

  // Team fouls: personal (INCLUDING offensive), flagrant 1, flagrant 2, and
  // team, player/substitute and bench technicals all count (Rule 8-2.2).
  // Head-coach direct technicals count for the bonus; indirect ones don't
  // (Appendix III) — the app records a coach technical as a direct technical.
  countsTowardTeamFouls: {
    personal: true,
    offensive: true,
    technical: true,
    coachTechnical: true,
    teamTechnical: true,
    flagrant1: true,
    flagrant2: true,
  },
  teamFouls: {
    resetEachQuarter: true, // "beginning with the fifth team foul in a quarter" (Rule 8-2.1)
    overtimeIsExtensionOfQ4: true, // "Each overtime is an extension of the fourth quarter" (Rule 5-9.4) — Q4 team fouls carry into OT
  },

  bonus: {
    atTeamFouls: 5, // two FTs beginning with the team's 5th foul of the quarter (Rule 8-2.1, 10-10 penalty c.1)
    freeThrows: 2, // always two — no one-and-one in NCAA women's
    offensiveFoulsAwardFreeThrows: false, // "except an offensive foul" (Rule 8-2.1)
  },

  andOneFreeThrows: 1, // Rule 10-10 penalty b.1

  technicals: {
    freeThrows: 2, // player/substitute, bench, team and direct coach technicals: two FTs to any member (Appendix III)
    shooter: 'anyInGame',
    resume: 'Throw-in to the offended team at the division line opposite the scorers\u2019 table', // Appendix III
    ejectionAt: 2, // player/substitute: "automatic after two" (Appendix III)
    coachEjectionAt: 2, // head coach: two direct technicals (Appendix III); 3 indirect also ejects — not modeled
    excessiveTimeout: 'team technical: two FTs + throw-in to the offended team', // Rule 5-17.1, 2025-26 rules change 10-12.2.g
  },

  flagrant: {
    FF1: {
      freeThrows: 2, // two FTs to any member of the offended team (Rule 10-13 penalty)
      freeThrowsOnMissedThree: 3, // "unsuccessful three-point goal, three free throws"
      shooter: 'anyInGame',
      ejectionAt: 2, // two flagrant 1 fouls = ejection (Rule 4-13.2.b)
    },
    FF2: {
      freeThrows: 2,
      freeThrowsOnMissedThree: 3, // Rule 10-14 penalty
      shooter: 'anyInGame',
      immediateEjection: true, // Rule 4-13.2.a
    },
    technicalPlusFF1Ejects: true, // "one technical foul and one flagrant 1 foul" (Rule 4-13.2.d)
    resume: 'Throw-in to the offended team at the division line opposite the scorers\u2019 table',
  },

  timeouts: {
    // Electronic-media format (Rule 5-14.10) is the default: practically every
    // D-I game on TV or streaming uses it. Non-media games (Rule 5-14.9) get
    // two full timeouts instead of one — switch `format` to 'nonMedia'.
    format: 'media',
    media: { thirty: 3, full: 1 },
    nonMedia: { thirty: 3, full: 2 },
    perGameNotPerHalf: true, // the allotment is "per regulation game" — unused timeouts carry through
    overtimeExtraThirty: 1, // one more 30-second timeout each OT, plus any unused (Rule 5-14.9.b / 10.e)
    // How long each timeout lasts, for the on-screen countdown (seconds).
    length: {
      thirty: 30, // "30 seconds for a 30-second timeout" (Rule 5-14.5.b)
      full: 60, // "60 seconds for a full timeout" (Rule 5-14.5.a)
      excessive: 30, // media-format games: 30 seconds (Rule 5-17.2); non-media: a full timeout's length
      // Not set by rule: the host/media agreement decides (Table crew: Media
      // Timeout 2). 2:00 is a working default; the countdown can end early.
      media: 120,
    },
    warningHornSeconds: 15, // warning horn 15 seconds before any timeout ends (Rule 5-14.6)
    mediaTimeout: {
      perQuarter: 1, // one scheduled media timeout at or below 5:00 each quarter (Table crew; Rule 5-14.10.b)
      markMinutes: 5,
      chargedTo: 'neither team',
    },
  },

  clock: {
    tenthsUnderSeconds: 60, // the game clock shows tenths of a second in the last minute (Rule 1-18.2)
  },

  overtime: {
    minutes: 5, // Rule 5-9.3
    startsWith: 'jump ball', // Table crew: set the arrow to start the game or any overtime
    // No sudden death: overtimes continue until the score is not tied (Rule 5-9.2/3).
  },
};

// Kept as a named export so a future profile (e.g. NCAA men's) can sit beside it.
export const NCAA = RULES;
