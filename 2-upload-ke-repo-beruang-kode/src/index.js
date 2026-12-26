/* Server kode BerUang (Cloudflare Workers + D1).
   Lynk.id mengabari pembayaran, server ini membuat kode Premium lalu mengirimnya ke pembeli. */
import { email, pesanWa, linkPribadi } from './pesan.js';
import { HALAMAN } from './admin.js';

const PUBLIK = { x:'_JGsuAfybs6eIy_KaGGfWgB63FmVgDMOl4oo72fk398', y:'47a9Pvt1D68RLGYrOfSsw7RvIqbp0uAkfl9BRxOA6Ng' };   // pasangan kunci rahasia di generator-kode.html
/* Alamat web BerUang. Dipakai kalau SITUS di Cloudflare kosong, salah tulis, atau masih alamat github.io yang lama */
const SITUS = 'https://beruangku.pages.dev/';
const lengkap = env => ({ ...env, SITUS: /^https:\/\/[^\s]+\/$/.test(env.SITUS || '') && !env.SITUS.includes('github.io') ? env.SITUS : SITUS });
const MENIT = 6e4, HARI = 1440 * MENIT, MAKS_COBA = 5;
const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, TTD = { name: 'ECDSA', hash: 'SHA-256' };
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rapi = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
class Salah extends Error { constructor(kode, status = 400) { super(kode); this.status = status; } }

/* ---------- Database ---------- */
let siap;
const siapkan = env => siap ??= env.DB.batch([
  env.DB.prepare('CREATE TABLE IF NOT EXISTS atur (nama TEXT PRIMARY KEY, isi TEXT NOT NULL)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS sesi (h TEXT PRIMARY KEY, sampai INTEGER NOT NULL)'),
  env.DB.prepare(`CREATE TABLE IF NOT EXISTS pesanan (ref TEXT PRIMARY KEY, waktu INTEGER NOT NULL, nama TEXT NOT NULL, email TEXT NOT NULL, hp TEXT NOT NULL,
    produk TEXT NOT NULL, total INTEGER NOT NULL, kode TEXT NOT NULL DEFAULT '', surel TEXT NOT NULL DEFAULT '', wa TEXT NOT NULL DEFAULT '',
    coba INTEGER NOT NULL DEFAULT 0, terakhir INTEGER NOT NULL DEFAULT 0, galat TEXT NOT NULL DEFAULT '', salah INTEGER NOT NULL DEFAULT 0, salahPada INTEGER NOT NULL DEFAULT 0)`),
  env.DB.prepare('CREATE INDEX IF NOT EXISTS pesanan_email ON pesanan (email)')
]).catch(e => { siap = undefined; throw e; });
const ambilAtur = async env => Object.fromEntries((await env.DB.prepare('SELECT nama, isi FROM atur').all()).results.map(r => [r.nama, r.isi]));
const simpanAtur = (env, nama, isi) => env.DB.prepare('INSERT INTO atur VALUES (?1,?2) ON CONFLICT(nama) DO UPDATE SET isi=?2').bind(nama, isi).run();
const satu = (env, ref) => env.DB.prepare('SELECT * FROM pesanan WHERE ref=?').bind(ref).first();

/* ---------- Kode Premium: tanda tangan atas nama pembeli, sama dengan generator-kode.html ---------- */
async function kunciTtd(d) {
  try {
    const k = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', ...PUBLIK, d }, ALG, false, ['sign']);
    const p = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', ...PUBLIK }, ALG, false, ['verify']);
    const b = enc.encode('cek');
    return await crypto.subtle.verify(TTD, p, await crypto.subtle.sign(TTD, k, b), b) ? k : null;
  } catch { return null; }
}
async function buatKode(A, nama) {
  const k = await kunciTtd(A.kunci); if (!k) throw new Salah('kunci-belum', 503);
  return 'BR2-' + b64u(await crypto.subtle.sign(TTD, k, enc.encode('beruang-premium|' + nama.toLowerCase())));
}

/* ---------- Kirim ke pembeli ---------- */
async function kirimEmail(A, env, p) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': A.brevo }, signal: AbortSignal.timeout(15e3),
    body: JSON.stringify({ sender: { name: 'BerUang', email: A.pengirim }, to: [{ email: p.email, name: p.nama }], ...email(env.SITUS, p.nama, p.kode) })
  });
  if (!r.ok) throw new Error('Email ditolak Brevo (' + r.status + '): ' + (await r.text()).slice(0, 200));
}
async function kirimWa(A, env, p) {
  const r = await fetch('https://api.fonnte.com/send', { method: 'POST', headers: { Authorization: A.fonnte }, body: new URLSearchParams({ target: p.hp, message: pesanWa(env.SITUS, p.nama, p.kode), countryCode: '0' }), signal: AbortSignal.timeout(15e3) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.status !== true) throw new Error('WA ditolak Fonnte: ' + String(d.reason || d.detail || r.status).slice(0, 200));
}
/* Yang sudah terkirim tidak dikirim dua kali, kecuali diminta ulang dari halaman admin */
async function antar(env, p, kini, ulang) {
  const A = await ambilAtur(env); if (!p.kode) return p;
  const galat = [], surel = A.brevo && A.pengirim && (ulang || p.surel !== 'ok'), wa = A.fonnte && p.hp && !ulang && !['ok', 'manual'].includes(p.wa);
  if (!surel && !wa) return p;
  // Dicatat dulu sebelum dikirim, supaya dua proses yang barengan tidak mengirim dobel
  const c = await env.DB.prepare('UPDATE pesanan SET coba=coba+1, terakhir=?2 WHERE ref=?1 AND terakhir=?3').bind(p.ref, kini, p.terakhir).run();
  if (!c.meta.changes) return p;
  if (surel) try { await kirimEmail(A, env, p); p.surel = 'ok'; } catch (e) { p.surel = 'gagal'; galat.push(e.message); }
  if (wa) try { await kirimWa(A, env, p); p.wa = 'ok'; } catch (e) { p.wa = 'gagal'; galat.push(e.message); }
  p.galat = galat.join(' · ');
  await env.DB.prepare('UPDATE pesanan SET surel=?2, wa=?3, galat=?4 WHERE ref=?1').bind(p.ref, p.surel, p.wa, p.galat).run();
  return p;
}
export async function putaran(env, kini) {
  await siapkan(env); const A = await ambilAtur(env), email = !!(A.brevo && A.pengirim), wa = !!A.fonnte;
  if (email || wa) {
    const { results } = await env.DB.prepare(`SELECT * FROM pesanan WHERE kode<>'' AND coba<?1 AND terakhir<?2 AND waktu>?3
      AND ((?4 AND surel<>'ok') OR (?5 AND hp<>'' AND wa NOT IN ('ok','manual'))) ORDER BY waktu LIMIT 10`).bind(MAKS_COBA, kini - 5 * MENIT, kini - 7 * HARI, +email, +wa).all();
    for (const p of results) await antar(env, p, kini);
  }
  await env.DB.prepare('DELETE FROM sesi WHERE sampai<?').bind(kini).run();
}

/* ---------- Kabar pembayaran dari Lynk.id ---------- */
const nomor = s => { const n = String(s ?? '').replace(/\D/g, '').replace(/^0+/, ''); return n.length < 8 ? '' : n.startsWith('8') ? '62' + n : n; };
async function lynk(req, env, ctx, kini) {
  const teks = await req.text(); if (teks.length > 64e3) throw new Salah('kepanjangan', 413);
  let b; try { b = JSON.parse(teks); } catch { b = null; }
  const catat = isi => simpanAtur(env, 'kabar', JSON.stringify({ waktu: kini, isi }));
  const d = b?.data, m = d?.message_data;
  if (b?.event !== 'payment.received' || !m) { await catat('tes'); return { ok: true, tes: true }; }
  if (d.message_action !== undefined && String(d.message_action).toUpperCase() !== 'SUCCESS') return { ok: true, dilewati: true };
  const A = await ambilAtur(env); if (!A.merchant) { await catat('tanpa-kunci'); throw new Salah('merchant-key-belum-diisi', 503); }
  const ref = String(m.refId ?? '').trim(), total = m.totals?.grandTotal, id = String(d.message_id ?? '').trim();
  const ttd = (req.headers.get('X-Lynk-Signature') || '').trim().toLowerCase();
  if (!ref || !id || total == null || ttd !== await sha(`${total}${ref}${id}${A.merchant}`)) { await catat('ttd-salah'); throw new Salah('tanda-tangan', 401); }
  await catat('ok');
  const surel = rapi(m.customer?.email).toLowerCase(), produk = (Array.isArray(m.items) ? m.items : []).map(i => rapi(i?.title)).filter(Boolean).join(', ').slice(0, 300);
  const nama = rapi(m.customer?.name).slice(0, 60) || surel.split('@')[0] || 'Pembeli';
  const premium = produk.toLowerCase().includes((A.kata || 'premium').toLowerCase());
  const kode = premium ? await buatKode(A, nama) : '';
  const r = await env.DB.prepare('INSERT OR IGNORE INTO pesanan (ref,waktu,nama,email,hp,produk,total,kode) VALUES (?,?,?,?,?,?,?,?)')
    .bind(ref, kini, nama, EMAIL.test(surel) ? surel : '', nomor(m.customer?.phone), produk, Math.round(+total) || 0, kode).run();
  if (r.meta.changes && kode) ctx.waitUntil(satu(env, ref).then(p => antar(env, p, kini)).catch(e => console.error(e)));
  return { ok: true };
}

/* ---------- Halaman aktivasi: pembeli mengambil kodenya sendiri ---------- */
async function ambil(b, env, kini) {
  const surel = rapi(b.email).toLowerCase(), akhir = String(b.hp ?? '').replace(/\D/g, '').slice(-4);
  const { results } = await env.DB.prepare("SELECT * FROM pesanan WHERE email=? AND kode<>'' ORDER BY waktu DESC LIMIT 20").bind(surel).all();
  if (!results.length) throw new Salah('tidak-ketemu', 404);
  // Maksimal 8 kali salah per jam untuk satu email
  const gagal = results.filter(p => p.salahPada > kini - 60 * MENIT).reduce((a, p) => Math.max(a, p.salah), 0);
  if (gagal >= 8) throw new Salah('kebanyakan', 429);
  const p = results.find(p => !p.hp || p.hp.slice(-4) === akhir);
  if (!p) {
    await env.DB.prepare('UPDATE pesanan SET salah=CASE WHEN salahPada>?2 THEN salah+1 ELSE 1 END, salahPada=?3 WHERE email=?1').bind(surel, kini - 60 * MENIT, kini).run();
    throw new Salah('tidak-ketemu', 404);
  }
  return { nama: p.nama, link: linkPribadi(env.SITUS, p.nama, p.kode), pesan: pesanWa(env.SITUS, p.nama, p.kode) };
}

/* ---------- Halaman admin ---------- */
const RAHASIA = ['merchant', 'brevo', 'fonnte'], BIASA = ['pengirim', 'kata'];
async function admin(jalur, b, req, env, kini) {
  if (jalur === '/admin/masuk') {
    const d = String(b.kunci ?? '').trim(); if (!/^[\w-]{43}$/.test(d) || !await kunciTtd(d)) throw new Salah('kunci-salah', 401);
    await simpanAtur(env, 'kunci', d);
    const s = hex(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.prepare('INSERT INTO sesi VALUES (?,?)').bind(await sha(s), kini + 60 * HARI).run();
    return { sesi: s };
  }
  const s = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization') || '')?.[1];
  if (!s || !await env.DB.prepare('SELECT 1 FROM sesi WHERE h=? AND sampai>?').bind(await sha(s), kini).first()) throw new Salah('masuk-dulu', 401);
  const A = await ambilAtur(env);
  if (jalur === '/admin/data') {
    const { results } = await env.DB.prepare('SELECT ref,waktu,nama,email,hp,produk,total,kode,surel,wa,galat FROM pesanan ORDER BY waktu DESC LIMIT 200').all();
    return {
      atur: { ...Object.fromEntries(RAHASIA.map(k => [k, !!A[k]])), pengirim: A.pengirim || '', kata: A.kata || 'premium' }, kabar: A.kabar ? JSON.parse(A.kabar) : null,
      pesanan: results.map(({ kode, ...p }) => ({ ...p, premium: !!kode, pesan: kode ? pesanWa(env.SITUS, p.nama, kode) : '' }))
    };
  }
  if (jalur === '/admin/atur') {
    if (b.pengirim && !EMAIL.test(rapi(b.pengirim))) throw new Salah('email-salah');
    for (const k of [...RAHASIA, ...BIASA]) if (typeof b[k] === 'string' && rapi(b[k])) await simpanAtur(env, k, rapi(b[k]).slice(0, 500));
    if (b.hapusFonnte === true) await env.DB.prepare("DELETE FROM atur WHERE nama='fonnte'").run();
    return { ok: true };
  }
  if (jalur === '/admin/tes') {
    if (!A.brevo || !A.pengirim) throw new Salah('email-belum');
    const nama = 'Contoh Pembeli';
    try { await kirimEmail(A, env, { nama, email: A.pengirim, kode: await buatKode(A, nama) }); } catch (e) { throw new Salah(e.message, 502); }
    return { ok: true };
  }
  const p = await satu(env, String(b.ref ?? '')); if (!p) throw new Salah('tidak-ada', 404);
  if (jalur === '/admin/wa') { await env.DB.prepare("UPDATE pesanan SET wa='manual' WHERE ref=?").bind(p.ref).run(); return { ok: true }; }
  if (jalur === '/admin/kirim') {
    const e = rapi(b.email).toLowerCase() || p.email; if (!EMAIL.test(e)) throw new Salah('email-salah');
    if (!A.brevo || !A.pengirim) throw new Salah('email-belum');
    p.email = e; p.kode ||= await buatKode(A, p.nama);
    await env.DB.prepare('UPDATE pesanan SET email=?2, kode=?3, coba=0 WHERE ref=?1').bind(p.ref, p.email, p.kode).run();
    const h = await antar(env, p, kini, true); if (h.surel !== 'ok' || h.galat) throw new Salah(h.galat || 'Belum terkirim, coba lagi', 502);
    return { ok: true };
  }
  throw new Salah('tidak-ada', 404);
}

export default {
  async fetch(req, env, ctx) {
    env = lengkap(env);
    const u = new URL(req.url), asal = new URL(env.SITUS).origin, luar = req.headers.get('Origin') === asal, kini = Date.now();
    const kepala = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', ...(luar && { 'Access-Control-Allow-Origin': asal, 'Access-Control-Allow-Headers': 'Content-Type' }) };
    const jawab = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: kepala });
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: kepala });
      if (req.method === 'GET' && u.pathname === '/') return new Response(HALAMAN, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' } });
      await siapkan(env);
      if (req.method === 'GET' && u.pathname === '/siap') { const A = await ambilAtur(env); return jawab({ siap: !!(A.kunci && A.merchant) }); }
      if (u.pathname === '/lynk') return jawab(req.method === 'POST' ? await lynk(req, env, ctx, kini) : { ok: true });
      if (req.method !== 'POST') throw new Salah('tidak-ada', 404);
      const teks = await req.text(); if (teks.length > 8000) throw new Salah('kepanjangan', 413);
      let b; try { b = JSON.parse(teks || '{}'); } catch { throw new Salah('isi'); }
      if (!b || typeof b !== 'object') throw new Salah('isi');
      if (u.pathname === '/ambil') { if (!luar) throw new Salah('asal', 403); return jawab(await ambil(b, env, kini)); }
      return jawab(await admin(u.pathname, b, req, env, kini));
    } catch (x) {
      if (x instanceof Salah) return jawab({ salah: x.message }, x.status);
      console.error(x); return jawab({ salah: 'server' }, 500);
    }
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(putaran(lengkap(env), Date.now())); }
};
