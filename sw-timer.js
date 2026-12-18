/* Rest-timer notifications, loaded into the generated service worker. */
let timer = null, release = null, fired = 0;
async function fire(d) {
  if (!d || fired === d.at) return; fired = d.at;
  const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (cs.some(c => c.visibilityState === 'visible')) return;          // the page beeps by itself
  await self.registration.showNotification('Rest over', { body: d.label ? 'Next set · ' + d.label : 'Next set', tag: 'rest', renotify: true, vibrate: [200, 100, 200, 100, 200], icon: 'icon-192.png', badge: 'icon-192.png' });
}
function cancel() { clearTimeout(timer); timer = null; if (release) release(); release = null; }
self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'rest') { cancel(); e.waitUntil(new Promise(res => { release = res; timer = setTimeout(() => fire(d).then(res, res), Math.max(0, d.at - Date.now())); })); }
  else if (d.type === 'rest-fire') e.waitUntil(fire(d));
  else if (d.type === 'rest-cancel') { cancel(); e.waitUntil(self.registration.getNotifications({ tag: 'rest' }).then(ns => ns.forEach(n => n.close()))); }
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs[0] ? cs[0].focus() : self.clients.openWindow('./')));
});
