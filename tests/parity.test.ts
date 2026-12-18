/* Parity: random old-format backups go through the original code and through the port;
   every prescription, TM, volume number and CSV line must match exactly. */
import { describe, it, expect } from 'vitest';
import { ref, J } from './reference';
import * as L from '../src/core/logic';
import { ORIG_IDS, SBS_W, NOV_W, MAIN, AUX, NOV_LIFTS, SBS_LIFTS } from '../src/data/program';
import { EX } from '../src/data/lib';

function rng(seed: number) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const OLD_NOV = Object.keys(ref.NOV_LIFTS as object);

/** A backup as the old app would have written it (v2, or v1 when `v1` is set). */
function oldBackup(seed: number, v1 = false) {
  const R = rng(seed), chance = (p: number) => R() < p, int = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
  const base = J(ref.defaults());
  base.sbs.e1rm = { squat: chance(.2) ? '100x5' : String(int(60, 160)), bench: String(int(40, 120)), dl: chance(.2) ? '140 x 3' : String(int(80, 220)), ohp: String(int(25, 80)) };
  if (chance(.3)) base.sbs.e1rm.rdl = String(int(60, 150)); if (chance(.3)) base.sbs.e1rm.gobletSq = '30x10';
  base.sbs.tmPct = [85, 90, 95][int(0, 2)];
  for (const g of Object.keys(base.sbs.weak)) base.sbs.weak[g] = int(0, 3);
  base.sbs.plan = J(ref.autoPlan('sbs', base)); base.nov.plan = J(ref.autoPlan('nov', base));
  const accLogs = (plan: any[][], weeks: number, upTo: number) => {
    const acc: any = {}, home: any = {}, dates: any = {};
    for (let w = 1; w <= Math.min(weeks, upTo); w++) for (let d = 0; d < 4; d++) {
      if (chance(.25)) home[w + '|' + d] = true;
      if (chance(.6)) dates[w + '|' + d] = `2026-0${int(1, 9)}-${int(10, 28)}`;
      for (const sl of plan[d]) {
        const e = ref.EX[sl.ex]; const ex = home[w + '|' + d] && !e.home && e.alt ? e.alt : sl.ex;
        if (chance(.7)) acc[w + '|' + d + '|' + ex] = chance(.1) ? { r: [], skip: true } : { r: Array.from({ length: sl.sets }, () => chance(.1) ? null : int(sl.lo - 2, sl.hi + 1)), ...(chance(.8) ? { wt: int(4, 40) * 1.25 } : {}) };
      }
    }
    return { acc, home, dates };
  };
  const nRuns = v1 ? 1 : int(1, 3);
  const runs = Array.from({ length: nRuns }, (_, ci) => {
    const upTo = ci < nRuns - 1 ? SBS_W : int(1, SBS_W);
    const run: any = { week: int(1, SBS_W), reps: {}, fail: {}, skip: {}, wt: {}, startOv: {}, ...accLogs(base.sbs.plan, SBS_W, upTo) };
    for (const id of ORIG_IDS) for (let w = 1; w <= upTo; w++) {
      const k = w + '|' + id, tgt = (ref.SBS_LIFTS[id].t === 'main' ? MAIN : AUX).tgt[w - 1], x = R();
      if (x < .12) run.skip[k] = true; else if (x < .2) run.fail[k] = true; else if (x < .85) run.reps[k] = Math.max(0, tgt + int(-4, 7));
      if (chance(.15)) run.wt[k] = int(8, 60) * 2.5;
    }
    if (ci > 0 && chance(.5)) run.startOv.squat = int(60, 140);
    return run;
  });
  if (v1) { delete base.v; const { startOv, dates, ...flat } = runs[0]; base.sbs = { ...flat, e1rm: base.sbs.e1rm, tmPct: base.sbs.tmPct, plan: base.sbs.plan, weak: base.sbs.weak }; base.tab = 'week'; }
  else { base.sbs.cycles = runs; base.sbs.ci = int(0, nRuns - 1); }
  const n = accLogs(base.nov.plan, NOV_W, int(1, 30)); base.nov.acc = n.acc; base.nov.home = n.home; base.nov.dates = n.dates; base.nov.week = int(1, NOV_W);
  for (const id of OLD_NOV) for (let w = 1; w <= 30; w++) {
    const x = R(), log: any = {};
    if (x < .1) log.skip = true; else if (x < .7) log.done = true; else if (x < .85) log.done = false;
    if (ref.NOV_LIFTS[id].bw) { if (chance(.5)) log.r = int(3, 12); } else if (w === 1 || chance(.1)) log.wt = int(4, 40) * 2.5;
    if (Object.keys(log).length) base.nov.log[w + '|' + id] = log;
  }
  for (let i = 0; i < 40; i++) if (chance(.7)) base.bw[`2026-03-${String(1 + i % 28).padStart(2, '0')}`] = 70 + int(0, 50) / 10;
  if (chance(.3)) { base.settings.bar = 15; base.settings.plates = '20, 10; 5 2.5'; }
  return base;
}

/** The old app had no per-day default location: everything was "gym" unless flagged. */
function port(raw: any) { const S = L.migrate(J(raw)); S.sbs.dayLoc = ['gym', 'gym', 'gym', 'gym']; S.nov.dayLoc = ['gym', 'gym', 'gym', 'gym']; L.invalidate(S); return S; }

function compare(raw: any) {
  const O = ref.set(J(raw)), S = port(raw);
  expect(S.v).toBe(3);
  expect(J(S.sbs.plan)).toEqual(J(O.sbs.plan)); expect(J(S.nov.plan)).toEqual(J(O.nov.plan));
  const nRuns = S.sbs.cycles.length; expect(nRuns).toBe(O.sbs.cycles.length);
  for (let ci = 0; ci < nRuns; ci++) for (const id of ORIG_IDS) {
    expect(L.tmChain(S, id, ci), `tm ${id} run ${ci}`).toEqual(J(ref.tmChain(id, ci)));
    for (let w = 1; w <= SBS_W; w++) { const a = L.sbsLoad(S, id, w, ci), b = J(ref.sbsLoad(id, w, ci)); expect(a && { planned: a.planned, used: a.used, ov: a.ov }).toEqual(b); }
    expect(L.e1rmOf(S, id)).toEqual(ref.e1rmOf(id));
  }
  for (const id of OLD_NOV) expect(J(L.novChain(S, id)), `nov ${id}`).toEqual(J(ref.novChain(id)));
  for (const p of ['sbs', 'nov'] as const) {
    S.prog = p; O.prog = p; L.invalidate(S); ref.touch();
    const weeks = p === 'sbs' ? SBS_W : 30;
    for (let w = 1; w <= weeks; w++) {
      for (const actual of [false, true]) expect(J(L.weekVolume(S, p, w, actual)), `volume ${p} w${w}`).toEqual(J(ref.weekVolume(p, w, actual)));
      for (let d = 0; d < 4; d++) {
        expect(L.dayIds(S, p, w, d), `ids ${p} ${w}|${d}`).toEqual(J(ref.dayIds(p, w, d)));
        S[p].plan[d].forEach((sl, i) => {
          const a = L.slotView(S, p, w, d, sl, i), b = J(ref.slotView(p, w, d, O[p].plan[d][i]));
          expect({ ex: a.ex, lo: a.lo, hi: a.hi, sets: a.sets, inc: a.inc, swappedFrom: a.swappedFrom }).toEqual({ swappedFrom: undefined, ...b });
          expect(J(L.accSuggest(S, p, w, d, a))).toEqual(J(ref.accSuggest(p, w, d, ref.slotView(p, w, d, O[p].plan[d][i]))));
        });
      }
    }
    const a = L.nextSession(S, p), b = J(ref.nextSession(p)); expect({ w: a.w, d: a.d, finished: a.finished }).toEqual({ finished: false, ...b });
  }
  expect(L.trainingCsv(S)).toBe(ref.trainingCsv());
  expect(L.bwCsv(S)).toBe(ref.bwCsv());
  for (const kg of [10, 20, 22.5, 40, 61.25, 100, 142.5, 300]) { expect(J(L.platesFor(S, kg))).toEqual(J(ref.platesFor(kg))); expect(L.warmups(S, kg)).toEqual(J(ref.warmups(kg))); }
}

describe('parity with the original index.html', () => {
  it('same data tables', () => {
    for (const id of ORIG_IDS) for (const k of ['n', 't', 'm', 'est', 'demo', 'bb', 'db'] as const) expect((SBS_LIFTS[id] as any)[k]).toEqual(J(ref.SBS_LIFTS[id][k]));
    for (const id of OLD_NOV) for (const k of ['n', 'm', 'demo', 'bb', 'bw'] as const) expect((NOV_LIFTS[id] as any)[k] ?? undefined).toEqual(J(ref.NOV_LIFTS[id][k]) ?? undefined);
    for (const e of J(ref.LIB) as any[]) for (const k of ['n', 'g', 'm', 'lo', 'hi', 'inc', 'home', 'alt', 'demo']) expect((EX[e.id] as any)[k]).toEqual(e[k]);
    expect(MAIN).toEqual(J(ref.MAIN)); expect(AUX).toEqual(J(ref.AUX));
  });
  it('fresh install gives the same prescriptions', () => compare(J(ref.defaults())));
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('random v2 backup #%i', seed => compare(oldBackup(seed)));
  it.each([101, 102, 103, 104, 105])('random v1 backup #%i', seed => compare(oldBackup(seed, true)));
  it('custom auto-fill is unchanged for any weak-point setting', () => {
    const R = rng(7);
    for (let i = 0; i < 200; i++) {
      const s = J(ref.defaults()); for (const p of ['sbs', 'nov']) { s[p].weak = {}; for (const g of ['sideDelts', 'biceps', 'triceps', 'back', 'calves', 'hams', 'chest', 'rearDelts', 'quads']) if (R() < .8) s[p].weak[g] = Math.floor(R() * 4); }
      for (const p of ['sbs', 'nov'] as const) { const o = ref.autoPlan(p, s), n = L.autoPlan(p, s); expect(n.plan).toEqual(J(o)); expect(n.warn).toEqual(J(o.warn)); }
    }
  });
  it('helpers', () => {
    for (let d = -8; d <= 9; d++) expect(L.num(d)).toBe(d);
    for (const s of ['80', '80x8', '80 X 8', '72,5×3', '', 'abc', null, '100*1']) expect(L.parseMax(s)).toEqual(ref.parseMax(s));
    for (const x of [0, 1.24, 1.25, 33.74, 33.75, 101.3]) { expect(L.mround(x)).toBe(ref.mround(x)); expect(L.mround(x, 1.25)).toBe(ref.mround(x, 1.25)); }
  });
});
