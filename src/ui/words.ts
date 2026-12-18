/* "Full words" mode: spells out the training abbreviations wherever they appear on screen.
   The views are written once with the short forms; this rewrites the text after it is rendered. */
const RULES: [RegExp, string][] = [
  [/\bR(\d+)·W(\d+)\b/g, 'Run $1 week $2'], [/\bW(\d+)\b/g, 'Week $1'], [/\bWk\b/g, 'Week'],
  [/(\d+) wk\b/g, '$1 weeks'], [/\bwk\b/g, 'week'],
  [/\be1RM\b/g, 'estimated one-rep max'], [/\b1RM\b/g, 'one-rep max'],
  [/%TM\b/g, '% of training max'], [/\bTMs\b/g, 'training maxes'], [/\bTM\b/g, 'training max'],
  [/\bRPE (\d+)\b/g, 'effort $1 out of 10'], [/\bRPE\b/g, 'effort rating'],
  [/\bRIR\b/g, 'reps in reserve'],
  [/\bDBs\b/g, 'dumbbells'], [/\bDB\b/g, 'dumbbell'],
  [/\bMain\/aux\b/g, 'Main and auxiliary'], [/\baux\b/g, 'auxiliary'], [/\bAux\b/g, 'Auxiliary'],
  [/\bOHP\b/g, 'overhead press'], [/\bRDL\b/g, 'Romanian deadlift'], [/\bDL\b/g, 'deload'],
  [/\bext\./g, 'extension'], [/\best\. /g, 'estimated '], [/\bavg\b/g, 'average'], [/\bAvg\b/g, 'Average'],
  [/\badj\b/g, 'adjustment'], [/\bint\(/g, 'intensity('], [/\bvs\b/g, 'versus'],
];
const SKIP = new Set(['TEXTAREA', 'SCRIPT', 'STYLE', 'INPUT']);
/** Spell out abbreviations in a string; capitalises when the phrase starts the text or a sentence. */
export function fullWords(s: string) {
  for (const [re, to] of RULES) s = s.replace(re, (m, ...a) => {
    const at = a[a.length - 2] as number, src = a[a.length - 1] as string;
    const out = to.replace(/\$(\d)/g, (_, n) => a[+n - 1]);
    return at === 0 || /[.!?]\s+$/.test(src.slice(0, at)) ? out.charAt(0).toUpperCase() + out.slice(1) : out;
  });
  return s;
}
function walk(root: Node) {
  if (root.nodeType === 3) { fix(root as Text); return; }
  if (root.nodeType !== 1) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n: Node | null;
  while ((n = w.nextNode())) fix(n as Text);
}
function fix(t: Text) {
  const p = t.parentElement; if (!p || SKIP.has(p.tagName) || p.closest('svg,[data-raw]')) return;
  const v = t.nodeValue || '', nv = fullWords(v); if (nv !== v) t.nodeValue = nv;
}
let on = false, obs: MutationObserver | null = null;
/** Turns the mode on or off. While on, everything added to the page is expanded as it appears. */
export function setFullWords(v: boolean) {
  on = v;
  if (!obs) { obs = new MutationObserver(ms => { if (on) for (const m of ms) m.addedNodes.forEach(walk); }); obs.observe(document.body, { childList: true, subtree: true }); }
  if (on) walk(document.body);
}
