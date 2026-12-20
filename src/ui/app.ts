/* UI: string-template views and delegated events, ported from the original app and extended
   with locations, variants, calibration, cable handling and focus presets. */
import {
  SBS_W, NOV_W, MAIN, AUX, SETS, ADJ, adjFor, CALIB, SBS_LIFTS, NOV_LIFTS, NOV_DAYS, MAIN_IDS, AUX_IDS, HOME_IDS, ORIG_IDS, VAR_IDS,
  MODE_NAMES, variantsOf, liftsOf, daysOf, type Lift, type Loc, type CableMode,
} from '../data/program';
import { EX, LIB, GROUPS, G2M, MUSCLES, MIN_SETS, FOCUS_NAMES, type Ex, type Focus } from '../data/lib';
import * as L from '../core/logic';
import { f1, f2, pct, num, isDeload, blockOf, epley, mround, today, type State, type Slot, type Item } from '../core/logic';
import { presetPlan, plannedVolume, suggestAlts, targetsOf } from '../core/presets';
import { persist, keepBackup, readBackup } from '../store';
import { startRest, adjustRest, stopRest, fmtSec, enableNotifications, notifyState } from '../timer';
import { drawLine, type ChartCfg, type Series } from './chart';
import { setFullWords } from './words';
import INSTR_JSON from '../data/instr.json';
import DEMOS_JSON from '../data/demos.json';

const INSTR = INSTR_JSON as Record<string, string[]>, DEMOS = new Set(DEMOS_JSON as string[]);
let S: State;
let swapPick: string | null = null;   // exercise currently chosen in an open Swap panel
let openDemo: string | null = null, openPlates: string | null = null, openSwap: string | null = null, openMore: string | null = null;
let todaySel: { w: number; d: number } | null = null, focusIdx = 0, resetArm = false, newRunArm = false, undoAt = 0;
const TABS = [['today', 'Today'], ['week', 'Week'], ['volume', 'Sets / muscle'], ['progress', 'Progress'], ['body', 'Body'], ['setup', 'Setup'], ['how', 'How it works']];
const COLORS = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6'];
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const setStatus = (t: string) => { $('status').textContent = t; };
const PD = () => L.PD(S), PS = () => L.PS(S), cyc = () => L.cyc(S), weeks = () => L.weeksOf(S.prog);
const sel = (v: unknown, cur: unknown) => v === cur ? 'selected' : '';

function save() { S.savedAt = Date.now(); L.invalidate(S); persist(S, ok => setStatus(ok ? 'Saved on this device' : 'Could not save – export a backup')); }

export function start(state: State) {
  S = state; notifyState.enabled = !!S.settings.notify;
  setStatus('Saved on this device'); render();
  readBackup().then(b => { undoAt = b ? b.at : 0; });
}

/* ===================== RENDER ===================== */
function render() {
  const ab = $('abbr'); ab.textContent = S.settings.full ? 'Full words: on' : 'Full words: off'; ab.classList.toggle('on', !!S.settings.full); ab.setAttribute('aria-pressed', String(!!S.settings.full));
  $('progSeg').innerHTML = [['sbs', 'SBS Hypertrophy · 21 wk'], ['nov', 'SBS Novice Hypertrophy']].map(([k, l]) => `<button data-act="prog" data-v="${k}" class="${S.prog === k ? 'on' : ''}">${l}</button>`).join('');
  $('tabs').innerHTML = TABS.map(([k, l]) => `<button data-act="tab" data-v="${k}" class="${S.tab === k ? 'on' : ''}">${l}</button>`).join('');
  const views: Record<string, () => string> = { today: viewToday, week: viewWeek, volume: viewVolume, progress: viewProgress, body: viewBody, setup: viewSetup, how: viewHow };
  const ae = document.activeElement as HTMLElement | null, fk = ae && ae.tagName === 'INPUT' && ae.dataset.f ? `input[data-f="${ae.dataset.f}"][data-k="${ae.dataset.k}"]${ae.dataset.i != null ? `[data-i="${ae.dataset.i}"]` : ''}` : '';
  $('main').innerHTML = (views[S.tab] || viewToday)();
  if (fk) { const n = document.querySelector<HTMLInputElement>(fk); if (n) { n.focus({ preventScroll: true }); n.select(); } }
  const st = document.querySelector<HTMLElement>('.steps'), cu = st && st.querySelector<HTMLElement>('.cur'); if (st && cu) st.scrollLeft = cu.offsetLeft - 40;
  if (S.tab === 'progress') drawProgress(); if (S.tab === 'body') drawBody();
  setFullWords(!!S.settings.full);
}
const hasDemo = (demo?: string | null): demo is string => !!demo && DEMOS.has(demo);
function demoBtn(key: string, demo?: string | null) { return hasDemo(demo) ? `<button class="btn sm ${openDemo === key ? 'on' : ''}" data-act="demo" data-v="${key}">${openDemo === key ? 'Hide demo' : '▶ Demo'}</button>` : ''; }
function demoPanel(key: string, demo?: string | null, cableNote = false) {
  if (openDemo !== key || !hasDemo(demo)) return ''; const ins = INSTR[demo] || [];
  return `<div class="demo">${cableNote ? '<div class="hint" style="margin-bottom:4px">Photos show the free-weight version of this movement; set up the same positions on the cables.</div>' : ''}<div class="frames"><img src="img/${demo}/0.jpg" alt="Start position"><img src="img/${demo}/1.jpg" alt="End position" class="f2"></div>${ins.length ? `<ol>${ins.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}<div class="hint" style="margin-top:4px">Photos & cues: free-exercise-db (public domain)</div></div>`;
}
function plateBtn(key: string) { return `<button class="btn sm ${openPlates === key ? 'on' : ''}" data-act="plates" data-v="${key}">Plates</button>`; }
function restBtn(sec: number, label: string) { return `<button class="btn sm" data-act="rest" data-v="${sec}" data-l="${esc(label)}">⏱ ${fmtSec(sec)}</button>`; }
function swapBtn(key: string) { return `<button class="btn sm ${openSwap === key ? 'on' : ''}" data-act="swapOpen" data-v="${key}">Swap</button>`; }
function platePanel(work: number, reps: string | number | null) {
  const rows: [number, string | number | null, string][] = [...L.warmups(S, work).map(([w, r]): [number, number, string] => [w, r, 'warm-up']), [work, reps, 'work']];
  return `<div class="plates"><table>${rows.map(([w, r, t]) => { const p = L.platesFor(S, w); return `<tr><td>${t === 'work' ? '<b>Work</b>' : 'Warm-up'}</td><td class="num">${f1(w)} × ${r}</td><td>${esc(p.txt)}${p.rest ? ` <span class="hint">(+${f2(p.rest)} missing)</span>` : ''}</td></tr>`; }).join('')}</table>
  <div class="hint" style="margin-top:4px">Per side on a ${f1(+S.settings.bar)} kg bar. Plates: ${esc(S.settings.plates)} (edit in Setup).</div></div>`;
}
function runLabel() { return S.sbs.cycles.length > 1 ? `Run ${S.sbs.ci + 1} · ` : ''; }
function weekBar() {
  const p = PD(), W = weeks(); let opts = '';
  for (let w = 1; w <= W; w++) { const lab = S.prog === 'sbs' ? `${runLabel()}Week ${w} · Block ${blockOf(w)}${isDeload(w) ? ' · deload' : ''}` : `Week ${w}`; opts += `<option value="${w}" ${sel(w, p.week)}>${lab}</option>`; }
  return `<div class="weekbar"><button class="btn" data-act="wk" data-v="-1" aria-label="Previous week">◀</button>
    <select data-f="week" aria-label="Week">${opts}</select><button class="btn" data-act="wk" data-v="1" aria-label="Next week">▶</button></div>`;
}
function needsMax() { return S.prog === 'sbs' && !L.e1rmOf(S, 'squat') ? `<div class="banner">Enter your maxes in Setup to get weights.</div>` : ''; }
function deloadNote(w: number) { return S.prog === 'sbs' && isDeload(w) ? `<div class="banner">Deload week (lighter load, higher reps). Last-set reps here don’t change the TM. Accessories: drop to 2 sets and stop at 2–3 RIR.</div>` : ''; }
function locSeg(w: number, d: number) {
  const loc = L.locOf(S, S.prog, w, d);
  return `<span class="loc" role="group" aria-label="Location">${(['gym', 'home'] as Loc[]).map(l => `<button data-act="loc" data-v="${w}|${d}" data-l="${l}" class="${loc === l ? 'on' : ''}">${l === 'gym' ? 'Gym' : 'Home'}</button>`).join('')}</span>`;
}

/* ---------- cable helpers ---------- */
type Loadable = { cable?: { sides: 1 | 2; modes: CableMode[] }; vest?: boolean | 1; db?: 1 };
function unit(x: Loadable, kg?: number | null) {
  if (x.cable) return x.cable.sides === 2 ? `kg total${kg != null ? ` · ${f1(kg / 2)}/side` : ''}` : 'kg · one cable';
  return 'kg' + (x.db ? ' / DB' : '');
}
function cableMode(id: string, x: Loadable, hasLogs: boolean) {
  if (!x.cable) return ''; const mode = L.modeOf(S, id);
  return `<div class="inrow">Cable mode <select data-f="mode" data-k="${id}" data-logs="${hasLogs ? 1 : ''}" aria-label="Cable mode">${x.cable.modes.map(m => `<option value="${m}" ${sel(m, mode)}>${MODE_NAMES[m]}</option>`).join('')}</select>${x.vest ? `<span class="hint">wear the ${f1(+S.settings.vest)} kg vest (not counted in the kg)</span>` : ''}</div>`;
}
function cableWarn(x: Loadable, kg: number | null | undefined) {
  const info = x.cable ? L.cableInfo(S, x, kg ?? null) : null; if (!info || !info.over) return '';
  return `<div class="note">Needs ${f1(info.side)} kg per side, above the ${f1(+S.settings.cableMax)} kg limit. Do it at the gym${x.vest ? '' : ', add the vest'}, or slow the tempo at ${f1(+S.settings.cableMax * info.sides)} kg${info.sides === 2 ? ', or train one side at a time' : ''}.</div>`;
}
function cableLine(id: string, x: Loadable, kg: number | null | undefined, hasLogs: boolean) { return cableMode(id, x, hasLogs) + cableWarn(x, kg); }
function moreBtn(key: string) { return `<button class="btn sm ${openMore === key ? 'on' : ''}" data-act="more" data-v="${key}" aria-label="More options">⋯</button>`; }
const setBox = (label: string, cls: string, input: string) => `<label class="set ${cls}"><span>${label}</span>${input}</label>`;
const liftHasLogs = (id: string) => S.prog === 'sbs' ? Object.keys({ ...cyc().reps, ...cyc().wt }).some(k => k.endsWith('|' + id)) : Object.keys(S.nov.log).some(k => k.endsWith('|' + id));
const accHasLogs = (id: string) => Object.keys(PD().acc).some(k => k.endsWith('|' + id));
function tags(Lf: Lift) { return `${Lf.t === 'aux' ? '<span class="tag">aux</span>' : ''}${Lf.home ? '<span class="tag">home</span>' : ''}${Lf.cable ? '<span class="tag cable">cable</span>' : ''}${Lf.gymOnly ? '<span class="tag">gym only</span>' : ''}`; }

/* ---------- swap panels ---------- */
function liftSwapPanel(dk: string, slot: string, id: string, w: number, d: number) {
  if (openSwap !== dk) return ''; const lifts = liftsOf(S.prog), loc = L.locOf(S, S.prog, w, d), ses = PD().swap[w + '|' + d + '|' + slot];
  const pick = swapPick && lifts[swapPick]?.slot === slot ? swapPick : id;
  return `<div class="panel"><div class="hint" style="margin-bottom:4px">Variants of ${esc(lifts[slot].n)}. Each one keeps its own ${S.prog === 'sbs' ? 'training max' : 'progression'}.</div>
    <select id="swapSel" aria-label="Variant">${variantsOf(S.prog, slot).map(v => `<option value="${v}" ${sel(v, pick)}>${esc(lifts[v].n)}${lifts[v].cable ? ' · cable' : ''}${lifts[v].gymOnly ? ' · gym only' : lifts[v].home ? ' · home' : ''}</option>`).join('')}</select>
    <div class="inrow" style="margin-top:0"><button class="btn sm primary" data-act="swapLift" data-m="s" data-slot="${slot}" data-w="${w}" data-d="${d}">This session</button>
    <button class="btn sm" data-act="swapLift" data-m="p" data-slot="${slot}" data-w="${w}" data-d="${d}">Always at ${loc === 'gym' ? 'the gym' : 'home'}</button>
    ${ses ? `<button class="btn sm" data-act="swapLift" data-m="x" data-slot="${slot}" data-w="${w}" data-d="${d}">Undo session swap</button>` : ''}${demoBtn('S|' + pick, lifts[pick].demo)}</div>${demoPanel('S|' + pick, lifts[pick].demo, !!lifts[pick].cable)}</div>`;
}
function exOptions(cur: string) {
  let h = ''; for (const g in GROUPS) h += `<optgroup label="${GROUPS[g]}">` + LIB.filter(e => e.g === g).map(e => `<option value="${e.id}" ${sel(e.id, cur)}>${esc(e.n)}${e.cable ? ' · cable' : e.home ? ' · home' : ''}</option>`).join('') + `</optgroup>`; return h;
}
function altList(exId: string, loc: Loc, dayExs: string[], attrs: string, session: boolean) {
  const alts = suggestAlts(exId, loc, dayExs);
  if (!alts.length) return `<div class="hint">No other ${esc(GROUPS[EX[exId].g].toLowerCase())} exercise fits ${loc === 'gym' ? 'the gym' : 'home'}.</div>`;
  return `<div class="hint" style="margin-top:6px">Suggested for ${esc(GROUPS[EX[exId].g].toLowerCase())} ${loc === 'gym' ? 'at the gym' : 'at home'}:</div>` + alts.map((a, n) => `<div class="alt"><div><b>${n + 1}. ${esc(a.n)}</b>${esc(a.why)}</div><div class="btns">${session ? `<button class="btn sm" data-act="accSwap" data-m="s" data-ex="${a.id}" ${attrs}>Session</button>` : ''}<button class="btn sm" data-act="accSwap" data-m="p" data-ex="${a.id}" ${attrs}>${session ? 'Always' : 'Use'}</button>${demoBtn('G|' + a.id, EX[a.id].demo)}</div></div>${demoPanel('G|' + a.id, EX[a.id].demo, !!EX[a.id].cable)}`).join('');
}
function accSwapPanel(dk: string, slot: Slot, view: Slot, w: number, d: number, i: number) {
  if (openSwap !== dk) return ''; const loc = L.locOf(S, S.prog, w, d), attrs = `data-w="${w}" data-d="${d}" data-i="${i}"`;
  const dayExs = PS().plan[d].map((s, j) => L.slotView(S, S.prog, w, d, s, j).ex), pick = swapPick && EX[swapPick] ? swapPick : view.ex;
  return `<div class="panel"><select id="swapSel" aria-label="Exercise">${exOptions(pick)}</select>
    <div class="inrow" style="margin-top:0"><button class="btn sm primary" data-act="accSwap" data-m="s" ${attrs}>This session</button><button class="btn sm" data-act="accSwap" data-m="p" ${attrs}>Always</button>
    ${PD().swap[w + '|' + d + '|A' + i] ? `<button class="btn sm" data-act="accSwap" data-m="x" ${attrs}>Undo session swap</button>` : ''}${demoBtn('S|' + pick, EX[pick].demo)}</div>${demoPanel('S|' + pick, EX[pick].demo, !!EX[pick].cable)}
    ${altList(view.ex, loc, dayExs, attrs, true)}<div class="hint" style="margin-top:6px">In the plan: ${esc(EX[slot.ex].n)}. Each exercise keeps its own load history.</div></div>`;
}

/* ---------- views ---------- */
function viewWeek() {
  const p = PD(), w = p.week; let h = weekBar() + needsMax() + deloadNote(w);
  if (S.prog === 'sbs' && w === SBS_W && S.sbs.ci === S.sbs.cycles.length - 1) h += nextRunCard();
  for (let d = 0; d < 4; d++) {
    const items = L.dayItems(S, S.prog, w, d);
    h += `<div class="card"><div class="dayhead"><h2>Day ${d + 1}</h2>${locSeg(w, d)}</div>
      <div class="sub muted" style="margin-bottom:6px">${items.filter(it => it.k === 'L').map(it => esc(L.liftInfo((it as any).id).n)).join(' · ')}</div>`;
    let acc = false;
    items.forEach(it => { if (it.k === 'A' && !acc) { acc = true; h += `<div class="secthead">Accessories · double progression</div>`; } h += rowItem(it, w, d); });
    h += `</div>`;
  }
  return h;
}
function rowItem(it: Item, w: number, d: number) { return it.k === 'L' ? (S.prog === 'sbs' ? rowSbs(it.id, it.slot, w, d) : rowNov(it.id, it.slot, w, d)) : rowAcc(d, it.i, it.sl, w); }

function viewToday() {
  const ns = L.nextSession(S), cur = todaySel || ns, w = cur.w, d = cur.d, W = weeks();
  const items = L.dayItems(S, S.prog, w, d); if (focusIdx >= items.length) focusIdx = items.length - 1; if (focusIdx < 0) focusIdx = 0;
  let wopts = ''; for (let x = 1; x <= W; x++) wopts += `<option value="${x}" ${sel(x, w)}>${S.prog === 'sbs' ? runLabel() : ''}Week ${x}${S.prog === 'sbs' && isDeload(x) ? ' · deload' : ''}</option>`;
  let h = needsMax();
  if (ns.finished && !todaySel) h += S.prog === 'sbs' ? nextRunCard() : `<div class="banner">All 53 weeks logged. Nice work.</div>`;
  h += `<div class="weekbar"><select data-f="tWeek" aria-label="Week">${wopts}</select><select data-f="tDay" aria-label="Day">${[0, 1, 2, 3].map(x => `<option value="${x}" ${sel(x, d)}>Day ${x + 1}</option>`).join('')}</select>${todaySel ? `<button class="btn sm" data-act="tReset">Next up</button>` : ''}</div>`;
  h += deloadNote(w);
  const doneN = items.filter(it => L.itemDone(S, S.prog, w, d, it)).length;
  h += `<div class="card"><div class="dayhead"><h2>${S.prog === 'sbs' ? runLabel() : ''}Week ${w} · Day ${d + 1}<small style="font-weight:400;color:var(--ink3);font-size:12px;margin-left:6px">${doneN}/${items.length} done</small></h2>${locSeg(w, d)}</div>`;
  h += `<div class="progress"><i style="width:${items.length ? doneN / items.length * 100 : 0}%"></i></div><div class="steps">${items.map((it, i) => {
    const st = L.itemDone(S, S.prog, w, d, it), nm = it.k === 'L' ? L.liftInfo(it.id).n : EX[L.slotView(S, S.prog, w, d, it.sl, it.i).ex].n;
    return `<button data-act="focus" data-v="${i}" class="${i === focusIdx ? 'cur' : ''} ${st === 'ok' ? 'ok' : st === 'skip' ? 'sk' : ''}">${st === 'ok' ? '✓ ' : ''}${esc(nm)}</button>`;
  }).join('')}</div>`;
  if (items.length) h += `<div class="focus">${rowItem(items[focusIdx], w, d)}</div>`;
  h += `<div class="navrow"><button class="btn" data-act="fstep" data-v="-1" ${focusIdx === 0 ? 'disabled' : ''}>◀ Previous</button>${focusIdx < items.length - 1 ? `<button class="btn primary" data-act="fstep" data-v="1">Next ▶</button>` : `<button class="btn primary" data-act="finish">${doneN === items.length ? 'Session done ✓' : 'Finish session'}</button>`}</div></div>`;
  if (doneN === items.length) h += `<div class="card" style="text-align:center"><b>Day ${d + 1} complete.</b><div class="sub">${S.prog === 'sbs' ? 'TMs for next week are already updated.' : 'Next week’s prescriptions are updated.'}</div></div>`;
  return h;
}

function rowSbs(id: string, slot: string, w: number, d: number) {
  const Lf = SBS_LIFTS[id], tm = L.tmChain(S, id), pr = L.P(id), i = w - 1, C = cyc();
  const key = w + '|' + id, r = C.reps[key], failed = !!C.fail[key], skipped = !!C.skip[key], dk = 'L|' + slot + '|' + d, step = Lf.cable ? L.stepOf(S, Lf) : 0.5;
  const sv = L.setsOf(C, key), lastI = sv.reduce((m: number, v, n) => v != null ? n : m, -1), short = lastI >= 0 && lastI < SETS - 1;
  const boxes = (ph: string, ov: number | null | undefined) => `<div class="sets">${setBox('kg', 'wtbox', `<input type="number" inputmode="decimal" step="${step}" data-f="sbsWt" data-k="${key}" data-d="${d}" value="${ov ?? ''}" placeholder="${ph}" aria-label="${esc(Lf.n)} weight used">`)}${Array.from({ length: SETS }, (_, n) => {
    const v = sv[n], top = n === SETS - 1, cls = v == null ? '' : top ? (v >= pr.tgt[i] ? 'hit' : 'low') : v >= pr.reps[i] ? 'hit' : 'miss';
    return setBox(top ? 'Max' : 'Set ' + (n + 1), cls, `<input type="number" inputmode="numeric" min="0" data-f="sbsSet" data-k="${key}" data-d="${d}" data-i="${n}" value="${v ?? ''}" placeholder="${top ? pr.tgt[i] + '+' : pr.reps[i]}" aria-label="${esc(Lf.n)} set ${n + 1} reps">`);
  }).join('')}</div>`;
  let prev = ''; for (let x = w - 1; x >= 1 && !prev; x--) { const pk = x + '|' + id; if (C.reps[pk] == null) continue; const ld = L.sbsLoad(S, id, x), ps = C.sets && C.sets[pk];
    prev = `<div class="prev">Week ${x}: ${ld && ld.used != null ? `<b>${f1(ld.used)} kg</b> × ` : ''}${ps ? ps.filter(v => v != null).join(' · ') : C.reps[pk] + ' on the last set'}</div>`; }
  const name = `<div class="lname">${esc(Lf.n)}${tags(Lf)}</div>`, sets = `<div class="sub">${SETS - 1} × ${pr.reps[i]}, then max reps · aim for <b>${pr.tgt[i]}+</b></div>`;
  const marks = `<div class="inrow"><button class="btn sm ${failed ? 'fail' : ''}" data-act="fail" data-v="${key}" data-d="${d}">${failed ? '✕ Set failed' : 'Mark a set failed'}</button><button class="btn sm ${skipped ? 'skip' : ''}" data-act="skip" data-v="${key}" data-d="${d}">${skipped ? '✓ Didn’t do' : 'Didn’t do'}</button></div>`;
  const tools = `<div class="tools">${restBtn(S.settings.rest[Lf.t!], Lf.n)}${Lf.bb ? plateBtn(dk) : ''}${demoBtn(dk, Lf.demo)}${swapBtn(dk)}${moreBtn(dk)}</div>`;
  const more = (body: string) => openMore === dk ? `<div class="panel">${body}${Lf.note ? `<div class="sub muted">${esc(Lf.note)}</div>` : ''}${cableMode(id, Lf, liftHasLogs(id))}${marks}</div>` : '';
  if (!tm) {   // no training max yet: calibration week
    const ov = C.wt[key], dl = isDeload(w);
    const how = dl ? `Deload week: easy load for ${pr.reps[i]} reps. Calibration starts next week.`
      : `<b>Calibration.</b> Pick a load you could do for about ${pr.reps[i] + 2} reps. Do ${SETS - 1} × ${pr.reps[i]}, then one all-out set.`;
    return `<div class="lift ${skipped ? 'skipped' : ''}"><div class="lrow"><div>${name}${sets}</div><div class="wt">${ov != null ? f1(ov) : '—'} <small>${unit(Lf, ov)}</small></div></div>
      <div class="calib">${how}</div>${boxes('kg', ov)}${cableWarn(Lf, ov)}${skipped ? '<div class="fb"><span class="chip flat">Skipped</span></div>' : ''}${tools}
      ${more(`<div class="sub">TM = ${CALIB} × e1RM of your last set.${Lf.est || MAIN_IDS.includes(id) ? ' Or enter a max in Setup.' : ''}</div>`)}${liftSwapPanel(dk, slot, id, w, d)}${demoPanel(dk, Lf.demo, !!Lf.cable)}</div>`;
  }
  const { planned, used, ov, calib } = L.sbsLoad(S, id, w)!;
  let fb = '', e1 = '';
  const cut = short ? `Set ${lastI + 1} counts as your last set · ` : '';
  if (calib) { if (r != null) { const est = epley(used!, r); fb = `<span class="chip up">Calibrated: e1RM ${f1(est)} → TM ${f1(tm[w])}</span>`; e1 = `<div class="sub muted">e1RM ≈ ${f1(est)} kg (${f1(used)} × (1 + ${r}/30)) · TM = ${CALIB} × e1RM, used from next week</div>`; } }
  else if (skipped) fb = tm[w] < tm[i] ? `<span class="chip down">3rd skip in a row → TM −5% (${f1(tm[i])} → ${f1(tm[w])})</span>` : `<span class="chip flat">Skipped – TM held at ${f1(tm[i])}</span>`;
  else if (failed) fb = `<span class="chip down">${L.shortSet(sv, pr.reps[i]) >= 0 ? `Set ${L.shortSet(sv, pr.reps[i]) + 1} short of ${pr.reps[i]}` : 'Failed set'} → TM −5% (${f1(tm[i])} → ${f1(tm[w])})</span>`;
  else if (r != null) {
    const dd = r - pr.tgt[i];
    if (isDeload(w)) fb = `<span class="chip flat">Deload – TM stays ${f1(tm[i])}</span>`;
    else { const a = adjFor(dd); fb = `<span class="chip ${a > 0 ? 'up' : a < 0 ? 'down' : 'flat'}">${cut}${dd >= 0 ? '+' : ''}${dd} vs target → TM ${pct(a)} (${f1(tm[i])} → ${f1(tm[w])})</span>`;
      const est = epley(used!, r); e1 = `<div class="sub muted">e1RM ≈ ${f1(est)} kg (${f1(used)} × (1 + ${r}/30)) · TM is ${Math.round(tm[w] / est * 100)}% of it</div>`; }
  }
  return `<div class="lift ${skipped ? 'skipped' : ''}"><div class="lrow"><div>${name}${sets}</div>
    <div class="wt">${f1(used)} <small>${unit(Lf, used)}</small></div></div>
    ${boxes(f1(planned), ov)}${prev}${cableWarn(Lf, used)}${fb ? `<div class="fb">${fb}</div>` : ''}${tools}
    ${more(`<div class="sub">${calib ? 'Calibration week' : `TM ${f1(tm[i])} kg · ${Math.round(pr.int[i] * 1000) / 10}%${ov != null && ov !== planned ? ` · planned ${f1(planned)}` : ''}`}</div>${e1}`)}
    ${Lf.bb && openPlates === dk ? platePanel(used!, `${pr.reps[i]} (last ${pr.tgt[i]}+)`) : ''}${liftSwapPanel(dk, slot, id, w, d)}${demoPanel(dk, Lf.demo, !!Lf.cable)}</div>`;
}

function rowNov(id: string, slot: string, w: number, d: number) {
  const Lf = NOV_LIFTS[id], ch = L.novChain(S, id), c = ch[w - 1], key = w + '|' + id, log = S.nov.log[key] || {}, next = ch[w], dk = 'L|' + slot + '|' + d;
  let nextTxt = '';
  if (next && log.done === true) nextTxt = `<span class="chip up">Next: ${next.sets} × ${next.reps}${!Lf.bw && next.wt != null ? ' @ ' + f1(next.wt) + ' kg' : ''}</span>`;
  if (log.done === false) nextTxt = `<span class="chip flat">Repeat next week</span>`;
  if (log.skip) nextTxt = next && c.wtUsed != null && next.wt != null && next.wt < c.wtUsed ? `<span class="chip down">3rd skip in a row → ${f1(next.wt)} kg</span>` : `<span class="chip flat">Skipped – repeat next week</span>`;
  const wtField = Lf.bw ? `<span>Bodyweight</span>` : `Weight <input type="number" inputmode="decimal" step="0.5" data-f="novWt" data-k="${key}" data-d="${d}" value="${log.wt ?? ''}" placeholder="${c.wt != null ? f1(c.wt) : 'kg'}" aria-label="${esc(Lf.n)} weight">`;
  const repsTxt = Lf.bw ? `Reps <input type="number" inputmode="numeric" data-f="novR" data-k="${key}" data-d="${d}" value="${log.r ?? ''}" placeholder="${c.reps ?? '?'}" aria-label="${esc(Lf.n)} reps per set">` : '';
  const shown = Lf.bw ? `${c.sets} × ${c.repsUsed ?? '?'}` : (c.wtUsed != null ? f1(c.wtUsed) : '—');
  return `<div class="lift ${log.skip ? 'skipped' : ''}"><div class="lrow"><div><div class="lname">${esc(Lf.n)}${tags(Lf)}</div>
    <div class="sub">${c.sets} sets × ${Lf.bw ? (c.repsUsed ?? '(enter reps)') : c.reps} reps${!Lf.bw && c.wtUsed == null ? ' · enter a starting weight' : ''}</div></div>
    <div class="wt">${shown} ${Lf.bw ? '' : `<small>${unit(Lf, c.wtUsed)}</small>`}</div></div>
    <div class="inrow">${wtField}${repsTxt}</div>${cableLine(id, Lf, c.wtUsed, liftHasLogs(id))}
    <div class="inrow">All sets done? <span class="toggle"><button data-act="novDone" data-k="${key}" data-d="${d}" data-v="1" class="${log.done === true ? 'yes' : ''}">Yes</button><button data-act="novDone" data-k="${key}" data-d="${d}" data-v="0" class="${log.done === false ? 'no' : ''}">No</button><button data-act="novSkip" data-k="${key}" data-d="${d}" class="${log.skip ? 'sk' : ''}">Didn’t do</button></span> ${nextTxt}</div>
    <div class="inrow">${restBtn(S.settings.rest.nov, Lf.n)}${Lf.bb && c.wtUsed != null ? plateBtn(dk) : ''}${demoBtn(dk, Lf.demo)}${swapBtn(dk)}</div>
    ${Lf.bb && openPlates === dk && c.wtUsed != null ? platePanel(c.wtUsed, c.reps) : ''}${liftSwapPanel(dk, slot, id, w, d)}${demoPanel(dk, Lf.demo, !!Lf.cable)}</div>`;
}

function rowAcc(d: number, i: number, slot: Slot, w: number) {
  const sl = L.slotView(S, S.prog, w, d, slot, i), e = EX[sl.ex], key = w + '|' + d + '|' + sl.ex, Lg = PD().acc[key] || {}, sug = L.accSuggest(S, S.prog, w, d, sl), dk = 'A|' + d + '|' + i;
  let reps = ''; for (let k = 0; k < sl.sets; k++) { const v = Lg.r && Lg.r[k] != null ? Lg.r[k] : null;
    reps += setBox('Set ' + (k + 1), v == null ? '' : v >= sl.hi ? 'hit' : v < sl.lo ? 'miss' : 'in', `<input type="number" inputmode="numeric" data-f="accR" data-k="${key}" data-d="${d}" data-i="${k}" data-slot="${i}" value="${v ?? ''}" placeholder="${sl.lo}–${sl.hi}" aria-label="set ${k + 1} reps">`); }
  const done = (Lg.r || []).slice(0, sl.sets), allTop = done.length === sl.sets && done.every((v: number | null) => v != null && v >= sl.hi), under = done.some((v: number | null) => v != null && v < sl.lo);
  const from = sl.swappedFrom ? `<div class="hint">${sl.session ? 'this session only, instead of' : 'home version of'} ${esc(EX[sl.swappedFrom].n)}</div>` : '';
  const shownWt = Lg.wt != null ? Lg.wt : sug.wt, skipped = !!Lg.skip, away = L.locOf(S, S.prog, w, d) === 'home' && !e.home;
  const fb = (skipped ? '<span class="chip flat">Skipped – continues from your last session</span>' : '') + (allTop ? '<span class="chip up">Top of range → heavier next week</span>' : '') + (under ? '<span class="chip down">Below range → lighter next week</span>' : '');
  return `<div class="lift ${skipped ? 'skipped' : ''}"><div class="lrow"><div style="min-width:0"><div class="lname">${esc(e.n)}${e.cable ? '<span class="tag cable">cable</span>' : ''}</div>
    <div class="sub">${sl.sets} × ${sl.lo}–${sl.hi} · 0–2 RIR</div></div>
    <div class="wt">${shownWt != null ? f1(shownWt) : '—'} <small>${unit(e, shownWt)}</small></div></div>
    ${away ? '<div class="note">Needs gym equipment and today is a Home day. Tap Swap for a home version.</div>' : ''}
    <div class="sets">${setBox('kg', 'wtbox', `<input type="number" inputmode="decimal" step="0.25" data-f="accWt" data-k="${key}" data-d="${d}" value="${Lg.wt ?? ''}" placeholder="${sug.wt != null ? f1(sug.wt) : 'kg'}" aria-label="weight">`)}${reps}</div>
    <div class="prev" style="${sug.up ? 'color:var(--good)' : sug.down ? 'color:var(--bad)' : ''}">${sug.note}</div>
    ${cableWarn(e, shownWt)}${fb ? `<div class="fb">${fb}</div>` : ''}
    <div class="tools">${restBtn(S.settings.rest.acc, e.n)}${demoBtn(dk, e.demo)}${swapBtn(dk)}${moreBtn(dk)}</div>
    ${openMore === dk ? `<div class="panel">${from}${cableMode(e.id, e, accHasLogs(e.id))}<div class="inrow"><button class="btn sm ${skipped ? 'skip' : ''}" data-act="accSkip" data-v="${key}" data-d="${d}">${skipped ? '✓ Didn’t do' : 'Didn’t do'}</button></div></div>` : ''}${accSwapPanel(dk, slot, sl, w, d, i)}${demoPanel(dk, e.demo, !!e.cable)}</div>`;
}

function viewVolume() {
  const p = PD(), w = p.week, { v, src } = L.weekVolume(S, S.prog, w, true), plan = L.weekVolume(S, S.prog, w).v, tg = targetsOf(PS().focus);
  const max = Math.max(20, ...Object.values(plan), ...(tg ? Object.values(tg).map(t => t[1]) : [])); let h = weekBar();
  const low = Object.keys(MUSCLES).filter(k => v[k] < MIN_SETS), under = tg ? Object.keys(tg).filter(g => v[G2M[g]] < tg[g][0] && v[G2M[g]] >= MIN_SETS) : [];
  h += `<div class="card"><h2>Weekly sets per muscle<small>direct = 1 · indirect = 0.5</small></h2>`;
  h += low.length ? `<div class="banner">Under ${MIN_SETS} sets: <b>${low.map(k => MUSCLES[k]).join(', ')}</b>. Raise frequency or sets in Setup → Accessory focus.</div>` : `<div class="sub" style="margin-bottom:8px;color:var(--good)">Every muscle is at ${MIN_SETS}+ sets.</div>`;
  if (under.length) h += `<div class="banner">Below the ${esc(FOCUS_NAMES[PS().focus])} target: <b>${under.map(g => MUSCLES[G2M[g]]).join(', ')}</b>.</div>`;
  h += `<div class="vol">`;
  for (const k in MUSCLES) {
    const lo = v[k] < MIN_SETS, t = tg && tg[k];
    h += `<div>${MUSCLES[k]}</div><div class="bar" title="${esc(src[k].join(', '))}">${t ? `<em style="left:${t[0] / max * 100}%;width:${(t[1] - t[0]) / max * 100}%"></em>` : ''}<i class="${lo ? 'low' : ''}" style="width:${v[k] / max * 100}%"></i><b style="left:${MIN_SETS / max * 100}%"></b></div><div class="vnum ${lo ? 'low' : ''}">${f1(v[k])}${plan[k] !== v[k] ? `<span class="hint" style="font-weight:400">/${f1(plan[k])}</span>` : ''}</div>`;
  }
  h += `</div><div class="hint" style="margin-top:8px">Dashed line = ${MIN_SETS} sets.${tg ? ' Green band = target range of your accessory focus.' : ''} Main/aux lifts count ${S.prog === 'sbs' ? '4 sets each' : 'this week’s set count'}, plus accessories, following each day’s location and swaps. Exercises marked “Didn’t do” are left out; “/x” is the planned number.</div></div>`;
  h += `<div class="card"><h2>Where the sets come from</h2><table><tr><th>Muscle</th><th>Contributions (sets × factor)</th></tr>`;
  for (const k in MUSCLES) h += `<tr><td>${MUSCLES[k]}</td><td class="muted">${src[k].length ? esc(src[k].join(' · ')) : '—'}</td></tr>`;
  return h + `</table></div>`;
}

/* ---------- charts ---------- */
const ALL_SBS = Object.keys(SBS_LIFTS);
const variantIds = () => [...HOME_IDS, ...VAR_IDS].filter(id => S.sbs.cycles.some((_, ci) => L.tmChain(S, id, ci)));
function progressCfg(): ChartCfg & { ids: string[] } {
  if (S.prog === 'sbs') {
    const ids = S.chart.sbs === 'main' ? MAIN_IDS : S.chart.sbs === 'aux' ? AUX_IDS : variantIds(), R = S.sbs.cycles.length;
    let last = -1; S.sbs.cycles.forEach((C, ci) => { for (let w = 1; w <= SBS_W; w++) if (ALL_SBS.some(id => { const k = w + '|' + id; return C.reps[k] != null || C.fail[k] || C.skip[k]; })) last = ci * SBS_W + w - 1; });
    const n = Math.min(R * SBS_W + 1, last + 2), xl = (i: number) => { if (i === R * SBS_W) return 'End'; const ci = Math.floor(i / SBS_W), w = i % SBS_W + 1; return R > 1 ? `R${ci + 1}·W${w}` : 'W' + w; };
    const series: Series[] = [];
    ids.forEach((id, j) => {
      if (S.chart.hidden[id]) return; const pts: Series['pts'] = [], e1: Series['pts'] = [], color = COLORS[j % COLORS.length];
      S.sbs.cycles.forEach((C, ci) => {
        const tm = L.tmChain(S, id, ci); if (!tm) return;
        for (let w = 1; w <= SBS_W; w++) {
          const x = ci * SBS_W + w - 1; if (x < n) pts.push({ x, y: tm[w - 1] }); const r = C.reps[w + '|' + id];
          if (r != null && !isDeload(w) && !C.skip[w + '|' + id]) { const ld = L.sbsLoad(S, id, w, ci); if (ld && ld.used != null) e1.push({ x, y: epley(ld.used, r) }); }
        }
        if (ci === R - 1 && R * SBS_W < n) pts.push({ x: R * SBS_W, y: tm[SBS_W] });
      });
      series.push({ id, name: SBS_LIFTS[id].n, color, pts });
      if (S.chart.e1) series.push({ id: id + 'e1', name: SBS_LIFTS[id].n + ' e1RM', color, pts: e1, dash: true, dots: 3, label: false });
    });
    return { n: Math.max(1, n), xl, tip: i => xl(i) === 'End' ? 'After the last week' : xl(i).replace('W', 'Week ').replace('R', 'Run '), unit: 'Training max (kg)', series, ids, empty: 'Log a week to start the line.' };
  }
  const ids = L.dayIds(S, 'nov', S.nov.week, S.chart.nov).concat(NOV_DAYS[S.chart.nov]).filter((id, i, a) => a.indexOf(id) === i && !NOV_LIFTS[id].bw);
  let last = 0; for (let w = 1; w <= NOV_W; w++) if (Object.keys(S.nov.log).some(k => k.startsWith(w + '|') && S.nov.log[k].done != null)) last = w;
  const n = Math.max(1, Math.min(NOV_W, last + 1));
  return { n, xl: i => 'W' + (i + 1), tip: i => 'Week ' + (i + 1), unit: 'Working weight (kg)', ids,
    series: ids.filter(id => !S.chart.hidden[id]).map(id => { const c = L.novChain(S, id); return { id, name: NOV_LIFTS[id].n, color: COLORS[ids.indexOf(id) % COLORS.length], pts: c.slice(0, n).map((r, x) => ({ x, y: r.wtUsed! })).filter(p => p.y != null) }; }) };
}
function viewProgress() {
  const cfg = progressCfg();
  let h = `<div class="card"><h2>${S.prog === 'sbs' ? 'Training max per lift' : 'Working weight per lift'}<small>hover / tap for values</small></h2>`;
  h += `<div class="seg" style="margin:0 0 6px">` + (S.prog === 'sbs' ? [['main', 'Main'], ['aux', 'Auxiliary'], ['home', 'Variants']].map(([k, l]) => `<button data-act="chartSet" data-v="${k}" class="${S.chart.sbs === k ? 'on' : ''}">${l}</button>`).join('')
    : [0, 1, 2, 3].map(d => `<button data-act="chartSet" data-v="${d}" class="${S.chart.nov === d ? 'on' : ''}">Day ${d + 1}</button>`).join('')) + `</div>`;
  h += `<div class="legend">` + cfg.ids.map((id, j) => `<button data-act="hide" data-v="${id}" class="${S.chart.hidden[id] ? 'off' : ''}"><span class="sw" style="background:var(${COLORS[j % COLORS.length]})"></span>${esc(L.liftInfo(id).n)}</button>`).join('');
  if (S.prog === 'sbs') h += `<button data-act="e1" class="${S.chart.e1 ? '' : 'off'}"><span class="sw" style="background:transparent;border:2px dashed var(--ink3)"></span>e1RM from last set</button>`;
  h += `</div><div class="chart" id="chart"><div class="tip" id="tip"></div></div>`;
  h += `<div class="hint" style="margin-top:6px">${S.prog === 'sbs' ? 'Solid line = TM going into each week. Dashed = estimated 1RM from that week’s last set (Epley, w·(1+r/30)); deload weeks are left out because 14–21-rep sets overestimate it. If the dashed line pulls away above the TM, your TM is conservative. Variants appear once they have a TM; cable kg and barbell kg are not comparable.' : 'Each point is the weight used that week.'}</div></div>`;
  h += `<div class="card"><h2>Table</h2><div style="overflow-x:auto"><table><tr><th>Lift</th>` + Array.from({ length: cfg.n }, (_, i) => `<th class="num">${cfg.xl(i)}</th>`).join('') + `</tr>`;
  cfg.series.filter(s => s.pts.length || s.label !== false).forEach(s => { h += `<tr><td>${esc(s.name)}</td>` + Array.from({ length: cfg.n }, (_, i) => { const p = s.pts.find(p => p.x === i); return `<td class="num">${p ? f1(p.y) : '–'}</td>`; }).join('') + `</tr>`; });
  return h + `</table></div></div>`;
}
function drawProgress() { const el = $('chart'); if (el) drawLine(el, $('tip'), progressCfg()); }

/* ---------- body weight ---------- */
function viewBody() {
  const { ents, avgAt } = L.bwData(S); const t0 = L.dayNum(today());
  const last = ents.length ? ents[ents.length - 1] : null, a = avgAt(t0), aPrev = avgAt(t0 - 7);
  const rate = a != null && aPrev != null ? a - aPrev : null;
  let h = `<div class="card"><h2>Body weight<small>7-day average</small></h2>
    <div class="stat"><div><span>Latest</span><b>${last ? f1(last[1]) : '–'}</b><span>${last ? L.fromDay(last[0]).slice(5) : ''}</span></div>
      <div><span>7-day avg</span><b>${a != null ? f2(a) : '–'}</b><span>kg</span></div>
      <div><span>Per week</span><b style="color:${rate == null ? 'inherit' : rate > 0 ? 'var(--good)' : rate < 0 ? 'var(--bad)' : 'inherit'}">${rate != null ? (rate > 0 ? '+' : '') + f2(rate) : '–'}</b><span>${rate != null && a ? (rate > 0 ? '+' : '') + f2(rate / a * 100) + '% / wk' : 'needs 8+ days'}</span></div></div>
    <div class="inrow"><input type="date" id="bwD" value="${today()}" aria-label="Date"><input type="number" inputmode="decimal" step="0.1" id="bwV" placeholder="kg" style="width:86px" aria-label="Weight kg"><button class="btn primary" data-act="bwAdd">Add</button></div>
    <div class="hint" style="margin-top:6px">Weigh in the morning after the bathroom. Avg(t) = mean of entries in the 7 days up to t; weekly change = Avg(today) − Avg(7 days ago). Single weigh-ins swing ±1 kg from water and food, the average doesn’t.</div></div>`;
  h += `<div class="card"><h2>Trend</h2><div class="chart" id="bwChart"><div class="tip" id="bwTip"></div></div></div>`;
  if (ents.length) {
    h += `<div class="card"><h2>Entries<small>latest 21</small></h2><table><tr><th>Date</th><th class="num">kg</th><th class="num">7-day avg</th><th></th></tr>`;
    ents.slice(-21).reverse().forEach(([d, v]) => { h += `<tr><td>${L.fromDay(d)}</td><td class="num">${f1(v)}</td><td class="num">${f2(avgAt(d)!)}</td><td class="num"><button class="btn sm danger" data-act="bwDel" data-v="${L.fromDay(d)}" aria-label="Delete">✕</button></td></tr>`; });
    h += `</table></div>`;
  }
  return h;
}
function drawBody() {
  const el = $('bwChart'); if (!el) return; const { ents, avgAt } = L.bwData(S);
  if (!ents.length) { el.innerHTML = `<div class="hint" style="padding:30px 0;text-align:center">Add your first weigh-in above.</div>`; return; }
  const d0 = ents[0][0], n = ents[ents.length - 1][0] - d0 + 1, avg: Series['pts'] = [];
  for (let i = 0; i < n; i++) { if (ents.some(([d]) => d === d0 + i)) avg.push({ x: i, y: avgAt(d0 + i)! }); }
  drawLine(el, $('bwTip'), { n, xl: i => L.fromDay(d0 + i).slice(5), tip: i => L.fromDay(d0 + i), unit: 'Body weight (kg)', minSpan: 2,
    series: [{ name: '7-day avg', color: '--s1', pts: avg }, { name: 'Weigh-in', color: '--s2', pts: ents.map(([d, v]) => ({ x: d - d0, y: v })), line: false, dots: 3, label: false }] });
}

/* ---------- setup ---------- */
const tmIds = (ci: number) => ALL_SBS.filter(id => ORIG_IDS.includes(id) || L.tmChain(S, id, ci));
function nextRunCard() {
  const R = S.sbs.cycles.length;
  const rows = tmIds(R - 1).map(id => { const tm = L.tmChain(S, id, R - 1); return tm ? `${esc(SBS_LIFTS[id].n)} ${f1(tm[0])} → <b>${f1(tm[SBS_W])}</b>` : ''; }).filter(Boolean);
  return `<div class="card"><h2>Run ${R} → Run ${R + 1}<small>start the next 21 weeks</small></h2><div class="sub">The new run starts from your final TMs (you can adjust them in Setup afterwards):</div>
    <div class="sub muted" style="margin:6px 0">${rows.join(' · ')}</div>
    <button class="btn ${newRunArm ? 'primary' : ''}" data-act="newRun">${newRunArm ? `Tap again to start run ${R + 1}` : `Start run ${R + 1}`}</button></div>`;
}
function viewSetup() {
  const ps = PS(); let h = '';
  if (S.prog === 'sbs') {
    const R = S.sbs.cycles.length, ci = S.sbs.ci, maxIds = ALL_SBS.filter(id => !SBS_LIFTS[id].cable);
    h += `<div class="card"><h2>Runs<small>${R} × 21 weeks</small></h2><div class="inrow">Viewing <select data-f="run">${S.sbs.cycles.map((_, i) => `<option value="${i}" ${sel(i, ci)}>Run ${i + 1}</option>`).join('')}</select></div>`;
    if (ci > 0) {
      h += `<h3>Run ${ci + 1} starting TMs</h3><div class="grid2">` + tmIds(ci - 1).map(id => { const prev = L.tmChain(S, id, ci - 1);
        return `<label class="field">${esc(SBS_LIFTS[id].n)}<input type="text" inputmode="decimal" data-f="startOv" data-k="${id}" value="${esc(cyc().startOv[id] ?? '')}" placeholder="${prev ? f1(prev[SBS_W]) : ''}"></label>`; }).join('') + `</div><div class="hint" style="margin-top:6px">Blank = carry over the final TM from run ${ci}.</div>`;
    }
    h += `</div>` + (ci === R - 1 ? nextRunCard() : '');
    h += `<div class="card"><h2>Maxes (run 1)<small>kg · “80” or a rep max like “80x8”</small></h2><div class="grid2">`;
    maxIds.forEach(id => {
      const Lf = SBS_LIFTS[id], e = L.e1rmOf(S, id), own = S.sbs.e1rm[id] || '';
      const ph = Lf.est && !L.parseMax(own) && e ? `est. ${f1(e)}` : '';
      h += `<label class="field">${esc(Lf.n)}${Lf.db ? ' (per DB)' : ''}${Lf.t === 'aux' ? ' <span class="hint">optional</span>' : ''}<input type="text" inputmode="decimal" data-f="e1rm" data-k="${id}" value="${esc(own)}" placeholder="${ph}"><span class="hint">e1RM ${f1(e)} → TM ${e ? f1(e * S.sbs.tmPct / 100) : '–'}</span></label>`;
    });
    h += `</div><div class="inrow">Starting TM = <input type="number" data-f="tmPct" value="${S.sbs.tmPct}" style="width:60px"> % of e1RM</div>
      <div class="hint" style="margin-top:6px">Rep maxes use Epley: e1RM = w × (1 + reps/30). Blank aux lifts are estimated from the main lift (DB bench 40% of bench per DB, close-grip bench 90%, incline 85% of bench, RDL 75% of deadlift, leg press 160% / hack squat 90% / paused squat 85% / front squat 80% / goblet squat 45% / Bulgarian split squat 30% per DB of squat, seated DB press 40% of OHP per DB). Cable variants have no estimate: they are calibrated the first week you use them.</div></div>`;
  } else {
    h += `<div class="card"><h2>Novice program</h2><div class="sub">No maxes needed. In week 1, type a starting weight for each lift that you could do for ~10–12 reps (enter reps per set for pull-ups). Each week tick “All sets done?”: Yes advances the progression, No repeats it. On a Home day, machine lifts swap to home versions, each with its own progression. Cable versions are available under Swap.</div></div>`;
  }
  // locations
  const lifts = liftsOf(S.prog), swaps = Object.entries(ps.swaps);
  h += `<div class="card"><h2>Where you train<small>default per day</small></h2>`;
  for (let d = 0; d < 4; d++) h += `<div class="weak"><span>Day ${d + 1} <span class="hint">${daysOf(S.prog)[d].slice(0, 2).map(s => esc(lifts[s].n)).join(', ')}…</span></span><select data-f="dayLoc" data-k="${d}"><option value="gym" ${sel('gym', ps.dayLoc[d])}>Gym</option><option value="home" ${sel('home', ps.dayLoc[d])}>Home</option></select></div>`;
  h += `<div class="hint" style="margin-top:6px">A Home day uses the home variant of each exercise. You can still switch a single session with the Gym / Home toggle on the day, and swap any exercise with “Swap”.</div>`;
  if (swaps.length) h += `<h3>Permanent swaps</h3>` + swaps.map(([k, id]) => { const [loc, slot] = k.split('|'); return `<div class="weak"><span>${esc(lifts[slot]?.n ?? slot)} at ${loc === 'gym' ? 'the gym' : 'home'} → <b>${esc(lifts[id]?.n ?? id)}</b></span><button class="btn sm danger" data-act="swapDel" data-v="${k}" aria-label="Remove swap">✕</button></div>`; }).join('');
  h += `</div>`;
  // cables
  const st = S.settings, cab = Object.keys(lifts).filter(id => lifts[id].cable && (S.prog === 'sbs' ? true : liftHasLogs(id)));
  h += `<div class="card"><h2>Cables (Innodigym P1 Plus)<small>kg shown = total of both cables</small></h2><div class="grid2">
    <label class="field">Max per side (kg)<input type="text" inputmode="decimal" data-f="cableMax" value="${esc(st.cableMax)}"></label>
    <label class="field">Load step per side (kg)<input type="text" inputmode="decimal" data-f="cableStep" value="${esc(st.cableStep)}"></label>
    <label class="field">Weight vest (kg)<input type="text" inputmode="decimal" data-f="vest" value="${esc(st.vest)}"></label></div>
    <div class="hint" style="margin-top:6px">Two-cable exercises are logged as the total (e.g. 60 kg total · 30/side); one-arm exercises as that one cable. The vest is part of the exercise, not added to the number. Each cable exercise has one fixed resistance mode; different modes are not comparable.</div>`;
  if (S.prog === 'sbs' && cab.length) {
    h += `<table style="margin-top:8px"><tr><th>Cable lift</th><th>TM</th><th>Mode</th><th></th></tr>` + cab.map(id => {
      const tm = L.tmChain(S, id), C = cyc(), cw = C.calib[id], w = PD().week;
      return `<tr><td>${esc(lifts[id].n)}</td><td>${tm ? `${f1(tm[Math.min(w, SBS_W) - 1])}${cw ? ` <span class="hint">wk ${cw}</span>` : ''}` : '<span class="hint">not calibrated</span>'}</td>
        <td><select data-f="mode" data-k="${id}" data-logs="${liftHasLogs(id) ? 1 : ''}" style="font-size:13px;padding:4px">${lifts[id].cable!.modes.map(m => `<option value="${m}" ${sel(m, L.modeOf(S, id))}>${MODE_NAMES[m]}</option>`).join('')}</select></td>
        <td class="num">${tm ? `<button class="btn sm" data-act="recal" data-v="${id}">Recalibrate</button>` : ''}</td></tr>`;
    }).join('') + `</table><div class="hint" style="margin-top:6px">Recalibrate: the next session with that lift becomes a calibration week again (TM = ${CALIB} × e1RM of the last set).</div>`;
  }
  h += `</div>`;
  // accessory focus
  const tg = targetsOf(ps.focus), vol = plannedVolume(S, S.prog);
  h += `<div class="card"><h2>Accessory focus<small>weekly sets per muscle</small></h2>
    <select data-f="focus" style="width:100%" aria-label="Focus preset">${(Object.keys(FOCUS_NAMES) as Focus[]).map(f => `<option value="${f}" ${sel(f, ps.focus)}>${FOCUS_NAMES[f]}</option>`).join('')}</select>`;
  if (!tg) {
    h += `<div class="hint" style="margin:6px 0 4px">Choose what to bring up, then auto-fill. Sets per slot push that muscle toward ${MIN_SETS}+ weekly sets (2–5 sets, max 4 accessories per day).</div>`;
    for (const g in GROUPS) { const v = ps.weak[g] || 0; h += `<div class="weak"><span>${GROUPS[g]}</span><select data-f="weak" data-k="${g}">${[0, 1, 2, 3].map(n => `<option value="${n}" ${sel(n, v)}>${n ? n + '× / week' : 'Off'}</option>`).join('')}</select></div>`; }
  } else h += `<div class="hint" style="margin:6px 0 4px">Auto-fill picks 2–4 accessories per day that fit each day’s location (Home → cable versions), spreads each muscle over different days and sets the sets so every muscle lands in its range, counting what the main and auxiliary lifts already give.</div>`;
  h += `<div class="inrow"><button class="btn primary" data-act="autofill">Auto-fill accessories</button><span class="hint">Replaces the plan below. Logged history is kept.</span></div>${ps.warn && ps.warn.length ? `<div class="banner" style="margin-top:8px">Didn’t fit (4 per day max): ${ps.warn.map(esc).join(', ')}</div>` : ''}`;
  h += `<table style="margin-top:10px"><tr><th>Muscle</th><th class="num">Lifts</th><th class="num">Planned</th><th class="num">Target</th></tr>`;
  const liftsOnly = plannedVolume(S, S.prog, [[], [], [], []]);
  for (const k in MUSCLES) { const t = tg && tg[k], bad = t ? vol[k] < t[0] : vol[k] < MIN_SETS;
    h += `<tr><td>${MUSCLES[k]}</td><td class="num muted">${f1(liftsOnly[k])}</td><td class="num" style="font-weight:600;color:${bad ? 'var(--bad)' : t && vol[k] > t[1] ? 'var(--warn)' : 'var(--good)'}">${f1(vol[k])}</td><td class="num muted">${t ? `${t[0]}–${t[1]}` : k === 'frontDelts' && tg ? '—' : `${MIN_SETS}+`}</td></tr>`; }
  h += `</table><div class="hint" style="margin-top:6px">Planned = lifts + the accessory plan below at each day’s default location. Direct work counts 1, indirect 0.5.</div></div>`;
  // plan editor
  h += `<div class="card"><h2>Accessory plan<small>swap · rep range · sets · +kg</small></h2>`;
  ps.plan.forEach((day, d) => {
    h += `<h3>Day ${d + 1} <span class="hint">(${day.length}) · ${ps.dayLoc[d] === 'home' ? 'Home' : 'Gym'}</span></h3>`;
    day.forEach((sl, i) => {
      const dk = 'P|' + d + '|' + i;
      h += `<div class="slot"><select data-f="swap" data-d="${d}" data-i="${i}">${exOptions(sl.ex)}</select>
      <input type="number" data-f="slot" data-d="${d}" data-i="${i}" data-k="lo" value="${sl.lo}" aria-label="low reps">–<input type="number" data-f="slot" data-d="${d}" data-i="${i}" data-k="hi" value="${sl.hi}" aria-label="high reps"> reps
      <input type="number" data-f="slot" data-d="${d}" data-i="${i}" data-k="sets" value="${sl.sets}" aria-label="sets"> sets +<input type="number" step="0.25" data-f="slot" data-d="${d}" data-i="${i}" data-k="inc" value="${sl.inc}" aria-label="increment"> kg
      <button class="btn sm ${openSwap === dk ? 'on' : ''}" data-act="swapOpen" data-v="${dk}">Suggest</button><button class="btn sm danger" data-act="slotDel" data-d="${d}" data-i="${i}" aria-label="Remove">✕</button></div>`;
      if (openSwap === dk) h += `<div class="panel" style="margin:0 0 8px">${altList(sl.ex, ps.dayLoc[d], day.map(s => s.ex), `data-d="${d}" data-i="${i}"`, false)}</div>`;
    });
    if (day.length < 4) h += `<button class="btn sm" data-act="slotAdd" data-d="${d}">+ Add accessory</button>`;
  });
  h += `<div class="hint" style="margin-top:8px">Rep range is kept within 8–20. Increment 0 = band/bodyweight (progress with reps, a heavier band or slower tempo). On a Home day a gym exercise is shown as its home version.</div></div>`;
  h += `<div class="card"><h2>Gym & timer</h2><div class="grid2">
    <label class="field">Bar weight (kg)<input type="text" inputmode="decimal" data-f="bar" value="${esc(st.bar)}"></label>
    <label class="field">Plates you have (kg)<input type="text" data-f="plates" value="${esc(st.plates)}"></label>
    <label class="field">Rest: main lifts (s)<input type="text" inputmode="numeric" data-f="rest" data-k="main" value="${st.rest.main}"></label>
    <label class="field">Rest: auxiliary (s)<input type="text" inputmode="numeric" data-f="rest" data-k="aux" value="${st.rest.aux}"></label>
    <label class="field">Rest: accessories (s)<input type="text" inputmode="numeric" data-f="rest" data-k="acc" value="${st.rest.acc}"></label>
    <label class="field">Rest: novice lifts (s)<input type="text" inputmode="numeric" data-f="rest" data-k="nov" value="${st.rest.nov}"></label></div>
    <div class="inrow"><button class="btn sm ${st.notify ? 'on' : ''}" data-act="notify">${st.notify ? '✓ Rest notifications on' : 'Turn on rest notifications'}</button></div>
    <div class="hint" style="margin-top:6px">The timer keeps running when you minimise the app or lock the phone: each rest plays as a silent track with beeps at the end, so it shows in the notification shade like music and beeps on the media volume. Reopen the app and the countdown is right where it should be. Turn notifications on to also get a notification and vibration when rest is over.</div></div>`;
  h += `<div class="card"><h2>Your data</h2><div class="sub">Everything is stored on this device only (IndexedDB) and works offline. Export a backup now and then: clearing the browser’s site data deletes it.</div>
    <div class="inrow"><button class="btn sm primary" data-act="exportJson">Export backup (JSON)</button><button class="btn sm" data-act="csv">Training CSV</button><button class="btn sm" data-act="csvBw">Body-weight CSV</button></div>
    <div class="inrow"><button class="btn sm" data-act="importFile">Import backup file</button><button class="btn sm" data-act="import">Restore from text</button><button class="btn sm" data-act="copy">Copy backup</button></div>
    <div class="inrow">${undoAt ? `<button class="btn sm" data-act="undoImport">Undo last import/reset</button>` : ''}<button class="btn sm danger" data-act="reset">${resetArm ? 'Tap again to erase everything' : 'Reset all data'}</button></div>
    <input type="file" id="file" class="file" accept=".json,application/json,text/plain">
    <div id="msg" class="hint" style="margin-top:6px"></div>
    <textarea id="io" placeholder="Paste a backup here (from this app or the old tracker), then tap Restore from text" style="margin-top:6px"></textarea></div>`;
  return h;
}

const GLOSSARY = `<div class="card"><h2>Words used<small>switch with “Full words” at the top</small></h2><table>${[['TM', 'Training max', 'the number your weights are calculated from; about 90% of what you could lift once'], ['e1RM', 'Estimated one-rep max', 'what you could probably lift once, worked out from a set of several reps'], ['RPE', 'Effort rating, 1–10', '10 = nothing left; 8 = two more reps were possible'], ['RIR', 'Reps in reserve', 'how many more reps you could have done'], ['aux', 'Auxiliary lift', 'the second-tier lifts that support the four main lifts'], ['DB', 'Dumbbell', ''], ['Deload', 'Easy week', 'lighter weights so you recover; weeks 7, 14 and 21']].map(([a, b, c]) => `<tr><td><span data-raw>${a}</span></td><td><b>${b}</b>${c ? `<div class="hint">${c}</div>` : ''}</td></tr>`).join('')}</table></div>`;
function viewHow() {
  if (S.prog === 'nov') return GLOSSARY + viewHowNov();
  const id = 'squat', tm = L.tmChain(S, id, 0); let ex = '';
  if (tm) {
    const t0 = tm[0], tg = MAIN.tgt[0], got = tg + 2, nt = t0 * (1 + adjFor(2)), w1 = mround(t0 * .7);
    ex = `<div class="formula">Week 1 squat: TM = ${f1(L.e1rmOf(S, id))} × ${S.sbs.tmPct / 100} = ${f2(t0)} kg
Load = mround(${f2(t0)} × 0.70, 2.5) = ${f1(w1)} kg, target ${tg}+
Get ${got} reps → d = +2 → adj = +1.0%
TM₂ = ${f2(t0)} × 1.010 = ${f2(nt)} kg
Week 2 = mround(${f2(nt)} × 0.725, 2.5) = ${f1(mround(nt * .725))} kg
e1RM from that set = ${f1(w1)} × (1 + ${got}/30) = ${f1(epley(w1, got))} kg</div>`;
  }
  let h = GLOSSARY + `<div class="card"><h2>Rep target → TM adjustment</h2>
  <div class="formula">d = reps(last set) − target

TM(w+1) = TM(w) · (1 + adj(d))
  deload week or not logged: TM(w+1) = TM(w)
  a set before the last short of its reps,
  or marked failed (any week): · 0.95
  didn’t do: TM(w+1) = TM(w); 3rd skip in a row: · 0.95

load(w) = mround(TM(w) · int(w), 2.5)</div>
  <table style="margin-top:10px"><tr><th>d</th><th>Result</th><th class="num">adj(d)</th><th class="num">e.g. TM 100 →</th></tr>
  ${ADJ.map(([d, a, l]) => `<tr><td>${d === -2 ? '≤ −2' : d === 5 ? '≥ +5' : (d > 0 ? '+' : '') + d}</td><td>${l}</td><td class="num">${pct(a)}</td><td class="num">${f1(100 * (1 + a))}</td></tr>`).join('')}</table>
  <div class="hint" style="margin-top:8px">Same table for main, auxiliary and variant lifts. Missing cuts fast (−2/−5%), beating raises slowly (+0.5% per rep, +3% cap) – exactly the nested IF in the spreadsheet. Editing the weight in the week view affects that session only.</div></div>`;
  h += `<div class="card"><h2>Worked example (your numbers)</h2>${ex || '<div class="sub">Set your squat max in Setup.</div>'}</div>`;
  h += `<div class="card"><h2>Estimated 1RM & runs</h2><div class="formula">e1RM = w · (1 + r/30)          (Epley)
TM ratio = TM / e1RM            (aim ≈ 85–95%)
Run n+1 starts at TM_n(after week 21)</div><div class="hint" style="margin-top:6px">Epley gets less accurate above ~10–12 reps, so deload sets are left out of the e1RM chart.</div></div>`;
  h += `<div class="card"><h2>Gym, home and variants</h2><div class="formula">exercise shown = swap for this session
              else permanent swap for this location
              else home variant (on a Home day)
              else the program's lift

each variant has its own TM (cable kg ≠ barbell kg)
a week on another variant: this TM is held, not a skip

first use, no TM: calibration week
  ${SETS - 1} sets at ~2 reps in reserve, last set to failure
  TM = ${CALIB} · e1RM(last set), used from the next week
  (not on a deload week: calibration waits a week)

cable load = mround(TM · int, 2 · step per side)
warning when load / cables > ${f1(+S.settings.cableMax)} kg per side</div></div>`;
  h += `<div class="card"><h2>21-week scheme</h2><div style="overflow-x:auto"><table><tr><th>Wk</th><th class="num">Main %TM</th><th class="num">Reps</th><th class="num">Target</th><th class="num">Aux %TM</th><th class="num">Reps</th><th class="num">Target</th></tr>`;
  for (let w = 1; w <= SBS_W; w++) { const i = w - 1; h += `<tr style="${isDeload(w) ? 'color:var(--ink3)' : ''}"><td>${w}${isDeload(w) ? ' DL' : ''}</td><td class="num">${f1(MAIN.int[i] * 100)}</td><td class="num">${MAIN.reps[i]}</td><td class="num">${MAIN.tgt[i]}</td><td class="num">${f1(AUX.int[i] * 100)}</td><td class="num">${AUX.reps[i]}</td><td class="num">${AUX.tgt[i]}</td></tr>`; }
  h += `</table></div><div class="hint" style="margin-top:6px">4 sets each: 3 at the listed reps, the 4th to failure. DL = deload. Peak: 82.5% main, 77.5% aux in week 20.</div></div>`;
  return h + howAcc() + `<div class="card"><h2>Warm-ups</h2><div class="formula">bar × 10, 50% × 5, 70% × 3, 85% × 1, then work sets
plates per side = (load − bar) / 2, filled greedily from your plate list</div></div>`;
}
function howAcc() {
  return `<div class="card"><h2>Accessories (your rule)</h2><div class="formula">8–20 reps, 0–2 RIR
all sets ≥ top of range → load + increment, restart at bottom
any set < bottom of range → load − increment
didn’t do → ignored; continues from the last session done
otherwise → same load, add reps
band / bodyweight → add reps, then a heavier band

focus preset = weekly set range per muscle
auto-fill: lifts counted first, then 2–4 accessories per day,
           one per muscle per day, 2–5 sets each</div></div>`;
}
function viewHowNov() {
  return `<div class="card"><h2>Novice progression (from the spreadsheet)</h2>
  <div class="formula">Weighted lifts, if “all sets done” = Yes:
  sets < 5            → sets + 1
  sets = 5, reps < 12 → sets = 3, reps + 2
  sets = 5, reps = 12 → sets = 3, reps = 8,
                        load = max(mround(load × 1.10, 2.5), load + 2.5)
No → repeat the same prescription next week.
Didn’t do → repeat it; 3rd skip in a row → load × 0.95.

Bodyweight (pull-ups): sets 3 → 5, then 3 sets at reps + 1.</div>
  <div class="hint" style="margin-top:8px">One full cycle: 3×8 → 4×8 → 5×8 → 3×10 → 4×10 → 5×10 → 3×12 → 4×12 → 5×12 → 3×8 at +10%. Cable versions round to the cable step instead of 2.5 kg.</div></div>` + howAcc();
}

/* ---------- files ---------- */
function msg(t: string) { const m = $('msg'); if (m) m.textContent = t; }
function offerFile(name: string, data: string, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); msg('Saved ' + name + ' to your downloads.');
}
async function restore(text: string) {
  try {
    const d = JSON.parse(text); if (!d || typeof d !== 'object' || !d.sbs || !d.nov) throw 0;
    const next = L.migrate(d);                       // throws on a broken file before anything is replaced
    await keepBackup(S); undoAt = Date.now();
    S = next; todaySel = null; focusIdx = 0; save(); render(); msg('Restored. “Undo last import/reset” brings back what was here before.');
  } catch { msg('That isn’t a valid backup.'); }
}

/* ===================== EVENTS ===================== */
function markDate(el: HTMLElement) { const d = el.dataset.d, k = el.dataset.k || el.dataset.v; if (d == null || !k) return; const w = k.split('|')[0]; const dates = PD().dates; if (!dates[w + '|' + d]) dates[w + '|' + d] = today(); }
function setSlot(sl: Slot & { keep?: boolean }, id: string, loc: Loc) { const e = EX[id]; sl.ex = e.id; sl.lo = e.lo; sl.hi = e.hi; sl.inc = e.inc; if (loc === 'home' && e.home) sl.keep = true; else delete sl.keep; }

document.addEventListener('click', ev => {
  const b = (ev.target as HTMLElement).closest('[data-act]') as HTMLButtonElement | null; if (!b || b.disabled || !S) return;
  const a = b.dataset.act!, v = b.dataset.v!, pd = PD(), ps = PS();
  if (a !== 'reset') resetArm = false; if (a !== 'newRun') newRunArm = false;
  if (['fail', 'skip', 'novDone', 'novSkip', 'accSkip'].includes(a)) markDate(b);
  if (a === 'abbr') { S.settings.full = !S.settings.full; save(); render(); }
  else if (a === 'tab') { S.tab = v; openSwap = null; save(); render(); window.scrollTo(0, 0); }
  else if (a === 'prog') { S.prog = v as State['prog']; todaySel = null; focusIdx = 0; openSwap = null; save(); render(); }
  else if (a === 'wk') { pd.week = Math.max(1, Math.min(weeks(), pd.week + (+v))); save(); render(); }
  else if (a === 'novDone') {
    const k = b.dataset.k!, Lg = S.nov.log[k] = S.nov.log[k] || {}; const val = v === '1';
    if (Lg.done === val) delete Lg.done; else { Lg.done = val; delete Lg.skip; const [w, id] = k.split('|'); const c = L.novChain(S, id)[+w - 1];
      if (!NOV_LIFTS[id].bw && Lg.wt == null && c.wtUsed != null) Lg.wt = c.wtUsed; if (NOV_LIFTS[id].bw && Lg.r == null && c.repsUsed != null) Lg.r = c.repsUsed; }
    save(); render();
  }
  else if (a === 'novSkip') { const k = b.dataset.k!, Lg = S.nov.log[k] = S.nov.log[k] || {}; if (Lg.skip) delete Lg.skip; else { Lg.skip = true; delete Lg.done; } save(); render(); }
  else if (a === 'fail') { const C = cyc(); if (C.fail[v]) delete C.fail[v]; else { C.fail[v] = true; delete C.skip[v]; } save(); render(); }
  else if (a === 'skip') {
    const C = cyc(), [w, id] = v.split('|');
    if (C.skip[v]) delete C.skip[v]; else { C.skip[v] = true; delete C.fail[v]; delete C.reps[v]; delete C.wt[v]; if (C.sets) delete C.sets[v]; if (C.calib[id] === +w) delete C.calib[id]; }
    save(); render();
  }
  else if (a === 'accSkip') { const Lg = pd.acc[v] = pd.acc[v] || { r: [] }; if (Lg.skip) delete Lg.skip; else { Lg.skip = true; Lg.r = []; delete Lg.wt; } save(); render(); }
  else if (a === 'loc') { const l = b.dataset.l as Loc; if (l === ps.dayLoc[+v.split('|')[1]]) delete pd.loc[v]; else pd.loc[v] = l; openSwap = null; focusIdx = Math.max(0, focusIdx); save(); render(); }
  else if (a === 'demo') { openDemo = openDemo === v ? null : v; render(); }
  else if (a === 'more') { openMore = openMore === v ? null : v; render(); }
  else if (a === 'plates') { openPlates = openPlates === v ? null : v; render(); }
  else if (a === 'swapOpen') { openSwap = openSwap === v ? null : v; swapPick = null; if (openDemo && /^[SG]|/.test(openDemo)) openDemo = null; render(); }
  else if (a === 'swapLift') {
    const { m, slot, w, d } = b.dataset as Record<string, string>, k = w + '|' + d + '|' + slot, id = ($('swapSel') as HTMLSelectElement).value, loc = L.locOf(S, S.prog, +w, +d);
    if (m === 'x') delete pd.swap[k];
    else if (m === 's') pd.swap[k] = id;
    else { delete pd.swap[k]; const def = L.variantFor({ ...S, [S.prog]: { ...ps, swaps: {} } } as State, S.prog, +w, +d, slot); if (id === def) delete ps.swaps[loc + '|' + slot]; else ps.swaps[loc + '|' + slot] = id; }
    openSwap = null; save(); render();
  }
  else if (a === 'swapDel') { delete ps.swaps[v]; save(); render(); }
  else if (a === 'accSwap') {
    const { m, w, d, i } = b.dataset as Record<string, string>, id = b.dataset.ex || ($('swapSel') as HTMLSelectElement | null)?.value || '';
    if (w == null) { if (EX[id]) setSlot(ps.plan[+d][+i], id, ps.dayLoc[+d]); }               // from the plan editor in Setup
    else { const k = w + '|' + d + '|A' + i;
      if (m === 'x') delete pd.swap[k];
      else if (m === 's' && EX[id]) pd.swap[k] = id;
      else if (EX[id]) { delete pd.swap[k]; setSlot(ps.plan[+d][+i], id, L.locOf(S, S.prog, +w, +d)); } }
    openSwap = null; save(); render();
  }
  else if (a === 'recal') { if (confirm(`Recalibrate ${SBS_LIFTS[v].n}? Its next session becomes a calibration week and the TM is set again from that last set.`)) { cyc().calib[v] = 0; delete cyc().startOv[v]; save(); render(); } }
  else if (a === 'rest') { startRest(+v, b.dataset.l || ''); }
  else if (a === 'tAdj') { adjustRest(+v); }
  else if (a === 'tStop') { stopRest(); }
  else if (a === 'notify') {
    if (S.settings.notify) { S.settings.notify = notifyState.enabled = false; save(); render(); }
    else enableNotifications().then(ok => { S.settings.notify = notifyState.enabled = ok; save(); render(); msg(ok ? 'Rest notifications are on.' : 'Notifications are blocked for this site. Allow them in the browser’s site settings.'); });
  }
  else if (a === 'focus') { focusIdx = +v; openSwap = null; render(); }
  else if (a === 'fstep') { focusIdx += +v; openSwap = null; render(); window.scrollTo(0, 0); }
  else if (a === 'finish') { todaySel = null; focusIdx = 0; render(); window.scrollTo(0, 0); }
  else if (a === 'tReset') { todaySel = null; focusIdx = 0; render(); }
  else if (a === 'chartSet') { if (S.prog === 'sbs') S.chart.sbs = v; else S.chart.nov = +v; save(); render(); }
  else if (a === 'hide') { S.chart.hidden[v] = !S.chart.hidden[v]; save(); render(); }
  else if (a === 'e1') { S.chart.e1 = !S.chart.e1; save(); render(); }
  else if (a === 'autofill') {
    const r = ps.focus === 'custom' ? L.autoPlan(S.prog, S) : presetPlan(S, S.prog, ps.focus);
    ps.plan = r.plan; ps.warn = r.warn; openSwap = null; save(); render();
  }
  else if (a === 'slotDel') { ps.plan[+b.dataset.d!].splice(+b.dataset.i!, 1); openSwap = null; save(); render(); }
  else if (a === 'slotAdd') { const d = +b.dataset.d!, e = LIB.find(x => ps.dayLoc[d] === 'home' ? x.home && x.cable : x.gym) || LIB[0]; ps.plan[d].push({ ex: e.id, lo: e.lo, hi: e.hi, sets: 3, inc: e.inc }); save(); render(); }
  else if (a === 'newRun') { if (!newRunArm) { newRunArm = true; render(); return; } newRunArm = false; S.sbs.cycles.push(L.newRun()); S.sbs.ci = S.sbs.cycles.length - 1; todaySel = null; focusIdx = 0; save(); render(); window.scrollTo(0, 0); }
  else if (a === 'bwAdd') { const d = ($('bwD') as HTMLInputElement).value, n = num(($('bwV') as HTMLInputElement).value); if (!d || n == null || n < 20 || n > 400) return; S.bw[d] = n; save(); render(); }
  else if (a === 'bwDel') { delete S.bw[v]; save(); render(); }
  else if (a === 'csv') { offerFile('sbs-training-' + today() + '.csv', L.trainingCsv(S), 'text/csv'); }
  else if (a === 'csvBw') { offerFile('bodyweight-' + today() + '.csv', L.bwCsv(S), 'text/csv'); }
  else if (a === 'exportJson') { offerFile('sbs-backup-' + today() + '.json', JSON.stringify(S), 'application/json'); }
  else if (a === 'copy') { const io = $('io') as HTMLTextAreaElement; io.value = JSON.stringify(S); io.select();
    (navigator.clipboard ? navigator.clipboard.writeText(io.value) : Promise.reject()).then(() => msg('Copied.'), () => msg('Select the text and copy it.')); }
  else if (a === 'importFile') { ($('file') as HTMLInputElement).click(); }
  else if (a === 'import') { restore(($('io') as HTMLTextAreaElement).value); }
  else if (a === 'undoImport') { readBackup().then(async bk => { if (!bk) return; const prev = L.migrate(bk.state); await keepBackup(S); S = prev; todaySel = null; focusIdx = 0; save(); render(); msg('Previous data restored.'); }); }
  else if (a === 'reset') { if (!resetArm) { resetArm = true; render(); return; } resetArm = false; keepBackup(S).then(() => { undoAt = Date.now(); S = L.migrate(L.defaults()); todaySel = null; focusIdx = 0; save(); render(); }); }
});

document.addEventListener('change', ev => {
  const el = ev.target as HTMLInputElement, f = el.dataset.f; if (!S) return;
  if (el.id === 'file') { const file = el.files && el.files[0]; if (file) file.text().then(restore); el.value = ''; return; }
  if (el.id === 'swapSel') { swapPick = el.value; if (openDemo && openDemo.startsWith('S|')) openDemo = 'S|' + el.value; render(); return; }
  if (!f) return; const pd = PD(), ps = PS(), k = el.dataset.k!;
  if (['sbsWt', 'sbsReps', 'sbsSet', 'novWt', 'novR', 'accWt', 'accR'].includes(f)) markDate(el);
  if (f === 'week') { pd.week = +el.value; }
  else if (f === 'tWeek') { todaySel = { w: +el.value, d: (todaySel || L.nextSession(S)).d }; focusIdx = 0; openSwap = null; render(); return; }
  else if (f === 'tDay') { todaySel = { w: (todaySel || L.nextSession(S)).w, d: +el.value }; focusIdx = 0; openSwap = null; render(); return; }
  else if (f === 'sbsWt' || f === 'sbsReps' || f === 'sbsSet') {
    const C = cyc(), n = num(el.value), [w, id] = k.split('|');
    if (!L.tmChain(S, id) && !isDeload(+w)) C.calib[id] = +w;                 // no TM yet: this becomes the calibration week
    if (f === 'sbsWt') { if (n == null) delete C.wt[k]; else { C.wt[k] = n; delete C.skip[k]; } }
    else if (f === 'sbsSet') L.logSet(C, k, +el.dataset.i!, n, L.P(id).reps[+w - 1]);
    else { if (n == null) delete C.reps[k]; else { C.reps[k] = Math.round(n); delete C.skip[k]; } }
    if (C.calib[id] === +w && C.wt[k] == null && C.reps[k] == null) delete C.calib[id];
  }
  else if (f === 'novWt' || f === 'novR') { const Lg: any = S.nov.log[k] = S.nov.log[k] || {}; const n = num(el.value); const key = f === 'novWt' ? 'wt' : 'r'; if (n == null) delete Lg[key]; else Lg[key] = n; }
  else if (f === 'accWt' || f === 'accR') {
    const Lg = pd.acc[k] = pd.acc[k] || { r: [] }; const n = num(el.value);
    if (f === 'accWt') { if (n == null) delete Lg.wt; else { Lg.wt = n; delete Lg.skip; } }
    else {
      Lg.r[+el.dataset.i!] = n == null ? null : Math.round(n); delete Lg.skip;
      if (Lg.wt == null) { const [w, d, ex] = k.split('|'); const sl = ps.plan[+d].map((s, i) => L.slotView(S, S.prog, +w, +d, s, i)).find(s => s.ex === ex); if (sl) { const sg = L.accSuggest(S, S.prog, +w, +d, sl); if (sg.wt != null) Lg.wt = sg.wt; } }
    }
  }
  else if (f === 'swap') { setSlot(ps.plan[+el.dataset.d!][+el.dataset.i!], el.value, ps.dayLoc[+el.dataset.d!]); }
  else if (f === 'slot') {
    const sl: any = ps.plan[+el.dataset.d!][+el.dataset.i!]; let n = num(el.value); if (n == null) return render();
    if (k === 'lo' || k === 'hi') n = Math.max(8, Math.min(20, Math.round(n))); if (k === 'sets') n = Math.max(1, Math.min(6, Math.round(n))); if (k === 'inc') n = Math.max(0, n);
    sl[k] = n; if (sl.lo > sl.hi) [sl.lo, sl.hi] = [sl.hi, sl.lo];
  }
  else if (f === 'mode') {
    if (el.dataset.logs && !confirm('Change the cable mode in the middle of a run? Loads in different modes are not comparable, so the logged history and TM for this exercise will no longer line up. Consider recalibrating afterwards.')) return render();
    S.modes[k] = el.value as CableMode;
  }
  else if (f === 'dayLoc') { ps.dayLoc[+k] = el.value as Loc; }
  else if (f === 'focus') { ps.focus = el.value as Focus; }
  else if (f === 'cableMax' || f === 'cableStep' || f === 'vest') { const n = num(el.value); if (n != null && n > 0) (S.settings as any)[f] = n; }
  else if (f === 'e1rm') { S.sbs.e1rm[k] = el.value.trim(); }
  else if (f === 'tmPct') { const n = num(el.value); if (n) S.sbs.tmPct = Math.max(50, Math.min(100, n)); }
  else if (f === 'weak') { ps.weak[k] = +el.value; }
  else if (f === 'run') { S.sbs.ci = +el.value; todaySel = null; focusIdx = 0; }
  else if (f === 'startOv') { const n = num(el.value); if (n == null) delete cyc().startOv[k]; else cyc().startOv[k] = n; }
  else if (f === 'bar') { const n = num(el.value); if (n != null) S.settings.bar = n; }
  else if (f === 'plates') { S.settings.plates = el.value; }
  else if (f === 'rest') { const n = num(el.value); if (n) S.settings.rest[k] = Math.round(n); }
  else return;
  save(); setTimeout(render, 0);   // after the tap has moved the cursor, so it is not lost
});
window.addEventListener('resize', () => { if (!S) return; if (S.tab === 'progress') drawProgress(); if (S.tab === 'body') drawBody(); });
