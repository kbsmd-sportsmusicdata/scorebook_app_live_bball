import { activeEvents } from './voids.js';

// Pure function over (events, rosters): the current five per team, from the
// setup starters plus SUB_IN/SUB_OUT. A disqualified player is NOT
// auto-removed — she leaves via a logged SUB_OUT like everyone else, so the
// log stays the single record of who was on the floor.
//
// onCourtAsOf answers "who was on court as of seq N".

export function onCourtAsOf(events, rosters, asOfSeq = Infinity) {
  const onCourt = {
    home: new Set(rosters.home.starterIds ?? []),
    away: new Set(rosters.away.starterIds ?? []),
  };

  for (const event of activeEvents(events)) {
    if (event.seq > asOfSeq) break;
    if (event.team !== 'home' && event.team !== 'away') continue;
    if (event.type === 'SUB_IN') onCourt[event.team].add(event.playerId);
    else if (event.type === 'SUB_OUT') onCourt[event.team].delete(event.playerId);
  }

  return { home: [...onCourt.home], away: [...onCourt.away] };
}

export function onCourtReducer(events, rosters) {
  return onCourtAsOf(events, rosters, Infinity);
}
