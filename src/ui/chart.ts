/* Small SVG line chart, ported from the original app. */
import { f1 } from '../core/logic';
export interface Series { id?: string; name: string; color: string; pts: { x: number; y: number }[]; dash?: boolean; dots?: number; label?: boolean; line?: boolean }
export interface ChartCfg { n: number; xl: (i: number) => string; tip: (i: number) => string; unit: string; series: Series[]; empty?: string; minSpan?: number }
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function drawLine(el: HTMLElement | null, tipEl: HTMLElement, cfg: ChartCfg) {
  if (!el) return;
  const ser = cfg.series.filter(s => s.pts.length);
  const css = getComputedStyle(document.documentElement), col = (v: string) => v.startsWith('--') ? css.getPropertyValue(v).trim() : v;
  if (!ser.length) { el.innerHTML = `<div class="hint" style="padding:30px 0;text-align:center">${cfg.empty || 'No data to plot yet.'}</div>`; return; }
  const labelled = ser.filter(s => s.label !== false);
  const W = Math.max(300, el.clientWidth), H = 260, pl = 40, pr = labelled.length <= 4 ? 118 : 14, pt = 10, pb = 26;
  const ys = ser.flatMap(s => s.pts.map(p => p.y)); let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const span = Math.max(cfg.minSpan || 5, y1 - y0); y0 = Math.max(0, y0 - span * .15); y1 = y1 + span * .15;
  const step = [.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100].find(s => (y1 - y0) / s <= 6) || 100; y0 = Math.floor(y0 / step) * step; y1 = Math.ceil(y1 / step) * step;
  const nx = Math.max(2, cfg.n), X = (i: number) => pl + (W - pl - pr) * (cfg.n === 1 ? .5 : i / (nx - 1)), Y = (y: number) => pt + (H - pt - pb) * (1 - (y - y0) / (y1 - y0));
  let g = '';
  for (let y = y0; y <= y1 + 1e-9; y += step) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(y)}" y2="${Y(y)}" stroke="${col('--line')}" stroke-width="1"/><text x="${pl - 6}" y="${Y(y) + 4}" text-anchor="end" font-size="11" fill="${col('--ink3')}">${f1(y)}</text>`;
  const every = Math.ceil(cfg.n / 7);
  for (let i = 0; i < cfg.n; i += every) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="${col('--ink3')}">${esc(cfg.xl(i))}</text>`;
  const labels: { y: number; t: string }[] = [];
  ser.forEach(s => {
    const c = col(s.color);
    if (s.line !== false) { const d = s.pts.map((p, k) => `${k ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
      g += `<path d="${d}" fill="none" stroke="${c}" stroke-width="2" ${s.dash ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round" stroke-linecap="round"/>`; }
    if (s.dots) s.pts.forEach(p => g += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${s.dots}" fill="${c}" opacity="${s.line === false ? .55 : 1}"/>`);
    if (s.label !== false) { const lp = s.pts[s.pts.length - 1]; g += `<circle cx="${X(lp.x)}" cy="${Y(lp.y)}" r="4" fill="${c}" stroke="${col('--card')}" stroke-width="2"/>`; labels.push({ y: Y(lp.y), t: `${s.name} ${f1(lp.y)}` }); }
  });
  if (labelled.length <= 4) { labels.sort((a, b) => a.y - b.y); for (let k = 1; k < labels.length; k++) if (labels[k].y - labels[k - 1].y < 14) labels[k].y = labels[k - 1].y + 14;
    labels.forEach(l => g += `<text x="${W - pr + 8}" y="${l.y + 4}" font-size="11" fill="${col('--ink2')}">${esc(l.t)}</text>`); }
  g += `<line class="xh" x1="0" x2="0" y1="${pt}" y2="${H - pb}" stroke="${col('--ink3')}" stroke-width="1" opacity="0"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.unit)}">${g}<rect class="hit" x="${pl}" y="0" width="${W - pl - pr}" height="${H}" fill="transparent"/></svg>`;
  const xh = el.querySelector('.xh')!, hit = el.querySelector('.hit') as SVGElement;
  const move = (ev: PointerEvent) => {
    const r = el.getBoundingClientRect(), sx = (ev.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(cfg.n - 1, Math.round((sx - pl) / ((W - pl - pr) / (nx - 1)))));
    const rows = ser.map(s => { const p = s.pts.find(p => p.x === i); return p ? `<div class="r"><span><span class="sw" style="background:${col(s.color)}"></span>${esc(s.name)}</span><b>${f1(p.y)}</b></div>` : ''; }).join('');
    if (!rows) { tipEl.style.display = 'none'; xh.setAttribute('opacity', '0'); return; }
    xh.setAttribute('x1', String(X(i))); xh.setAttribute('x2', String(X(i))); xh.setAttribute('opacity', '.6');
    tipEl.innerHTML = `<b>${esc(cfg.tip(i))}</b>` + rows; tipEl.style.display = 'block';
    const px = X(i) * r.width / W; tipEl.style.left = Math.min(r.width - tipEl.offsetWidth, Math.max(0, px + 12 - (px > r.width / 2 ? tipEl.offsetWidth + 24 : 0))) + 'px';
  };
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { tipEl.style.display = 'none'; xh.setAttribute('opacity', '0'); });
  el.appendChild(tipEl);
}
