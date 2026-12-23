/* Service worker: bikin app tetap bisa dibuka walau offline.
   Kalau kamu update index.html, naikkan angka VERSI di bawah supaya pengguna dapat versi baru. */
const VERSI = 'bearuang-v5';
const FILES = ['./', './index.html', './manifest.json', './fonts/jakarta.woff2', './fonts/bricolage.woff2', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSI).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSI && k !== 'bearuang-rekap').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Coba ambil versi terbaru dari internet dulu; kalau offline, pakai simpanan */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) {
        const copy = res.clone(); caches.open(VERSI).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});

/* ---------- Reminder jam 18.00 ----------
   Kirimannya kosong; isi notifikasi disusun di sini dari ringkasan yang disimpan app di HP. */
const rp = n => 'Rp ' + Math.round(n).toLocaleString('id-ID');
async function tampilRekap() {
  let r = null;
  try { const x = await (await caches.open('bearuang-rekap')).match('./__rekap'); if (x) r = await x.json(); } catch (e) {}
  const d = new Date(), hari = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const ada = r && r.date === hari && r.n > 0;
  const body = !ada ? 'Belum ada catatan hari ini. Dua menit aja, yuk.'
    : r.rahasia ? 'Ada ' + r.n + ' catatan hari ini. Cek lagi, siapa tahu ada yang kelewat.'
    : 'Masuk ' + rp(r.masuk) + ', keluar ' + rp(r.keluar) + ' dari ' + r.n + ' catatan. Ada yang kelewat?';
  return self.registration.showNotification('Waktunya rekap' + (r && r.name ? ', ' + r.name : '') + '!', {
    body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'rekap-harian', renotify: true, lang: 'id'
  });
}
self.addEventListener('push', e => e.waitUntil(tampilRekap()));
self.addEventListener('message', e => { if (e.data === 'tes-rekap') e.waitUntil(tampilRekap()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (c) { await c.focus(); c.postMessage('buka-rekap'); }
    else await self.clients.openWindow('./?rekap=1');
  }));
});
