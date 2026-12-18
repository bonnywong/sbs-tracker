/* Loads the logic of the original single-file app (reference/index.html) into a sandbox,
   so tests can compare the port against the real thing instead of against copied numbers. */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../reference/index.html', import.meta.url), 'utf8');
const start = html.indexOf('"use strict";'), end = html.indexOf('/* ===================== EVENTS');
if (start < 0 || end < 0) throw new Error('reference/index.html has an unexpected layout');
const code = html.slice(start, end) + `
;globalThis.__ref = {
  set(s){ S = migrate(s); memo = new Map(); return S; }, state(){ return S; }, touch(){ memo = new Map(); },
  tmChain, sbsLoad, novChain, dayIds, weekVolume, accSuggest, nextSession, trainingCsv, bwCsv, platesFor, warmups,
  autoPlan, slotView, baseVolume, e1rmOf, migrate, defaults, adjFor, parseMax, epley, mround, accDone, liftDone, dayItems, bwData,
  SBS_LIFTS, NOV_LIFTS, LIB, EX, MAIN, AUX, ADJ, SBS_DAYS, NOV_DAYS,
};`;
const ctx: any = { window: {}, localStorage: { getItem: () => null, setItem: () => {} }, console, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math, JSON };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
export const ref: any = ctx.__ref;
/** Strip realm/prototype differences before comparing. */
export const J = <T>(x: T): T => x === undefined ? x : JSON.parse(JSON.stringify(x));
