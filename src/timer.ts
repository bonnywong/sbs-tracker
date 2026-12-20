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
const RATE = 8000, TAIL = 3.4, BEEPS = 6;
let retries = 0, gen = 0;

function sw(msg: object) { try { navigator.serviceWorker?.ready.then(r => r.active?.postMessage(msg)); } catch { /* no service worker (dev) */ } }

/** A WAV file: `sec` seconds of near-silence, then the alarm beeps.
    The quiet part carries noise far too faint to hear, so the phone does not treat the track as silent and drop it. */
export function restTrack(sec: number): Uint8Array {
  const n = Math.round((sec + TAIL) * RATE), buf = new Uint8Array(44 + n * 2), v = new DataView(buf.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, (i * 7919) % 5 - 2, true);
  const t0 = Math.round(sec * RATE), len = 0.32;
  for (let b = 0; b < BEEPS; b++) for (let i = 0; i < len * RATE; i++) {
    const t = i / RATE, env = Math.min(1, t / 0.01, (len - t) / 0.04), k = t0 + Math.round(b * 0.5 * RATE) + i;
    if (k < n) v.setInt16(44 + k * 2, Math.round(30000 * env * Math.sin(2 * Math.PI * (b % 2 ? 1175 : 880) * t)), true);
  }
  return buf;
}
function stopAudio() {
  if (audio) { audio.onended = null; audio.onpause = null; audio.pause(); audio.removeAttribute('src'); }
  if (trackUrl) { URL.revokeObjectURL(trackUrl); trackUrl = ''; }
  audioOk = false;
  try { if ('mediaSession' in navigator) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } } catch { /* unsupported */ }
}
function finished() {
  if (beeped) return; beeped = true;
  try { navigator.vibrate?.([200, 100, 200, 100, 200]); } catch { /* unsupported */ }
  if (notifyState.enabled) sw({ type: 'rest-fire', at: end, label });
  if (!audioOk || !audio || (audio.paused && !audio.ended)) fallbackBeep();   // the track did not get to play its alarm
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
    audio.src = trackUrl; audio.volume = 1; audio.onended = finished;
    // something else (a call, another app) paused the track: start it again for the time that is left
    audio.onpause = () => { if (end && Date.now() < end && retries++ < 8) setTimeout(() => { if (end && Date.now() < end && audio && audio.paused) schedule(); }, 400); };
    const g = ++gen, p = audio.play(); audioOk = true; p?.catch(() => { if (g === gen) audioOk = false; });   // an older, replaced track failing is not a failure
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
  end = Date.now() + sec * 1000; label = lab; beeped = false; retries = 0; schedule();
  clearInterval(tickH); tickH = window.setInterval(tick, 250); tick();
}
export function adjustRest(delta: number) { if (!end) return; end += delta * 1000; beeped = end <= Date.now(); schedule(); tick(); }
export function stopRest() { clearInterval(tickH); clearTimeout(fireH); stopAudio(); end = 0; sw({ type: 'rest-cancel' }); $('timer').classList.remove('on'); }
function tick() {
  if (!end) return;
  const el = $('timer'), left = Math.round((end - Date.now()) / 1000);
  el.classList.add('on'); el.classList.toggle('done', left <= 0);
  $('tT').textContent = left > 0 ? fmtSec(left) : 'Go!';
  $('tL').textContent = left > 0 ? (audioOk && audio && !audio.paused ? '🔊 ' : '🔇 ') + 'Rest · ' + label : `Rest over${left < -5 ? ' ' + fmtSec(-left) + ' ago' : ''} – next set · ${label}`;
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
