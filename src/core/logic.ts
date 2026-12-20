/* Pure training logic. Ported from reference/index.html; every function takes the state explicitly. */
import {
  SBS_W, NOV_W, DELOADS, MAIN, AUX, SETS, adjFor, FAIL_ADJ, SKIP_ADJ, SKIP_STREAK, CALIB, NOV,
  SBS_LIFTS, NOV_LIFTS, SBS_DAYS, NOV_DAYS, OLD_SBS_HOME, SBS_DAY_LOC, homeMap, daysOf, liftsOf, variantsOf,
  type Lift, type Loc, type Prog, type CableMode,
} from '../data/program';
import { EX, GROUPS, G2M, MUSCLES, MIN_SETS, PREF, type Focus } from '../data/lib';

/* ===================== STATE ===================== */
export interface AccLog { r: (number | null)[]; wt?: number; skip?: boolean }
export interface Run {
  week: number;
  reps: Record<string, number>; fail: Record<string, boolean>; skip: Record<string, boolean>; wt: Record<string, number>;
  /** reps of every set, by "week|lift". `reps` stays the reps of the last set done, which is what the TM rule reads. */
  sets?: Record<string, (number | null)[]>;
  acc: Record<string, AccLog>;
  loc: Record<string, Loc>;        // "w|d" -> location override for that session
  swap: Record<string, string>;    // "w|d|slot" -> variant, "w|d|A<i>" -> accessory, for that session
  calib: Record<string, number>;   // variant -> calibration week (0 = recalibration requested)
  startOv: Record<string, number>; dates: Record<string, string>;
}
export interface Slot { ex: string; lo: number; hi: number; sets: number; inc: number; swappedFrom?: string; session?: boolean; keep?: boolean }
export interface NovLog { wt?: number; r?: number; done?: boolean; skip?: boolean }
interface ProgSettings { plan: Slot[][]; warn: string[]; weak: Record<string, number>; dayLoc: Loc[]; swaps: Record<string, string>; focus: Focus }
export interface State {
  v: number; savedAt: number; prog: Prog; tab: string;
  settings: { bar: number | string; plates: string; rest: Record<string, number>; cableMax: number; cableStep: number; vest: number; notify: boolean; full: boolean };
  sbs: ProgSettings & { ci: number; cycles: Run[]; e1rm: Record<string, string>; tmPct: number };
  nov: ProgSettings & { week: number; log: Record<string, NovLog>; acc: Record<string, AccLog>; loc: Record<string, Loc>; swap: Record<string, string>; dates: Record<string, string> };
  modes: Record<string, CableMode>;
  bw: Record<string, number>;
  chart: { sbs: string; nov: number; hidden: Record<string, boolean>; e1: boolean };
}

export const newRun = (): Run => ({ week: 1, reps: {}, fail: {}, skip: {}, wt: {}, acc: {}, loc: {}, swap: {}, calib: {}, startOv: {}, dates: {} });
export const defaults = (): State => ({
  v: 3, savedAt: 0, prog: 'sbs', tab: 'today',
  settings: { bar: 20, plates: '25,20,15,10,5,2.5,1.25', rest: { main: 180, aux: 120, acc: 90, nov: 120 }, cableMax: 45, cableStep: 1, vest: 20, notify: false, full: true },
  sbs: { ci: 0, cycles: [newRun()], e1rm: { squat: '80', bench: '50', dl: '100', ohp: '30' }, tmPct: 90, plan: null as any, warn: [],
    weak: { sideDelts: 2, biceps: 2, triceps: 2, back: 3, calves: 2, hams: 2, chest: 1 }, dayLoc: [...SBS_DAY_LOC], swaps: {}, focus: 'custom' },
  nov: { week: 1, log: {}, loc: {}, swap: {}, acc: {}, dates: {}, plan: null as any, warn: [], weak: { biceps: 2, triceps: 2, chest: 2, sideDelts: 2 },
    dayLoc: ['gym', 'gym', 'gym', 'gym'], swaps: {}, focus: 'custom' },
  modes: {}, bw: {}, chart: { sbs: 'main', nov: 0, hidden: {}, e1: true },
});

/** Accepts every shape the old app produced (v1: single run, v2: runs) and the current v3. */
export function migrate(s: any): State {
  if (!s.v || s.v < 2) {
    const o = s.sbs || {};
    const run = Object.assign(newRun(), { week: o.week || 1, reps: o.reps || {}, fail: o.fail || {}, skip: o.skip || {}, wt: o.wt || {}, acc: o.acc || {}, home: o.home || {} });
    s.sbs = { ci: 0, cycles: [run], e1rm: o.e1rm, tmPct: o.tmPct, plan: o.plan, weak: o.weak }; s.v = 2; if (s.tab === 'week') s.tab = 'today';
  }
  const from = s.v;
  const d: any = defaults();
  for (const k in d) if (s[k] === undefined || s[k] === null) s[k] = d[k];
  for (const p of ['sbs', 'nov', 'settings', 'chart']) for (const k in d[p]) if (s[p][k] === undefined || s[p][k] === null) s[p][k] = d[p][k];
  for (const k in d.settings.rest) if (s.settings.rest[k] == null) s.settings.rest[k] = d.settings.rest[k];
  s.sbs.cycles = s.sbs.cycles.map((c: any) => Object.assign(newRun(), c));
  if (s.sbs.ci >= s.sbs.cycles.length) s.sbs.ci = s.sbs.cycles.length - 1;
  if (!s.sbs.plan) s.sbs.plan = autoPlan('sbs', s).plan; if (!s.nov.plan) s.nov.plan = autoPlan('nov', s).plan;
  if (from < 3) upgrade3(s);
  s.v = 3;
  return s;
}

/** v2 -> v3: "home session" flags become explicit locations, and every session that already has
 *  data is pinned to the exercises it was logged with, so new defaults never rewrite history. */
function upgrade3(s: any) {
  const pin = (p: Prog, pd: any, weeks: number) => {
    const home = pd.home || {}, plan: Slot[][] = s[p].plan, lifts = liftsOf(p), days = daysOf(p);
    for (let w = 1; w <= weeks; w++) for (let d = 0; d < 4; d++) {
      const k = w + '|' + d, wasHome = !!home[k];
      const logged = Object.keys(lifts).some(id => days[d].includes(lifts[id].slot) && liftLogged(p, pd, w, id)) || Object.keys(pd.acc).some(a => a.startsWith(k + '|'));
      if (!wasHome && !logged) continue;
      pd.loc[k] = wasHome ? 'home' : 'gym';
      if (!wasHome) continue;
      if (p === 'sbs') for (const slot of days[d]) pd.swap[k + '|' + slot] = OLD_SBS_HOME[slot] || slot;
      (plan[d] || []).forEach((sl, i) => { const e = EX[sl.ex]; if (e) pd.swap[k + '|A' + i] = !e.home && e.alt ? e.alt : e.id; });
    }
    delete pd.home;
  };
  s.sbs.cycles.forEach((c: any) => pin('sbs', c, SBS_W));
  pin('nov', s.nov, NOV_W);
}
function liftLogged(p: Prog, pd: any, w: number, id: string) {
  const k = w + '|' + id;
  if (p === 'sbs') return pd.reps[k] != null || !!pd.fail[k] || !!pd.skip[k] || pd.wt[k] != null;
  const L = pd.log[k]; return !!L && (L.done != null || !!L.skip || L.wt != null || L.r != null);
}

/* ===================== HELPERS ===================== */
export const RND = 2.5;
export const mround = (x: number, inc = RND) => Math.round(x / inc + 1e-9) * inc;
export const f1 = (x: number | null | undefined) => x == null || isNaN(x) ? '–' : String(Math.round(x * 10) / 10);
export const f2 = (x: number) => String(Math.round(x * 100) / 100);
export const pct = (x: number) => (x > 0 ? '+' : '') + (Math.round(x * 1000) / 10) + '%';
export const num = (v: unknown) => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
export const isDeload = (w: number) => DELOADS.includes(w);
export const blockOf = (w: number) => Math.ceil(w / 7);
export const epley = (w: number, r: number) => r <= 1 ? w : w * (1 + r / 30);
export const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

const memos = new WeakMap<object, Map<string, any>>();
/** Call after mutating a state object. */
export function invalidate(S: State) { memos.delete(S); }
function cached<T>(S: State, k: string, fn: () => T): T {
  let m = memos.get(S); if (!m) memos.set(S, m = new Map());
  if (!m.has(k)) m.set(k, fn()); return m.get(k);
}

export function parseMax(str: unknown) {
  if (str == null) return null; const s = String(str).trim().toLowerCase().replace(',', '.');
  if (!s) return null; const m = s.match(/^([\d.]+)\s*[x×*]\s*(\d+)$/);
  if (m) return epley(+m[1], +m[2]); const n = parseFloat(s); return isNaN(n) ? null : n;
}
export function e1rmOf(S: State, id: string) {
  const L = SBS_LIFTS[id]; const own = parseMax(S.sbs.e1rm[id]);
  if (own) return own; if (L.est) { const base = parseMax(S.sbs.e1rm[L.est[0]]); return base ? base * L.est[1] : null; } return null;
}
export const P = (id: string) => SBS_LIFTS[id].t === 'main' ? MAIN : AUX;
export const cyc = (S: State, ci = S.sbs.ci) => S.sbs.cycles[ci];
export const PD = (S: State, p: Prog = S.prog): any => p === 'sbs' ? cyc(S) : S.nov;   // per-run log data
export const PS = (S: State, p: Prog = S.prog) => S[p];                                 // settings for program
export const weeksOf = (p: Prog) => p === 'sbs' ? SBS_W : NOV_W;
export const liftInfo = (id: string): Lift => SBS_LIFTS[id] || NOV_LIFTS[id];

/* ---------- location and variants ---------- */
export function locOf(S: State, p: Prog, w: number, d: number): Loc { return PD(S, p).loc[w + '|' + d] || PS(S, p).dayLoc[d] || 'gym'; }
/** Session swap, else permanent swap for this location, else the Home default, else the canonical lift. */
export function variantFor(S: State, p: Prog, w: number, d: number, slot: string): string {
  const loc = locOf(S, p, w, d);
  return PD(S, p).swap[w + '|' + d + '|' + slot] || PS(S, p).swaps[loc + '|' + slot] || (loc === 'home' && homeMap(p)[slot]) || slot;
}
export function dayIds(S: State, p: Prog, w: number, d: number) { return daysOf(p)[d].map(slot => variantFor(S, p, w, d, slot)); }
/** Rounding step for a lift: cables move in machine steps (per side), everything else in 2.5 kg. */
export function stepOf(S: State, L: { cable?: { sides: number } }) { return L.cable ? (+S.settings.cableStep || 1) * L.cable.sides : RND; }
export function modeOf(S: State, id: string): CableMode { return S.modes[id] || 'standard'; }
/** Cable load check. Stored cable kg is the total of all cables in use. */
export function cableInfo(S: State, L: { cable?: { sides: number } }, total: number | null) {
  if (!L.cable || total == null) return null;
  const side = total / L.cable.sides; return { side, sides: L.cable.sides, over: side > (+S.settings.cableMax || 45) + 1e-9 };
}

/* ---------- per-set reps ---------- */
/** Reps per set for display. Logs from before per-set tracking only know the last set. */
export function setsOf(C: Run, k: string): (number | null)[] {
  const s = C.sets && C.sets[k]; if (s) return Array.from({ length: SETS }, (_, n) => s[n] ?? null);
  const r = C.reps[k]; return Array.from({ length: SETS }, (_, n) => n === SETS - 1 && r != null ? r : null);
}
/** Logs one set. The last set you actually did counts as the "last set" for the rep target, so stopping after 3 sets scores set 3.
    With `need` (the prescribed reps), a set before that one that fell short marks the lift as a failed set. */
export function logSet(C: Run, k: string, i: number, n: number | null, need?: number) {
  const s = setsOf(C, k); s[i] = n == null ? null : Math.max(0, Math.round(n));
  const li = s.reduce((m: number, v, j) => v != null ? j : m, -1);
  C.sets = C.sets || {};
  if (li < 0) { delete C.sets[k]; delete C.reps[k]; if (need != null) delete C.fail[k]; return; }
  C.sets[k] = s; C.reps[k] = s[li]!; delete C.skip[k];
  if (need != null) { if (shortSet(s, need) >= 0) C.fail[k] = true; else delete C.fail[k]; }
}
/** Index of the first set before the last one done that is below the prescribed reps, or -1. */
export function shortSet(s: (number | null)[], need: number) {
  const li = s.reduce((m: number, v, j) => v != null ? j : m, -1);
  return s.findIndex((v, j) => v != null && j < li && v < need);
}

/* ---------- SBS training max ---------- */
/** TM from a calibration week: 0.9 x Epley e1RM of the logged last set. */
export function calibTM(C: Run, id: string) {
  const w = C.calib[id]; if (!w) return null; const r = C.reps[w + '|' + id], wt = C.wt[w + '|' + id];
  return r == null || wt == null ? null : CALIB * epley(wt, r);
}
// TM chain for run ci: tm[0] = start of week 1 … tm[21] = after week 21
export function tmChain(S: State, id: string, ci = S.sbs.ci): number[] | null {
  return cached(S, 'tm|' + id + '|' + ci, () => {
    const C = S.sbs.cycles[ci], cal = C.calib[id];
    let start = num(C.startOv[id]);
    if (start == null) { if (ci === 0) { const e = e1rmOf(S, id); start = e ? e * S.sbs.tmPct / 100 : null; } else { const prev = tmChain(S, id, ci - 1); start = prev ? prev[SBS_W] : null; } }
    const cTM = calibTM(C, id);
    if (cal === 0 || (cal && cTM == null)) return null;      // waiting for (re)calibration
    if (start == null) start = cTM;
    if (start == null) return null; const tm = [start]; let streak = 0;
    for (let w = 1; w <= SBS_W; w++) {
      const k = w + '|' + id, r = C.reps[k]; let next = tm[w - 1];
      if (w === cal) { streak = 0; tm.push(cTM!); continue; } // calibration week sets the TM, no adjustment
      if (C.skip[k]) { streak++; if (streak === SKIP_STREAK) next = tm[w - 1] * (1 + SKIP_ADJ); tm.push(next); continue; }
      if (r != null || C.fail[k]) streak = 0;
      if (C.fail[k]) next = tm[w - 1] * (1 + FAIL_ADJ);
      else if (!isDeload(w) && r != null) next = tm[w - 1] * (1 + adjFor(r - P(id).tgt[w - 1]));
      tm.push(next);
    } return tm;
  });
}
export function sbsLoad(S: State, id: string, w: number, ci = S.sbs.ci) {
  const tm = tmChain(S, id, ci); if (!tm) return null;
  const C = S.sbs.cycles[ci], ov = C.wt[w + '|' + id];
  if (C.calib[id] === w) return { planned: ov, used: ov, ov, calib: true };
  const planned = mround(tm[w - 1] * P(id).int[w - 1], stepOf(S, SBS_LIFTS[id]));
  return { planned, used: ov != null ? ov : planned, ov, calib: false };
}
/** True when this lift has no TM yet and the week should be run as a calibration week. */
export function needsCalib(S: State, id: string, ci = S.sbs.ci) { return !tmChain(S, id, ci); }

/* ---------- novice ---------- */
export interface NovWeek { sets: number; reps: number | null; wt: number | null; wtUsed: number | null; repsUsed: number | null; done?: boolean; skip: boolean }
export function novChain(S: State, id: string): NovWeek[] {
  return cached(S, 'nov|' + id, () => {
    const bw = NOV_LIFTS[id].bw, rnd = stepOf(S, NOV_LIFTS[id]);
    let st: { sets: number; reps: number | null; wt: number | null } = { sets: NOV.sets0, reps: bw ? null : NOV.reps0, wt: null }, streak = 0; const out: NovWeek[] = [];
    for (let w = 1; w <= NOV_W; w++) {
      const L = S.nov.log[w + '|' + id] || {};
      const wtUsed = bw ? null : (L.wt != null ? L.wt : st.wt); const repsUsed = bw ? (L.r != null ? L.r : st.reps) : st.reps;
      out.push({ sets: st.sets, reps: st.reps, wt: st.wt, wtUsed, repsUsed, done: L.done, skip: !!L.skip });
      const n = { sets: st.sets, reps: bw ? repsUsed : st.reps, wt: wtUsed };
      if (L.skip) { streak++; if (streak === SKIP_STREAK && n.wt != null) n.wt = mround(n.wt * (1 + SKIP_ADJ), rnd); }
      else if (L.done != null) streak = 0;
      if (L.done === true) {
        if (st.sets < NOV.sets1) n.sets = st.sets + 1;
        else {
          n.sets = NOV.sets0;
          if (bw) n.reps = (repsUsed || 0) + 1;
          else if (st.reps! < NOV.reps1) n.reps = st.reps! + NOV.repStep;
          else { n.reps = NOV.reps0; n.wt = wtUsed == null ? null : Math.max(mround(wtUsed * (1 + NOV.wtPct), rnd), wtUsed + rnd); }
        }
      }
      st = n;
    } return out;
  });
}

/* ---------- accessories ---------- */
export function baseVolume(p: Prog) {
  const v: Record<string, number> = {}; for (const k in MUSCLES) v[k] = 0;
  (p === 'sbs' ? SBS_DAYS : NOV_DAYS).flat().forEach(id => { const L = liftInfo(id); const sets = p === 'sbs' ? SETS : NOV.sets0; for (const m in L.m) v[m] += sets * L.m[m]; }); return v;
}
/** The original auto-fill, driven by per-muscle sessions per week ("Custom"). */
export function autoPlan(p: Prog, s: State) {
  const weak = s[p].weak, plan: Slot[][] = [[], [], [], []], groupDays: Record<string, number[]> = {}, base = baseVolume(p), warn: string[] = [];
  const order = Object.keys(weak).filter(g => weak[g] > 0).sort((a, b) => weak[b] - weak[a]);
  for (const g of order) {
    const exs = PREF[g].map(id => EX[id]); groupDays[g] = [];
    const occ = weak[g]; const deficit = Math.max(0, MIN_SETS - base[G2M[g]]);
    const sets = Math.min(5, Math.max(2, Math.ceil(deficit / occ)));
    for (let k = 0; k < occ; k++) {
      const cand = [0, 1, 2, 3].filter(d => plan[d].length < 4 && !groupDays[g].includes(d));
      if (!cand.length) { warn.push(GROUPS[g]); break; }
      const dist = (d: number) => groupDays[g].length ? Math.min(...groupDays[g].map(x => Math.min(Math.abs(x - d), 4 - Math.abs(x - d)))) : 0;
      cand.sort((a, b) => plan[a].length - plan[b].length || dist(b) - dist(a) || a - b);
      const d = cand[0], e = exs[k % exs.length]; groupDays[g].push(d);
      plan[d].push({ ex: e.id, lo: e.lo, hi: e.hi, sets, inc: e.inc });
    }
  }
  return { plan, warn };
}
/** What a plan slot resolves to on a given session: session swap, else the Home default on a Home day. */
export function slotView(S: State, p: Prog, w: number, d: number, sl: Slot, i: number): Slot {
  const e = EX[sl.ex], sw = PD(S, p).swap[w + '|' + d + '|A' + i];
  const id = sw && EX[sw] ? sw : locOf(S, p, w, d) === 'home' && e.halt && !sl.keep ? e.halt : sl.ex;
  if (id === sl.ex) return sl;
  const a = EX[id]; return { ex: a.id, lo: a.lo, hi: a.hi, sets: sl.sets, inc: a.inc, swappedFrom: e.id, session: !!sw };
}
export function accHist(S: State, p: Prog, w: number, d: number, ex: string) {
  const runs: [Record<string, AccLog>, number][] = p === 'sbs' ? S.sbs.cycles.slice(0, S.sbs.ci + 1).map((c, i): [Record<string, AccLog>, number] => [c.acc, i === S.sbs.ci ? w - 1 : SBS_W]).reverse() : [[S.nov.acc, w - 1]];
  for (const [acc, from] of runs) for (let x = from; x >= 1; x--) { const L = acc[x + '|' + d + '|' + ex]; if (L && !L.skip && L.r && L.r.some(v => v != null)) return { w: x, ...L }; }
  return null;
}
export interface Suggest { wt: number | null | undefined; note: string; up?: boolean; down?: boolean }
export function accSuggest(S: State, p: Prog, w: number, d: number, slot: Slot): Suggest {
  const h = accHist(S, p, w, d, slot.ex); if (!h) return { wt: null, note: `Pick a load you can do for ${slot.lo}–${slot.hi} reps at 0–2 RIR` };
  const done = h.r.slice(0, slot.sets); const topped = done.length >= slot.sets && done.every(v => v != null && v >= slot.hi);
  if (topped) return { wt: h.wt != null ? h.wt + slot.inc : null, up: true, note: slot.inc ? `All sets hit ${slot.hi} last time → +${slot.inc} kg, back to ${slot.lo}+ reps` : `All sets hit ${slot.hi} last time → heavier band or slower tempo, back to ${slot.lo}+ reps` };
  if (done.some(v => v != null && v < slot.lo)) return { wt: h.wt != null && slot.inc ? Math.max(0, h.wt - slot.inc) : h.wt, down: true,
    note: slot.inc ? `A set fell below ${slot.lo} reps last time → −${slot.inc} kg` : `A set fell below ${slot.lo} reps last time → lighter band` };
  return { wt: h.wt, note: `Same load. Beat last time: ${done.map(v => v == null ? '–' : v).join(' / ')} reps` };
}

/* ---------- completion / today ---------- */
export function liftDone(S: State, p: Prog, w: number, id: string) {
  if (p === 'sbs') { const C = cyc(S), k = w + '|' + id; return C.reps[k] != null || !!C.fail[k] || !!C.skip[k] ? (C.skip[k] ? 'skip' : 'ok') : ''; }
  const L = S.nov.log[w + '|' + id] || {}; return L.skip ? 'skip' : L.done != null ? 'ok' : '';
}
export function accDone(S: State, p: Prog, w: number, d: number, sl: Slot, i: number) {
  const v = slotView(S, p, w, d, sl, i), L = PD(S, p).acc[w + '|' + d + '|' + v.ex]; if (!L) return ''; return L.skip ? 'skip' : (L.r && L.r.some((x: number | null) => x != null)) ? 'ok' : '';
}
export type Item = { k: 'L'; id: string; slot: string } | { k: 'A'; i: number; sl: Slot };
export function dayItems(S: State, p: Prog, w: number, d: number): Item[] {
  return [...daysOf(p)[d].map((slot): Item => ({ k: 'L', id: variantFor(S, p, w, d, slot), slot })), ...PS(S, p).plan[d].map((sl, i): Item => ({ k: 'A', i, sl }))];
}
export function itemDone(S: State, p: Prog, w: number, d: number, it: Item) { return it.k === 'L' ? liftDone(S, p, w, it.id) : accDone(S, p, w, d, it.sl, it.i); }
export function dayComplete(S: State, p: Prog, w: number, d: number) { return dayItems(S, p, w, d).every(it => itemDone(S, p, w, d, it)); }
export function dayStarted(S: State, p: Prog, w: number, d: number) { return dayItems(S, p, w, d).some(it => itemDone(S, p, w, d, it)); }
export function nextSession(S: State, p: Prog = S.prog) {
  const W = weeksOf(p); let lw = 1;
  for (let w = 1; w <= W; w++) for (let d = 0; d < 4; d++) if (dayStarted(S, p, w, d)) lw = w;
  for (let w = lw; w <= W; w++) for (let d = 0; d < 4; d++) if (!dayComplete(S, p, w, d)) return { w, d, finished: false };
  return { w: W, d: 3, finished: true };
}

/* ---------- volume ---------- */
export function weekVolume(S: State, p: Prog, w: number, actual = false) {
  const v: Record<string, number> = {}, src: Record<string, string[]> = {}; for (const k in MUSCLES) { v[k] = 0; src[k] = []; }
  const add = (name: string, sets: number, m: Record<string, number>) => { for (const k in m) { v[k] += sets * m[k]; src[k].push(`${name} ${sets}×${m[k]}`); } };
  for (let d = 0; d < 4; d++) {
    dayIds(S, p, w, d).forEach(id => {
      if (actual && liftDone(S, p, w, id) === 'skip') return;
      if (p === 'sbs') add(SBS_LIFTS[id].n, SETS, SBS_LIFTS[id].m); else add(NOV_LIFTS[id].n, novChain(S, id)[w - 1].sets, NOV_LIFTS[id].m);
    });
    PS(S, p).plan[d].forEach((sl, i) => { const v2 = slotView(S, p, w, d, sl, i); if (actual && (PD(S, p).acc[w + '|' + d + '|' + v2.ex] || {}).skip) return; add(EX[v2.ex].n, v2.sets, EX[v2.ex].m); });
  }
  return { v, src };
}

/* ---------- plates & warm-ups ---------- */
export function plateList(S: State) { return String(S.settings.plates).split(/[,; ]+/).map(Number).filter(x => x > 0).sort((a, b) => b - a); }
export function platesFor(S: State, total: number): { txt: string; rest?: number } {
  const bar = +S.settings.bar || 20; if (total < bar - 1e-9) return { txt: 'lighter than the bar' };
  let side = (total - bar) / 2; const out: number[] = []; for (const p of plateList(S)) { while (side >= p - 1e-9) { out.push(p); side -= p; } }
  return { txt: out.length ? out.join(' + ') : 'empty bar', rest: side > 0.01 ? side : 0 };
}
export function warmups(S: State, work: number) {
  const bar = +S.settings.bar || 20, out: [number, number][] = [];
  if (work > bar + 5) out.push([bar, 10]);
  for (const [f, r] of [[.5, 5], [.7, 3], [.85, 1]]) { const w = mround(work * f); if (w > bar + 2 && w < work && (!out.length || w > out[out.length - 1][0])) out.push([w, r]); }
  return out;
}

/* ---------- body weight ---------- */
export const dayNum = (s: string) => Math.floor(Date.parse(s + 'T00:00:00Z') / 864e5);
export const fromDay = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
export function bwData(S: State) {
  const ents = Object.entries(S.bw).filter(([, v]) => v != null).map(([d, v]): [number, number] => [dayNum(d), v]).sort((a, b) => a[0] - b[0]);
  const avgAt = (t: number) => { const win = ents.filter(([d]) => d <= t && d > t - 7); return win.length ? win.reduce((a, [, v]) => a + v, 0) / win.length : null; };
  return { ents, avgAt };
}

/* ---------- CSV ---------- */
export function csvCell(v: unknown) { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
/** Canonical lifts of the day first, then every other variant of those slots. */
function csvIds(p: Prog, d: number) { const slots = daysOf(p)[d]; return [...slots, ...slots.flatMap(s => variantsOf(p, s).slice(1))]; }
export function trainingCsv(S: State) {
  const rows: unknown[][] = [['program', 'run', 'week', 'day', 'date', 'exercise', 'kind', 'weight_kg', 'sets', 'reps', 'status']];
  const accRows = (prog: string, run: number | string, acc: Record<string, AccLog>, w: number, d: number, date: string) =>
    Object.keys(acc).filter(k => k.startsWith(w + '|' + d + '|')).forEach(k => {
      const L = acc[k], ex = EX[k.split('|')[2]]; if (!ex) return;
      rows.push([prog, run, w, d + 1, date, ex.n, 'accessory', L.skip ? '' : L.wt ?? '', (L.r || []).filter(v => v != null).length, (L.r || []).filter(v => v != null).join(';'), L.skip ? 'skipped' : 'done']);
    });
  S.sbs.cycles.forEach((C, ci) => {
    for (let w = 1; w <= SBS_W; w++) for (let d = 0; d < 4; d++) {
      const date = C.dates[w + '|' + d] || '';
      csvIds('sbs', d).forEach(id => {
        const k = w + '|' + id; if (C.reps[k] == null && !C.fail[k] && !C.skip[k]) return;
        const ld = sbsLoad(S, id, w, ci);
        rows.push(['sbs', ci + 1, w, d + 1, date, SBS_LIFTS[id].n, SBS_LIFTS[id].t, C.skip[k] ? '' : ld ? ld.used : null, C.sets && C.sets[k] ? C.sets[k].filter(v => v != null).length : SETS, C.sets && C.sets[k] ? C.sets[k].filter(v => v != null).join(';') : C.reps[k] ?? '', C.skip[k] ? 'skipped' : C.fail[k] ? 'failed' : 'done']);
      });
      accRows('sbs', ci + 1, C.acc, w, d, date);
    }
  });
  for (let w = 1; w <= NOV_W; w++) for (let d = 0; d < 4; d++) {
    const date = S.nov.dates[w + '|' + d] || '';
    csvIds('nov', d).forEach(id => {
      const L = S.nov.log[w + '|' + id]; if (!L || (L.done == null && !L.skip)) return; const c = novChain(S, id)[w - 1];
      rows.push(['novice', '', w, d + 1, date, NOV_LIFTS[id].n, NOV_LIFTS[id].bw ? 'bodyweight' : 'lift', L.skip ? '' : c.wtUsed ?? '', c.sets, NOV_LIFTS[id].bw ? c.repsUsed : c.reps, L.skip ? 'skipped' : L.done ? 'done' : 'missed']);
    });
    accRows('novice', '', S.nov.acc, w, d, date);
  }
  return rows.map(r => r.map(csvCell).join(',')).join('\n');
}
export function bwCsv(S: State) { const { ents, avgAt } = bwData(S); return [['date', 'weight_kg', 'avg7_kg'], ...ents.map(([d, v]) => [fromDay(d), v, f2(avgAt(d)!)])].map(r => r.join(',')).join('\n'); }
