/* Rest timer. In the foreground it beeps and vibrates. For the screen-off case it
   (1) schedules the beep on the audio clock, which keeps running when timers are throttled, and
   (2) asks the service worker to show a notification. Android can still suspend a background
   page, so this is best effort. */
let end = 0, label = '', beeped = false, tickH: number | undefined, fireH: number | undefined;
let actx: AudioContext | null = null, nodes: AudioScheduledSourceNode[] = [];
export const notifyState = { enabled: false };
export const fmtSec = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const $ = (id: string) => document.getElementById(id)!;

function sw(msg: object) { try { navigator.serviceWorker?.ready.then(r => r.active?.postMessage(msg)); } catch { /* no service worker (dev) */ } }
function clearAudio() { for (const n of nodes) { try { n.stop(); } catch { /* already stopped */ } } nodes = []; }
function schedule() {
  clearAudio(); clearTimeout(fireH);
  const left = (end - Date.now()) / 1000; if (left <= 0) return;
  if (actx) try {
    const t0 = actx.currentTime + left;
    // a silent tone until the end keeps the audio session (and with it the page) alive
    const hold = actx.createOscillator(), hg = actx.createGain(); hg.gain.value = 0.0001; hold.connect(hg); hg.connect(actx.destination); hold.start(); hold.stop(t0 + 1); nodes.push(hold);
    for (let i = 0; i < 3; i++) {
      const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.0001, t0 + i * .3); g.gain.exponentialRampToValueAtTime(0.4, t0 + i * .3 + .02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * .3 + .2);
      o.start(t0 + i * .3); o.stop(t0 + i * .3 + .22); nodes.push(o);
    }
  } catch { /* audio not available */ }
  if (notifyState.enabled && 'Notification' in window && Notification.permission === 'granted') {
    const d = { at: end, label }; sw({ type: 'rest', ...d });
    fireH = window.setTimeout(() => sw({ type: 'rest-fire', ...d }), left * 1000);
  }
}
export function startRest(sec: number, lab: string) {
  try { actx = actx || new (window.AudioContext || (window as any).webkitAudioContext)(); actx.resume?.(); } catch { actx = null; }
  end = Date.now() + sec * 1000; label = lab; beeped = false; schedule();
  clearInterval(tickH); tickH = window.setInterval(tick, 250); tick();
}
export function adjustRest(delta: number) { if (!end) return; end += delta * 1000; beeped = end <= Date.now(); schedule(); tick(); }
export function stopRest() { clearInterval(tickH); clearTimeout(fireH); clearAudio(); end = 0; sw({ type: 'rest-cancel' }); $('timer').classList.remove('on'); }
function tick() {
  const el = $('timer'), left = Math.round((end - Date.now()) / 1000);
  el.classList.add('on'); el.classList.toggle('done', left <= 0);
  $('tT').textContent = left > 0 ? fmtSec(left) : 'Go!';
  $('tL').textContent = left > 0 ? 'Rest · ' + label : 'Rest over – next set · ' + label;
  if (left <= 0 && !beeped) { beeped = true; try { navigator.vibrate?.([200, 100, 200]); } catch { /* unsupported */ } }
  if (left < -15) stopRest();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && end) tick(); });
/** Asks for permission; resolves true when rest notifications can be shown. */
export async function enableNotifications() {
  if (!('Notification' in window)) return false;
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  return p === 'granted';
}
