// @ts-nocheck
/* eslint-disable */
/* =========================================================================
   LEAGUE: ranking every store for a Location login (Scorecard tab only)
   A Location login's own tabs hold only its store. The Scorecard must rank all stores, so the server also sends every store's figures
   (BOOT.league). withLeague(fn) runs fn with the dashboard's data swapped to those figures and puts the login's own data back afterwards.
   Admin and Client logins have no BOOT.league: fn simply runs.
   ========================================================================= */
import { BOOT, DATA, LOCATIONS } from './core';
import { RW_INTEG } from './reviews';

function weeklyFrom(locData) {   // the same shaping revenue.ts gives BOOT.locData
  Object.entries(locData || {}).forEach(([p, kinds]) => {
    DATA[p] = DATA[p] || {};
    Object.entries(kinds).forEach(([kind, byLoc]) => Object.entries(byLoc).forEach(([loc, v]) => {
      if (loc === 'All Locations') (DATA[p].totals = DATA[p].totals || {})[kind] = v.total;
      else (DATA[p][kind] = DATA[p][kind] || {})[loc] = v.total;
      DATA[p].rev = DATA[p].rev || {}; (DATA[p].rev[loc] = DATA[p].rev[loc] || {})[kind] = v.lines;
      DATA[p].gross = DATA[p].gross || {}; (DATA[p].gross[loc] = DATA[p].gross[loc] || {})[kind] = v.gross;
      DATA[p].ref = DATA[p].ref || {}; (DATA[p].ref[loc] = DATA[p].ref[loc] || {})[kind] = v.ref;
      DATA[p].ord = DATA[p].ord || {}; (DATA[p].ord[loc] = DATA[p].ord[loc] || {})[kind] = v.orders;
      DATA[p].ordLines = DATA[p].ordLines || {}; (DATA[p].ordLines[loc] = DATA[p].ordLines[loc] || {})[kind] = v.ordLines;
      DATA[p].disc = DATA[p].disc || {}; (DATA[p].disc[loc] = DATA[p].disc[loc] || {})[kind] = v.disc;
      DATA[p].cats = DATA[p].cats || {}; (DATA[p].cats[loc] = DATA[p].cats[loc] || {})[kind] = v.cats || {};
    }));
  });
}

export function withLeague(fn) {
  return BOOT.league ? withData(BOOT.league, BOOT.week, fn) : fn();
}
/** Runs fn with the data of the week before (every store), for last week's ranking; null when there is no week before. */
export function withPrevWeek(fn) {
  return BOOT.prevLeague ? withData(BOOT.prevLeague, BOOT.prevLeague.week, fn) : null;
}
function withData(L, meta, fn) {
  const savedData = { ...DATA }, savedLocs = [...LOCATIONS], savedInteg = { ...RW_INTEG };
  try {
    Object.keys(DATA).forEach(k => delete DATA[k]);
    Object.assign(DATA, { weekly: { meta } }, L.sections || {});
    weeklyFrom(L.locData);
    LOCATIONS.splice(0, LOCATIONS.length, ...L.locations);
    Object.keys(RW_INTEG).forEach(k => delete RW_INTEG[k]); Object.assign(RW_INTEG, L.integrations);
    return fn();
  } finally {
    Object.keys(DATA).forEach(k => delete DATA[k]); Object.assign(DATA, savedData);
    LOCATIONS.splice(0, LOCATIONS.length, ...savedLocs);
    Object.keys(RW_INTEG).forEach(k => delete RW_INTEG[k]); Object.assign(RW_INTEG, savedInteg);
  }
}
