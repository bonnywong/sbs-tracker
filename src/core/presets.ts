/* Accessory focus presets: weekly set targets per muscle, auto-fill and "Suggest". */
import { SETS, NOV, daysOf, homeMap, liftsOf, type Loc, type Prog } from '../data/program';
import { EX, LIB, GROUPS, G2M, MUSCLES, TARGETS, type Ex, type Focus } from '../data/lib';
import type { Slot, State } from './logic';

const MAX_PER_DAY = 4, MIN_PER_DAY = 2;
const fits = (e: Ex, loc: Loc) => loc === 'home' ? e.home : e.gym;
/** Higher is better. At home the cable version wins over dumbbells and bands. */
const score = (e: Ex, loc: Loc) => e.q + (loc === 'home' && e.cable ? 1.5 : 0);

/** Weekly sets per muscle from the main/auxiliary lifts at each day's default location. */
export function liftVolume(S: State, p: Prog) {
  const v: Record<string, number> = {}; for (const k in MUSCLES) v[k] = 0;
  const lifts = liftsOf(p), sets = p === 'sbs' ? SETS : NOV.sets0;
  daysOf(p).forEach((slots, d) => {
    const loc = S[p].dayLoc[d] || 'gym';
    for (const slot of slots) { const id = S[p].swaps[loc + '|' + slot] || (loc === 'home' && homeMap(p)[slot]) || slot; const m = (lifts[id] || lifts[slot]).m; for (const k in m) v[k] += sets * m[k]; }
  });
  return v;
}
/** Lifts plus an accessory plan, following each day's default location. */
export function plannedVolume(S: State, p: Prog, plan: Slot[][] = S[p].plan) {
  const v = liftVolume(S, p);
  plan.forEach((day, d) => day.forEach(sl => {
    const e0 = EX[sl.ex]; if (!e0) return; const e = (S[p].dayLoc[d] === 'home' && !sl.keep && e0.halt && EX[e0.halt]) || e0;
    for (const k in e.m) v[k] += sl.sets * e.m[k];
  }));
  return v;
}
export function targetsOf(focus: Focus) { return focus === 'custom' ? null : TARGETS[focus]; }

/** Builds 2–4 accessories per day so each muscle lands in its target range. */
export function presetPlan(S: State, p: Prog, focus: Exclude<Focus, 'custom'>) {
  const tg = TARGETS[focus], have = liftVolume(S, p), plan: Slot[][] = [[], [], [], []], warn: string[] = [];
  const loc = (d: number): Loc => S[p].dayLoc[d] || 'gym', used = new Set<string>(), stuck = new Set<string>(), want: Record<string, number> = {};
  const daysOfGroup = (g: string) => [0, 1, 2, 3].filter(d => plan[d].some(s => EX[s.ex].g === g));
  const pick = (g: string, d: number) => LIB.filter(e => e.g === g && fits(e, loc(d)) && !plan[d].some(s => s.ex === e.id))
    .sort((a, b) => (used.has(a.id) ? 1 : 0) - (used.has(b.id) ? 1 : 0) || score(b, loc(d)) - score(a, loc(d)))[0];
  const add = (g: string, d: number, sets: number) => {
    const e = pick(g, d); plan[d].push({ ex: e.id, lo: e.lo, hi: e.hi, sets, inc: e.inc }); used.add(e.id);
    for (const k in e.m) have[k] += sets * e.m[k];
  };
  const place = (g: string, gDays: number[]) => {
    const cand = [0, 1, 2, 3].filter(d => plan[d].length < MAX_PER_DAY && !gDays.includes(d) && pick(g, d));
    const dist = (d: number) => gDays.length ? Math.min(...gDays.map(x => Math.min(Math.abs(x - d), 4 - Math.abs(x - d)))) : 0;
    return cand.sort((a, b) => plan[a].length - plan[b].length || dist(b) - dist(a) || a - b)[0];
  };
  for (let guard = 0; guard < 300; guard++) {
    const needs = Object.keys(GROUPS).filter(g => !stuck.has(g)).map(g => ({ g, need: tg[g][0] - have[G2M[g]] })).filter(x => x.need > 1e-9).sort((a, b) => b.need - a.need);
    if (!needs.length) break;
    const { g, need } = needs[0], gDays = daysOfGroup(g);
    want[g] ??= need >= 11 ? 3 : need >= 5 ? 2 : 1;                       // sessions per week for this muscle
    const d = gDays.length < want[g] ? place(g, gDays) : undefined;
    if (d !== undefined) { add(g, d, Math.min(4, Math.max(2, Math.ceil(need / (want[g] - gDays.length))))); continue; }
    const mine = plan.flat().filter(s => EX[s.ex].g === g && s.sets < 5).sort((a, b) => a.sets - b.sets)[0];
    if (mine) { mine.sets++; const e = EX[mine.ex]; for (const k in e.m) have[k] += e.m[k]; continue; }
    const extra = place(g, gDays);                                         // all sessions maxed: add another day
    if (extra !== undefined) { add(g, extra, Math.min(4, Math.max(2, Math.ceil(need)))); continue; }
    stuck.add(g); warn.push(GROUPS[g]);
  }
  // at least two accessories a day: top up whichever muscle is furthest below the top of its range
  for (let d = 0; d < 4; d++) while (plan[d].length < MIN_PER_DAY) {
    const g = Object.keys(GROUPS).filter(x => !plan[d].some(s => EX[s.ex].g === x) && pick(x, d) && have[G2M[x]] + 2 <= tg[x][1])
      .sort((a, b) => (have[G2M[a]] - tg[a][1]) - (have[G2M[b]] - tg[b][1]))[0];
    if (!g) break; add(g, d, 2);
  }
  return { plan, warn, volume: have };
}

export interface Alt { id: string; n: string; why: string }
/** Three ranked alternatives for the same muscle that fit the location and are not already in that day. */
export function suggestAlts(exId: string, loc: Loc, dayExs: string[] = []): Alt[] {
  const cur = EX[exId]; if (!cur) return [];
  return LIB.filter(e => e.g === cur.g && e.id !== exId && fits(e, loc) && !dayExs.includes(e.id))
    .sort((a, b) => score(b, loc) - score(a, loc) || (b.inc ? 1 : 0) - (a.inc ? 1 : 0))
    .slice(0, 3).map(e => ({ id: e.id, n: e.n, why: reason(e, loc) }));
}
function reason(e: Ex, loc: Loc) {
  const extra = e.cable && loc === 'home' ? ' · on the Innodigym' : !e.cable && e.home && e.inc === 0 ? ' · progress by reps or a heavier band' : '';
  return e.why.charAt(0).toUpperCase() + e.why.slice(1) + extra;
}
