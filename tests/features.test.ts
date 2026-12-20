/* Rules written out as plain examples, plus the new behaviour (variants, calibration, cables, presets). */
import { describe, it, expect } from 'vitest';
import * as L from '../src/core/logic';
import { presetPlan, plannedVolume, suggestAlts, liftVolume } from '../src/core/presets';
import { adjFor, MAIN, SBS_W, SBS_LIFTS, NOV_LIFTS, SBS_HOME, variantsOf, SBS_DAYS, NOV_DAYS } from '../src/data/program';
import { EX, LIB, GROUPS, G2M, TARGETS, type Focus } from '../src/data/lib';

const fresh = () => L.migrate(L.defaults());
const edit = (S: L.State, fn: (C: L.Run) => void) => { fn(L.cyc(S)); L.invalidate(S); };

describe('SBS training max rules', () => {
  it('adjustment table', () => {
    expect([-5, -2, -1, 0, 1, 2, 3, 4, 5, 9].map(adjFor)).toEqual([-0.05, -0.05, -0.02, 0, 0.005, 0.01, 0.015, 0.02, 0.03, 0.03]);
  });
  it('start TM = 90% of e1RM, load = TM x intensity rounded to 2.5', () => {
    const S = fresh(); const tm = L.tmChain(S, 'squat')!;
    expect(tm[0]).toBe(72); expect(tm).toHaveLength(SBS_W + 1);
    expect(L.sbsLoad(S, 'squat', 1)!.planned).toBe(50);       // 72 x 0.70 = 50.4
    expect(L.e1rmOf(S, 'rdl')).toBe(75);                       // 75% of deadlift
  });
  it('reps vs target move the TM; deload weeks do not', () => {
    const S = fresh(); edit(S, C => { C.reps['1|squat'] = MAIN.tgt[0] + 2; C.reps['2|squat'] = MAIN.tgt[1] - 1; C.reps['7|squat'] = 30; });
    const tm = L.tmChain(S, 'squat')!;
    expect(tm[1]).toBeCloseTo(72 * 1.01, 10); expect(tm[2]).toBeCloseTo(72 * 1.01 * 0.98, 10); expect(tm[7]).toBe(tm[6]);
  });
  it('failed set = −5%, skip holds, third skip in a row = −5%', () => {
    const S = fresh(); edit(S, C => { C.fail['1|bench'] = true; C.skip['2|bench'] = C.skip['3|bench'] = C.skip['4|bench'] = C.skip['5|bench'] = true; });
    const tm = L.tmChain(S, 'bench')!;
    expect(tm[1]).toBeCloseTo(45 * 0.95, 10); expect(tm[2]).toBe(tm[1]); expect(tm[3]).toBe(tm[1]); expect(tm[4]).toBeCloseTo(tm[1] * 0.95, 10); expect(tm[5]).toBe(tm[4]);
  });
  it('run N+1 starts from run N final TMs unless overridden', () => {
    const S = fresh(); edit(S, C => { C.reps['1|dl'] = MAIN.tgt[0] + 5; });
    S.sbs.cycles.push(L.newRun()); S.sbs.ci = 1; L.invalidate(S);
    expect(L.tmChain(S, 'dl', 1)![0]).toBeCloseTo(90 * 1.03, 10);
    edit(S, C => { C.startOv.dl = 100; }); expect(L.tmChain(S, 'dl', 1)![0]).toBe(100);
  });
  it('Epley', () => { expect(L.epley(100, 1)).toBe(100); expect(L.epley(90, 10)).toBeCloseTo(120, 10); expect(L.parseMax('90x10')).toBeCloseTo(120, 10); });
});

describe('novice cycle', () => {
  it('3×8 → 5×8 → 3×10 … 5×12 → 3×8 at +10%', () => {
    const S = fresh(); S.nov.log['1|nSquat'] = { wt: 50, done: true }; for (let w = 2; w <= 10; w++) S.nov.log[w + '|nSquat'] = { done: true };
    const c = L.novChain(S, 'nSquat');
    expect(c.slice(0, 10).map(x => `${x.sets}x${x.reps}@${x.wtUsed}`)).toEqual(['3x8@50', '4x8@50', '5x8@50', '3x10@50', '4x10@50', '5x10@50', '3x12@50', '4x12@50', '5x12@50', '3x8@55']);
  });
  it('No repeats, third skip in a row drops 5%', () => {
    const S = fresh(); S.nov.log['1|nSquat'] = { wt: 100, done: false }; for (const w of [2, 3, 4]) S.nov.log[w + '|nSquat'] = { skip: true };
    const c = L.novChain(S, 'nSquat'); expect(c[1].sets).toBe(3); expect(c[3].wtUsed).toBe(100); expect(c[4].wtUsed).toBe(95);
  });
});

describe('accessories: double progression', () => {
  const slot = { ex: 'curlInc', lo: 8, hi: 15, sets: 3, inc: 1 };
  const at = (r: (number | null)[], wt = 10) => { const S = fresh(); edit(S, C => { C.acc['1|0|curlInc'] = { r, wt }; }); return L.accSuggest(S, 'sbs', 2, 0, slot); };
  it('all sets at top → +increment', () => expect(at([15, 15, 16])).toMatchObject({ wt: 11, up: true }));
  it('any set below range → −increment', () => expect(at([12, 9, 7])).toMatchObject({ wt: 9, down: true }));
  it('otherwise same load', () => expect(at([15, 13, 12]).wt).toBe(10));
  it('skipped sessions are ignored', () => {
    const S = fresh(); edit(S, C => { C.acc['1|0|curlInc'] = { r: [15, 15, 15], wt: 10 }; C.acc['2|0|curlInc'] = { r: [], skip: true }; });
    expect(L.accSuggest(S, 'sbs', 3, 0, slot).wt).toBe(11);
  });
});

describe('locations and variants', () => {
  it('defaults: day 1 and 3 gym, day 2 and 4 home with Innodigym variants', () => {
    const S = fresh();
    expect([0, 1, 2, 3].map(d => L.locOf(S, 'sbs', 1, d))).toEqual(['gym', 'home', 'gym', 'home']);
    expect(L.dayIds(S, 'sbs', 1, 0)).toEqual(['squat', 'dbBench', 'rdl']);
    expect(L.dayIds(S, 'sbs', 1, 1)).toEqual(['cBench', 'cFrontSq', 'cSeatOhp']);
    expect(L.dayIds(S, 'sbs', 1, 3)).toEqual(['cOhp', 'cSplit']);
  });
  it('session location toggle, session swap and permanent swap', () => {
    const S = fresh(); edit(S, C => { C.loc['1|0'] = 'home'; C.swap['1|0|rdl'] = 'rdl'; });
    expect(L.dayIds(S, 'sbs', 1, 0)).toEqual(['cSquat', 'dbBench', 'rdl']);
    expect(L.dayIds(S, 'sbs', 2, 0)).toEqual(['squat', 'dbBench', 'rdl']);
    S.sbs.swaps['home|legPress'] = 'gobletSq'; S.sbs.swaps['gym|dbBench'] = 'cgBench'; L.invalidate(S);
    expect(L.dayIds(S, 'sbs', 5, 1)[1]).toBe('gobletSq'); expect(L.dayIds(S, 'sbs', 5, 0)[1]).toBe('cgBench');
  });
  it('every variant belongs to a real slot and every Home default exists', () => {
    for (const [lifts, days] of [[SBS_LIFTS, SBS_DAYS], [NOV_LIFTS, NOV_DAYS]] as const) for (const id in lifts) expect(days.flat()).toContain(lifts[id].slot);
    for (const s in SBS_HOME) expect(SBS_LIFTS[SBS_HOME[s]].slot).toBe(s);
    expect(variantsOf('sbs', 'legPress')).toEqual(['legPress', 'gobletSq', 'cFrontSq', 'cPauseSq', 'frontSq', 'pauseSq']);
    for (const e of LIB) { if (e.halt) expect(EX[e.halt].home).toBe(true); expect(e.lo).toBeGreaterThanOrEqual(8); expect(e.hi).toBeLessThanOrEqual(20); }
  });
  it('each variant keeps its own TM: other variants in the slot do not touch it', () => {
    const S = fresh(); edit(S, C => { C.reps['1|gobletSq'] = 30; C.fail['2|legPress'] = true; });
    expect(L.tmChain(S, 'gobletSq')![1]).toBeGreaterThan(L.tmChain(S, 'gobletSq')![0]);
    expect(L.tmChain(S, 'legPress')![1]).toBe(L.tmChain(S, 'legPress')![0]);
    expect(L.tmChain(S, 'gobletSq')![2]).toBe(L.tmChain(S, 'gobletSq')![1]);
  });
  it('old "home session" history keeps the exercises it was logged with', () => {
    const old: any = { v: 2, prog: 'sbs', sbs: { ci: 0, cycles: [{ week: 2, reps: { '1|gobletSq': 14, '1|bench': 12 }, fail: {}, skip: {}, wt: {}, acc: { '1|1|latBand': { r: [15, 15], wt: 0 } }, home: { '1|1': true }, startOv: {}, dates: {} }],
      e1rm: { squat: '100', bench: '60', dl: '120', ohp: '40' }, tmPct: 90, weak: { sideDelts: 1 }, plan: [[], [{ ex: 'latCable', lo: 12, hi: 20, sets: 2, inc: 1.25 }], [], []] }, nov: {} };
    const S = L.migrate(old);
    expect(L.dayIds(S, 'sbs', 1, 1)).toEqual(['bench', 'gobletSq', 'dbOhp']);
    expect(L.slotView(S, 'sbs', 1, 1, S.sbs.plan[1][0], 0).ex).toBe('latBand');
    expect(L.dayIds(S, 'sbs', 2, 1)).toEqual(['cBench', 'cFrontSq', 'cSeatOhp']);       // future weeks follow the new default
    expect(L.slotView(S, 'sbs', 2, 1, S.sbs.plan[1][0], 0).ex).toBe('cLatRaise');
    expect((S.sbs.cycles[0] as any).home).toBeUndefined();
  });
});

describe('calibration week', () => {
  it('a cable variant has no TM until calibrated; TM = 0.9 × e1RM of the last set', () => {
    const S = fresh(); expect(L.tmChain(S, 'cBench')).toBeNull(); expect(L.needsCalib(S, 'cBench')).toBe(true);
    edit(S, C => { C.calib.cBench = 3; C.wt['3|cBench'] = 60; }); expect(L.tmChain(S, 'cBench')).toBeNull();
    edit(S, C => { C.reps['3|cBench'] = 10; });
    const tm = L.tmChain(S, 'cBench')!, want = 0.9 * 60 * (1 + 10 / 30);
    expect(tm[3]).toBeCloseTo(want, 10); expect(tm[0]).toBeCloseTo(want, 10);
    expect(L.sbsLoad(S, 'cBench', 3)).toMatchObject({ used: 60, calib: true });
    expect(L.sbsLoad(S, 'cBench', 4)!.planned).toBe(L.mround(want * MAIN.int[3], 2));   // 1 kg per side = 2 kg steps
  });
  it('the calibration week itself never adjusts the TM; later weeks do', () => {
    const S = fresh(); edit(S, C => { C.calib.cBench = 3; C.wt['3|cBench'] = 60; C.reps['3|cBench'] = 30; C.reps['4|cBench'] = MAIN.tgt[3] + 1; });
    const tm = L.tmChain(S, 'cBench')!; expect(tm[3]).toBeCloseTo(0.9 * 120, 10); expect(tm[4]).toBeCloseTo(tm[3] * 1.005, 10);
  });
  it('carries into the next run, and recalibration can be requested', () => {
    const S = fresh(); edit(S, C => { C.calib.cOhp = 1; C.wt['1|cOhp'] = 30; C.reps['1|cOhp'] = 10; });
    S.sbs.cycles.push(L.newRun()); S.sbs.ci = 1; L.invalidate(S);
    expect(L.tmChain(S, 'cOhp', 1)![0]).toBeCloseTo(36, 10);
    edit(S, C => { C.calib.cOhp = 0; }); expect(L.tmChain(S, 'cOhp', 1)).toBeNull();
    edit(S, C => { C.calib.cOhp = 2; C.wt['2|cOhp'] = 40; C.reps['2|cOhp'] = 15; });
    const tm = L.tmChain(S, 'cOhp', 1)!; expect(tm[0]).toBeCloseTo(36, 10); expect(tm[2]).toBeCloseTo(54, 10);
  });
});

describe('cables', () => {
  it('loads are totals; warns above 45 kg per side', () => {
    const S = fresh();
    expect(L.cableInfo(S, SBS_LIFTS.cSquat, 90)).toEqual({ side: 45, sides: 2, over: false });
    expect(L.cableInfo(S, SBS_LIFTS.cSquat, 92)!.over).toBe(true);
    expect(L.cableInfo(S, EX.cLatRaise, 10)).toEqual({ side: 10, sides: 1, over: false });
    expect(L.cableInfo(S, SBS_LIFTS.squat, 200)).toBeNull();
    expect(L.stepOf(S, SBS_LIFTS.cSquat)).toBe(2); expect(L.stepOf(S, EX.cLatRaise)).toBe(1); expect(L.stepOf(S, SBS_LIFTS.squat)).toBe(2.5);
  });
  it('main and auxiliary cable lifts default to Standard and do not offer Eccentric; arm and chest accessories do', () => {
    const S = fresh();
    for (const id in SBS_LIFTS) { const c = SBS_LIFTS[id].cable; if (c) { expect(L.modeOf(S, id)).toBe('standard'); expect(c.modes).not.toContain('eccentric'); } }
    for (const id of ['cCurl', 'cSkull', 'cOhTri', 'cFly']) expect(EX[id].cable!.modes).toContain('eccentric');
    for (const id of ['cRow', 'cLegCurl', 'cCalf']) expect(EX[id].cable!.modes).not.toContain('eccentric');
  });
});

describe('focus presets', () => {
  const presets = Object.keys(TARGETS) as Exclude<Focus, 'custom'>[];
  for (const p of ['sbs', 'nov'] as const) for (const f of presets) it(`${p} · ${f}`, () => {
    const S = fresh(); const { plan, warn, volume } = presetPlan(S, p, f);
    expect(plannedVolume(S, p, plan)).toEqual(volume);
    plan.forEach((day, d) => {
      expect(day.length).toBeGreaterThanOrEqual(2); expect(day.length).toBeLessThanOrEqual(4);
      expect(new Set(day.map(s => EX[s.ex].g)).size).toBe(day.length);                     // a muscle once per day
      for (const s of day) {
        const e = EX[s.ex]; expect(S[p].dayLoc[d] === 'home' ? e.home : e.gym).toBe(true);
        expect(s.sets).toBeGreaterThanOrEqual(2); expect(s.sets).toBeLessThanOrEqual(5); expect(s.lo).toBeGreaterThanOrEqual(8); expect(s.hi).toBeLessThanOrEqual(20);
      }
    });
    for (const g in GROUPS) if (!warn.includes(GROUPS[g])) expect(volume[G2M[g]], g).toBeGreaterThanOrEqual(TARGETS[f][g][0]);
  });
  it('upper body focus: arms, chest, back and side delts at 14+, legs at 10+', () => {
    const S = fresh(); const { volume, warn } = presetPlan(S, 'sbs', 'upper'); expect(warn).toEqual([]);
    for (const m of ['chest', 'back', 'sideDelts', 'biceps', 'triceps']) expect(volume[m]).toBeGreaterThanOrEqual(14);
    for (const m of ['quads', 'hams', 'glutes', 'calves']) expect(volume[m]).toBeGreaterThanOrEqual(10);
  });
  it('home days get cable versions', () => {
    const S = fresh(); const { plan } = presetPlan(S, 'sbs', 'balanced');
    expect(plan[1].concat(plan[3]).filter(s => EX[s.ex].cable).length).toBeGreaterThanOrEqual(3);
  });
  it('counts what the lifts already provide', () => {
    const S = fresh(); const v = liftVolume(S, 'sbs'); expect(v.chest).toBe(12); expect(v.quads).toBe(14); expect(v.biceps).toBe(0);
  });
  it('Suggest: three ranked alternatives for the same muscle, fitting the location', () => {
    const home = suggestAlts('curlInc', 'home', ['curlInc']); expect(home).toHaveLength(3);
    for (const a of home) { expect(EX[a.id].g).toBe('biceps'); expect(EX[a.id].home).toBe(true); expect(a.why.length).toBeGreaterThan(5); }
    expect(home[0].id).toBe('cCurl');
    const gym = suggestAlts('legExt', 'gym'); for (const a of gym) expect(EX[a.id].gym).toBe(true);
    expect(suggestAlts('curlInc', 'gym', ['curlPre']).map(a => a.id)).not.toContain('curlPre');
  });
});

import { fullWords } from '../src/ui/words';
describe('full words mode', () => {
  it('spells out the abbreviations', () => {
    expect(fullWords('TM 72 kg · 70%')).toBe('Training max 72 kg · 70%');
    expect(fullWords('+2 vs target → TM +1% (72 → 72.7)')).toBe('+2 versus target → training max +1% (72 → 72.7)');
    expect(fullWords('e1RM ≈ 80 kg · TM = 0.9 × e1RM')).toBe('Estimated one-rep max ≈ 80 kg · training max = 0.9 × estimated one-rep max');
    expect(fullWords('3 sets × 8–15 reps · 0–2 RIR')).toBe('3 sets × 8–15 reps · 0–2 reps in reserve');
    expect(fullWords('about 2 in reserve (RPE 8)')).toBe('about 2 in reserve (effort 8 out of 10)');
    expect(fullWords('DB bench press')).toBe('Dumbbell bench press'); expect(fullWords('12.5 kg / DB')).toBe('12.5 kg / dumbbell');
    expect(fullWords('Cable RDL + vest')).toBe('Cable Romanian deadlift + vest'); expect(fullWords('SBS Hypertrophy · 21 wk')).toBe('SBS Hypertrophy · 21 weeks');
    expect(fullWords('Squat')).toBe('Squat');
  });
});

import { restTrack } from '../src/timer';
describe('rest timer track', () => {
  it('is a WAV of the rest length with beeps only at the end', () => {
    const t = restTrack(90), v = new DataView(t.buffer), at = (sec: number) => Math.abs(v.getInt16(44 + Math.round(sec * 8000) * 2, true));
    expect(String.fromCharCode(...t.slice(0, 4))).toBe('RIFF'); expect(t.length).toBe(44 + Math.round(93.4 * 8000) * 2);
    let quiet = 0; for (let x = 0; x < 90 * 8000; x++) quiet = Math.max(quiet, Math.abs(v.getInt16(44 + x * 2, true)));
    expect(quiet).toBeLessThanOrEqual(2);                                            // inaudible during the rest
    let loud = 0; for (let x = 90 * 8000; x < 93 * 8000; x++) loud = Math.max(loud, Math.abs(v.getInt16(44 + x * 2, true)));
    expect(loud).toBeGreaterThan(20000); expect(at(10)).toBeLessThanOrEqual(2);      // alarm after it
  });
});

import { logSet, setsOf } from '../src/core/logic';
describe('per-set reps', () => {
  const run = () => ({ week: 1, reps: {}, fail: {}, skip: {}, wt: {}, acc: {}, loc: {}, swap: {}, calib: {}, startOv: {}, dates: {} }) as any;
  it('the last set done is the one scored against the target', () => {
    const C = run(); logSet(C, '1|squat', 0, 8); logSet(C, '1|squat', 1, 8); logSet(C, '1|squat', 2, 7);
    expect(C.reps['1|squat']).toBe(7); expect(C.sets['1|squat']).toEqual([8, 8, 7, null]);      // stopped after 3: set 3 counts
    logSet(C, '1|squat', 3, 11); expect(C.reps['1|squat']).toBe(11);                             // did the 4th after all
    logSet(C, '1|squat', 3, null); expect(C.reps['1|squat']).toBe(7);
  });
  it('clearing every set removes the log, and old logs show as the last set', () => {
    const C = run(); logSet(C, '1|squat', 0, 8); logSet(C, '1|squat', 0, null); expect(C.reps['1|squat']).toBeUndefined(); expect(C.sets['1|squat']).toBeUndefined();
    C.reps['2|squat'] = 12; expect(setsOf(C, '2|squat')).toEqual([null, null, null, 12]);
    logSet(C, '2|squat', 0, 8); expect(C.reps['2|squat']).toBe(12);
  });
});

describe('short earlier set', () => {
  const run = () => ({ week: 1, reps: {}, fail: {}, skip: {}, wt: {}, acc: {}, loc: {}, swap: {}, calib: {}, startOv: {}, dates: {} }) as any;
  it('counts as a failed set, and clears when corrected', () => {
    const C = run(), k = '1|squat';
    logSet(C, k, 0, 7, 8); expect(C.fail[k]).toBeUndefined();          // only set so far: it is the last set, scored by the table
    logSet(C, k, 1, 8, 8); expect(C.fail[k]).toBe(true);
    logSet(C, k, 0, 8, 8); expect(C.fail[k]).toBeUndefined();
    logSet(C, k, 2, 6, 8); expect(C.fail[k]).toBeUndefined(); expect(C.reps[k]).toBe(6);   // stopped at 3: set 3 is the last set
    logSet(C, k, 3, 10, 8); expect(C.fail[k]).toBe(true);
  });
});
