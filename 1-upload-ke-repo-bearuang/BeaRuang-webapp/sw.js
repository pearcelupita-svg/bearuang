/* Service worker: bikin app tetap bisa dibuka walau offline.
   Kalau kamu update index.html, naikkan angka VERSI di bawah supaya pengguna dapat versi baru. */
const VERSI = 'bearuang-v7';
const FILES = ['./', './index.html', './manifest.json', './pengaturan.js', './fonts/jakarta.woff2', './fonts/bricolage.woff2', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/badge-96.png', './icons/apple-touch-icon.png'];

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
    fetch(e.request, e.request.url.endsWith('/pengaturan.js') ? { cache: 'no-cache' } : undefined).then(res => {
      if (res.ok) {
        const copy = res.clone(); caches.open(VERSI).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});

/* ---------- Pengingat ----------
   Kiriman dari server kosong. Isi notifikasi disusun di sini dari ringkasan yang disimpan app di HP. */
const rp = n => 'Rp ' + Math.round(n).toLocaleString('id-ID');
const dua = n => String(n).padStart(2, '0');
const tglStr = d => d.getFullYear() + '-' + dua(d.getMonth() + 1) + '-' + dua(d.getDate());
const geser = (d, n) => tglStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
const menit = j => { const [h, m] = (j || '0:0').split(':').map(Number); return h * 60 + m; };
async function ringkasan() {
  try { const x = await (await caches.open('bearuang-rekap')).match('./__rekap'); return x ? await x.json() : {}; } catch (e) { return {}; }
}
async function tanda(nama, umur) {   // tanda sekali pakai dari app atau dari tombol tunda
  const c = await caches.open('bearuang-rekap'), x = await c.match(nama); if (!x) return false;
  const lalu = Date.now() - await x.text(); if (lalu >= umur[0]) await c.delete(nama);
  return lalu >= umur[0] && lalu < umur[1];
}
function isiTagihan(r, d) {
  const hari = tglStr(d), besok = geser(d, 1), l = (r.tagihan || []).filter(t => t.d === hari || t.d === besok).sort((a, b) => a.d.localeCompare(b.d));
  if (!l.length) return null;
  const kini = l.filter(t => t.d === hari), pakai = kini.length ? kini : l, kapan = kini.length ? 'hari ini' : 'besok', a = pakai[0];
  const title = pakai.length > 1 ? pakai.length + ' tagihan jatuh tempo ' + kapan : a.n + ' jatuh tempo ' + kapan;
  const nama = pakai.map(t => t.n).join(', ');
  const body = r.rahasia ? (pakai.length > 1 ? nama + '. ' : '') + 'Udah dibayar? Tandai lunas di app.'
    : (pakai.length > 1 ? nama + '. Total ' : '') + rp(pakai.reduce((x, t) => x + t.a, 0)) + '. Kalau udah dibayar, tandai lunas di app.';
  return { title, body, tag: 'tagihan', data: 'tagihan', actions: [{ action: 'tagihan', title: 'Lihat tagihan' }] };
}
function isiRekap(r, d) {
  const hari = tglStr(d), nama = r.name && r.name !== 'Kamu' ? ', ' + r.name : '';
  const ada = r.date === hari && r.n > 0, kemarin = geser(d, -1), jalan = r.terakhir === kemarin || r.terakhir === hari;
  let title = 'Waktunya rekap' + nama + '!', body;
  if (ada) {
    body = r.rahasia ? 'Ada ' + r.n + ' catatan hari ini. Ada yang kelewat?'
      : (r.masuk ? 'Masuk ' + rp(r.masuk) + ', keluar ' : 'Keluar ') + rp(r.keluar) + ' dari ' + r.n + ' catatan.' +
        (r.jatah == null ? ' Ada yang kelewat?' : r.jatah >= 0 ? ' Jatah hari ini sisa ' + rp(r.jatah) + '.' : ' Lewat ' + rp(-r.jatah) + ' dari jatah hari ini.');
  } else if (d.getHours() < 11 && jalan) {
    title = 'Pagi' + nama + '!'; body = 'Ada pengeluaran kemarin yang belum sempat dicatat?';
  } else if (jalan && r.streak >= 2 && r.terakhir === kemarin) {
    title = 'Streak ' + r.streak + ' hari kamu nunggu' + nama;
    body = 'Belum ada catatan hari ini. Satu catatan aja udah cukup buat jaga streak.';
  } else {
    const n = r.terakhir ? Math.round((new Date(hari) - new Date(r.terakhir)) / 864e5) : 0;
    body = n >= 3 ? 'Udah ' + n + ' hari belum nyatat. Mulai lagi dari pengeluaran hari ini, yuk.'
      : ['Belum ada catatan hari ini. Tadi keluar uang buat apa aja?', 'Kopi, parkir, jajan. Catat sebelum lupa, yuk.', 'Hari ini belum dicatat. Dua menit aja, beres.'][d.getDate() % 3];
  }
  if (d.getDay() === 0 && !r.rahasia && r.minggu && r.minggu.senin === geser(d, -6) && r.minggu.keluar) body += ' Minggu ini keluar ' + rp(r.minggu.keluar) + '.';
  return { title, body, tag: 'rekap-harian', data: ada ? 'rekap' : 'catat', actions: [{ action: 'catat', title: 'Catat sekarang' }, { action: 'tunda', title: '1 jam lagi' }] };
}
async function tampil() {
  const r = await ringkasan(), d = new Date(), m = d.getHours() * 60 + d.getMinutes();
  let isi;
  if (await tanda('./__tes', [0, 12e4])) isi = { title: 'Pengingat BerUang nyala!', body: 'Nanti notifikasinya masuk kayak gini. Sampai ketemu jam ' + (r.jam || '18:00').replace(':', '.') + '.', tag: 'tes', data: 'rekap' };
  else {
    // Kirimannya kosong, jadi jenisnya ditebak dari jam mana yang terakhir lewat
    const lewat = j => { const x = m + 5 - menit(j); return x >= 0 ? x : x + 1440; };
    const tunda = await tanda('./__tunda', [5 * 6e4, 5 * 36e5]);
    if (!tunda && r.jam && lewat(r.jamTagihan) <= lewat(r.jam)) isi = isiTagihan(r, d);
    isi = isi || isiRekap(r, d);
  }
  const { title, ...o } = isi;
  await self.registration.showNotification(title, { icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', lang: 'id', renotify: true, timestamp: Date.now(), ...o });
  for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ masuk: true });
}
self.addEventListener('push', e => e.waitUntil(tampil()));

const kirim = (server, jalur, isi) => fetch(server + jalur, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) });
async function tunda() {
  const r = await ringkasan(), s = await self.registration.pushManager.getSubscription();
  try {
    const x = await kirim(r.server, '/tunda', { e: s.endpoint, menit: 60 }); if (!x.ok) throw 0;
    await (await caches.open('bearuang-rekap')).put('./__tunda', new Response(String(Date.now())));
  } catch (e) {
    await self.registration.showNotification('Belum bisa ditunda', { body: 'HP kamu lagi nggak nyambung ke internet.', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'rekap-harian', data: 'catat' });
  }
}
self.addEventListener('notificationclick', e => {
  e.notification.close();
  if (e.action === 'tunda') return e.waitUntil(tunda());
  const buka = e.action || e.notification.data || 'rekap';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (c) { await c.focus(); c.postMessage({ buka }); }
    else await self.clients.openWindow('./?buka=' + buka);
  }));
});
/* Browser mengganti alamat notifikasi: daftarkan yang baru tanpa nunggu app dibuka */
self.addEventListener('pushsubscriptionchange', e => e.waitUntil((async () => {
  const r = await ringkasan(); if (!r.server || !r.kirim) return;
  const { kunci } = await (await fetch(r.server + '/kunci')).json();
  const s = e.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: kunci });
  await kirim(r.server, '/pasang', { ...r.kirim, e: s.endpoint, lama: r.kirim.e });
})().catch(() => {})));
