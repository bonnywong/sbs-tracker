/* Downloads the exercise demo photos (free-exercise-db, public domain) into public/img and
   writes src/data/instr.json (cues) and src/data/demos.json (which demos are available).
   Run with: npm run images */
import { mkdirSync, existsSync, writeFileSync, readFileSync, statSync } from 'node:fs';
import { SBS_LIFTS, NOV_LIFTS } from '../src/data/program';
import { LIB } from '../src/data/lib';

const BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main';
const names = [...new Set([...Object.values(SBS_LIFTS), ...Object.values(NOV_LIFTS), ...LIB].map(x => x.demo).filter((x): x is string => !!x))].sort();

// cues: start from the ones in the original app, add the rest from the database
const html = readFileSync(new URL('../reference/index.html', import.meta.url), 'utf8');
const m = html.match(/^const INSTR = (\{.*\});$/m);
const instr: Record<string, string[]> = m ? JSON.parse(m[1]) : {};
const missing = names.filter(n => !instr[n]);
if (missing.length) {
  try {
    const db: { id: string; instructions: string[] }[] = await (await fetch(BASE + '/dist/exercises.json')).json();
    for (const n of missing) { const e = db.find(x => x.id === n); if (e) instr[n] = e.instructions; }
  } catch (e) { console.warn('Could not fetch cues for', missing.join(', ')); }
}
const ok: string[] = [];
for (const n of names) {
  mkdirSync(`public/img/${n}`, { recursive: true });
  let good = true;
  for (const f of ['0.jpg', '1.jpg']) {
    const path = `public/img/${n}/${f}`;
    if (existsSync(path) && statSync(path).size > 1000) continue;
    const r = await fetch(`${BASE}/exercises/${encodeURIComponent(n)}/${f}`);
    if (!r.ok) { console.warn('missing', n, f, r.status); good = false; continue; }
    writeFileSync(path, Buffer.from(await r.arrayBuffer()));
  }
  if (good) ok.push(n);
}
writeFileSync('src/data/instr.json', JSON.stringify(Object.fromEntries(ok.map(n => [n, instr[n] || []]))));
writeFileSync('src/data/demos.json', JSON.stringify(ok));
console.log(`${ok.length}/${names.length} demos available`);
