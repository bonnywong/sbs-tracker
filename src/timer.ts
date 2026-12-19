/* Rest timer.
   Android pauses the JavaScript of a minimised web app, so a plain countdown cannot alert you.
   What it does not pause is media playback. Each rest is therefore played as an audio track:
   silence for the length of the rest with the beeps at the end. The phone treats it like music,
   keeps it running with the app minimised or the screen off, and shows it in the notification
   shade and on the lock screen with a progress bar. The countdown on screen is always computed
   from the clock, so it is correct again the moment the app is reopened. */
let end = 0, label = '', beeped = false, tickH: number | undefined, fireH: number | undefined;
let audio: HTMLAudioElement | null = null, trackUrl = '', audioOk = false, actx: AudioContext | null = null;
export const notifyState = { enabled: false };
export const fmtSec = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const $ = (id: string) => document.getElementById(id)!;
const RATE = 8000, TAIL = 1.2;

function sw(msg: object) { try { navigator.serviceWorker?.ready.then(r => r.active?.postMessage(msg)); } catch { /* no service worker (dev) */ } }

/** A WAV file: `sec` seconds of silence, then three beeps. */
export function restTrack(sec: number): Uint8Array {
  const n = Math.round((sec + TAIL) * RATE), buf = new Uint8Array(44 + n), v = new DataView(buf.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, n, true);
  buf.fill(128, 44);
  const t0 = Math.round(sec * RATE);
  for (let b = 0; b < 3; b++) for (let i = 0; i < 0.22 * RATE; i++) {
    const t = i / RATE, env = Math.min(1, t / 0.01, (0.22 - t) / 0.03), k = 44 + t0 + Math.round(b * 0.33 * RATE) + i;
    if (k < buf.length) buf[k] = 128 + Math.round(110 * env * Math.sin(2 * Math.PI * 880 * t));
  }
  return buf;
}
function stopAudio() {
  if (audio) { audio.onended = null; audio.pause(); audio.removeAttribute('src'); }
  if (trackUrl) { URL.revokeObjectURL(trackUrl); trackUrl = ''; }
  audioOk = false;
  try { if ('mediaSession' in navigator) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } } catch { /* unsupported */ }
}
function finished() {
  if (beeped) return; beeped = true;
  try { navigator.vibrate?.([200, 100, 200, 100, 200]); } catch { /* unsupported */ }
  if (notifyState.enabled) sw({ type: 'rest-fire', at: end, label });
  if (!audioOk) fallbackBeep();
  tick();
}
function fallbackBeep() {
  try {
    actx = actx || new (window.AudioContext || (window as any).webkitAudioContext)(); actx.resume?.(); const t0 = actx.currentTime;
    for (let i = 0; i < 3; i++) { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.0001, t0 + i * .3); g.gain.exponentialRampToValueAtTime(0.4, t0 + i * .3 + .02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * .3 + .2); o.start(t0 + i * .3); o.stop(t0 + i * .3 + .22); }
  } catch { /* no audio */ }
}
/** (Re)starts playback and the backup notification for the time that is left. */
function schedule() {
  stopAudio(); clearTimeout(fireH);
  const left = (end - Date.now()) / 1000; if (left <= 0) return;
  try {
    audio = audio || new Audio(); audio.preload = 'auto';
    trackUrl = URL.createObjectURL(new Blob([restTrack(left) as BlobPart], { type: 'audio/wav' }));
    audio.src = trackUrl; audio.onended = finished;
    const p = audio.play(); audioOk = true; p?.catch(() => { audioOk = false; });
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      ms.metadata = new MediaMetadata({ title: 'Rest · ' + label, artist: 'SBS Tracker', album: 'Beeps when rest is over', artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] });
      ms.playbackState = 'playing';
      try { ms.setPositionState({ duration: left + TAIL, position: 0, playbackRate: 1 }); } catch { /* older browsers */ }
      for (const a of ['pause', 'stop'] as MediaSessionAction[]) try { ms.setActionHandler(a, () => stopRest()); } catch { /* unsupported */ }
      for (const a of ['play', 'seekto', 'seekbackward', 'seekforward', 'previoustrack', 'nexttrack'] as MediaSessionAction[]) try { ms.setActionHandler(a, null); } catch { /* unsupported */ }
    }
  } catch { audioOk = false; }
  fireH = window.setTimeout(finished, left * 1000 + 50);            // foreground path, and backup when audio is blocked
  if (notifyState.enabled && 'Notification' in window && Notification.permission === 'granted') sw({ type: 'rest', at: end, label });
}
export function startRest(sec: number, lab: string) {
  end = Date.now() + sec * 1000; label = lab; beeped = false; schedule();
  clearInterval(tickH); tickH = window.setInterval(tick, 250); tick();
}
export function adjustRest(delta: number) { if (!end) return; end += delta * 1000; beeped = end <= Date.now(); schedule(); tick(); }
export function stopRest() { clearInterval(tickH); clearTimeout(fireH); stopAudio(); end = 0; sw({ type: 'rest-cancel' }); $('timer').classList.remove('on'); }
function tick() {
  if (!end) return;
  const el = $('timer'), left = Math.round((end - Date.now()) / 1000);
  el.classList.add('on'); el.classList.toggle('done', left <= 0);
  $('tT').textContent = left > 0 ? fmtSec(left) : 'Go!';
  $('tL').textContent = left > 0 ? 'Rest · ' + label : `Rest over${left < -5 ? ' ' + fmtSec(-left) + ' ago' : ''} – next set · ${label}`;
  if (left <= 0 && !beeped) finished();
  if (left < -900) stopRest();                                     // tidy up after 15 minutes
}
// coming back to the app: show the right time straight away
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (!document.hidden && end) tick(); });
  window.addEventListener('pageshow', () => { if (end) tick(); });
}
/** Asks for permission; resolves true when rest notifications can be shown. */
export async function enableNotifications() {
  if (!('Notification' in window)) return false;
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  return p === 'granted';
}
