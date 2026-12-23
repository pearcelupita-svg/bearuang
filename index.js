/* Server pengingat BerUang (Cloudflare Workers + D1).
   Tiap menit: cari HP yang waktunya diingatkan, lalu kirim "colekan" kosong.
   Isi notifikasi disusun di HP, jadi di sini tidak ada nama, nominal, atau catatan keuangan. */

const MENIT = 6e4, JAM = 60 * MENIT;
const PER_PUTARAN = 40;          // paket gratis: 50 permintaan keluar per putaran, termasuk ke database
const TERLALU_TELAT = 3 * JAM;   // kalau server sempat mati, jangan kirim pengingat basi
const MAKS_HP = 20000;
const HOST_PUSH = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;

const enc = new TextEncoder();
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
class Salah extends Error { constructor(kode, status = 400) { super(kode); this.status = status; } }

/* ---------- Database & kunci (dibuat sendiri saat pertama dipakai) ---------- */
let siap;
function siapkan(env) {
  siap ??= buat(env).catch(e => { siap = undefined; throw e; });
  return siap;
}
async function buat(env) {
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS kunci (nama TEXT PRIMARY KEY, isi TEXT NOT NULL)'),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS hp (id TEXT PRIMARY KEY, e TEXT NOT NULL, jam INTEGER NOT NULL, hari INTEGER NOT NULL, zona TEXT NOT NULL,
      tagihan TEXT NOT NULL DEFAULT '[]', jamt INTEGER NOT NULL DEFAULT 540, tunda INTEGER NOT NULL DEFAULT 0, lanjut INTEGER, gagal INTEGER NOT NULL DEFAULT 0, tes INTEGER NOT NULL DEFAULT 0)`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS hp_lanjut ON hp (lanjut)')
  ]);
  let r = await env.DB.prepare("SELECT isi FROM kunci WHERE nama='vapid'").first();
  if (!r) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const isi = JSON.stringify({ pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), jwk: await crypto.subtle.exportKey('jwk', kp.privateKey) });
    await env.DB.prepare("INSERT OR IGNORE INTO kunci VALUES ('vapid', ?)").bind(isi).run();
    r = await env.DB.prepare("SELECT isi FROM kunci WHERE nama='vapid'").first();
  }
  const { pub, jwk } = JSON.parse(r.isi);
  return { pub, kunci: await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, d: jwk.d, x: jwk.x, y: jwk.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), izin: new Map() };
}
const asal = env => env.ASAL.split(',').map(s => s.trim()).filter(Boolean);

/* Tanda tangan pengirim (VAPID), dipakai ulang beberapa jam biar hemat */
function izin(v, tujuan, env, kini) {
  const ada = v.izin.get(tujuan);
  if (ada && ada.sampai > kini) return ada.isi;
  const isi = (async () => {
    const badan = b64u(enc.encode('{"typ":"JWT","alg":"ES256"}')) + '.' + b64u(enc.encode(JSON.stringify({ aud: tujuan, exp: Math.floor(kini / 1000) + 12 * 3600, sub: asal(env)[0] })));
    const ttd = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.kunci, enc.encode(badan));
    return `vapid t=${badan}.${b64u(ttd)}, k=${v.pub}`;
  })();
  v.izin.set(tujuan, { isi, sampai: kini + 6 * JAM });
  return isi;
}
/* hasil: 'ok' | 'mati' (langganan sudah tidak berlaku) | 'gagal' (coba lagi nanti) */
async function kirim(v, e, env, kini) {
  try {
    const r = await fetch(e, { method: 'POST', headers: { Authorization: await izin(v, new URL(e).origin, env, kini), TTL: '14400', Urgency: 'high' } });
    await r.body?.cancel();
    if (r.ok) return 'ok';
    console.log('ditolak', new URL(e).host, r.status);
    return r.status === 404 || r.status === 410 ? 'mati' : 'gagal';
  } catch (x) { console.log('gagal', String(x)); return 'gagal'; }
}

/* ---------- Jadwal ---------- */
const FMT = new Map();
function selisih(zona, t) {   // selisih zona dari UTC pada waktu t
  let f = FMT.get(zona);
  if (!f) FMT.set(zona, f = new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  const p = {}; for (const x of f.formatToParts(t)) p[x.type] = +x.value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}
const keUtc = (lokal, zona) => { const t = lokal - selisih(zona, lokal); return lokal - selisih(zona, t); };
export function berikutnya(h, kini) {
  const calon = [], L = new Date(kini + selisih(h.zona, kini)), nol = Date.UTC(L.getUTCFullYear(), L.getUTCMonth(), L.getUTCDate());
  for (let i = 0; i < 8; i++) {
    const hari = nol + i * 24 * JAM;
    if (!(h.hari >> new Date(hari).getUTCDay() & 1)) continue;
    const t = keUtc(hari + h.jam * MENIT, h.zona);
    if (t > kini) { calon.push(t); break; }
  }
  for (const d of h.tagihan) {   // urut dari yang paling dekat
    const hari = Date.parse(d); if (hari < nol) continue;
    const t = keUtc(hari + h.jamt * MENIT, h.zona);
    if (t > kini) { calon.push(t); break; }
  }
  if (h.tunda > kini) calon.push(h.tunda);
  return calon.length ? Math.min(...calon) : null;
}

export async function putaran(env, kini) {
  const v = await siapkan(env);
  const { results } = await env.DB.prepare('SELECT * FROM hp WHERE lanjut <= ? ORDER BY lanjut LIMIT ?').bind(kini, PER_PUTARAN).all();
  if (!results.length) return 0;
  // Majukan jadwalnya dulu, baru kirim, supaya tidak ada yang dapat dua kali
  const maju = results.map(h => [h.id, berikutnya({ ...h, tagihan: JSON.parse(h.tagihan) }, kini)]);
  await env.DB.prepare(`UPDATE hp SET lanjut=(SELECT json_extract(value,'$[1]') FROM json_each(?1) WHERE json_extract(value,'$[0]')=hp.id),
    tunda=CASE WHEN tunda<=?2 THEN 0 ELSE tunda END WHERE id IN (SELECT json_extract(value,'$[0]') FROM json_each(?1))`).bind(JSON.stringify(maju), kini).run();
  const mati = [], ulang = [], pulih = [];
  await Promise.all(results.filter(h => h.lanjut > kini - TERLALU_TELAT).map(async h => {
    const r = await kirim(v, h.e, env, kini);
    if (r === 'mati') mati.push(h.id);
    else if (r === 'gagal') { if (h.gagal < 3) ulang.push(h.id); else pulih.push(h.id); }
    else if (h.gagal) pulih.push(h.id);
  }));
  const pada = (sql, ids, ...x) => ids.length && env.DB.prepare(sql + ' WHERE id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(ids), ...x).run();
  await pada('DELETE FROM hp', mati);
  await pada('UPDATE hp SET gagal=gagal+1, lanjut=MIN(COALESCE(lanjut, ?2), ?2)', ulang, kini + 5 * MENIT);
  await pada('UPDATE hp SET gagal=0', pulih);
  return results.length;
}

/* ---------- Permintaan dari app ---------- */
const idHp = async e => b64u(await crypto.subtle.digest('SHA-256', enc.encode(e)));
function alamat(e) {
  let u; try { u = new URL(e); } catch { throw new Salah('alamat'); }
  if (typeof e !== 'string' || e.length > 1500 || u.protocol !== 'https:' || u.port || u.username || !HOST_PUSH.test(u.hostname)) throw new Salah('alamat');
  return e;
}
const menit = s => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s); if (!m) throw new Salah('jam'); return m[1] * 60 + +m[2]; };
function jadwal(b) {
  if (!Array.isArray(b.hari) || b.hari.some(x => !Number.isInteger(x) || x < 0 || x > 6)) throw new Salah('hari');
  const tagihan = [...new Set(b.tagihan || [])].sort();
  if (tagihan.length > 200 || tagihan.some(d => !/^\d{4}-\d\d-\d\d$/.test(d) || isNaN(Date.parse(d)))) throw new Salah('tagihan');
  try { selisih(b.zona, 0); } catch { throw new Salah('zona'); }
  return { jam: menit(b.jam), jamt: menit(b.jamTagihan || '09:00'), hari: b.hari.reduce((a, x) => a | 1 << x, 0), zona: b.zona, tagihan, tunda: 0 };
}
async function layani(jalur, b, env, kini) {
  const v = await siapkan(env), DB = env.DB, e = alamat(b.e), id = await idHp(e);
  if (jalur === '/pasang') {
    const h = jadwal(b);
    if (!await DB.prepare('SELECT 1 FROM hp WHERE id=?').bind(id).first() && (await DB.prepare('SELECT COUNT(*) n FROM hp').first()).n >= MAKS_HP) throw new Salah('penuh', 503);
    if (b.lama && b.lama !== e) await DB.prepare('DELETE FROM hp WHERE id=?').bind(await idHp(String(b.lama))).run();
    const lanjut = berikutnya(h, kini);
    await DB.prepare(`INSERT INTO hp (id,e,jam,hari,zona,tagihan,jamt,lanjut) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)
      ON CONFLICT(id) DO UPDATE SET jam=?3, hari=?4, zona=?5, tagihan=?6, jamt=?7, tunda=0, gagal=0, lanjut=?8`)
      .bind(id, e, h.jam, h.hari, h.zona, JSON.stringify(h.tagihan), h.jamt, lanjut).run();
    return { ok: true, lanjut };
  }
  if (jalur === '/lepas') { await DB.prepare('DELETE FROM hp WHERE id=?').bind(id).run(); return { ok: true }; }
  const h = await DB.prepare('SELECT * FROM hp WHERE id=?').bind(id).first();
  if (!h) throw new Salah('belum-terdaftar', 404);
  if (jalur === '/tunda') {
    const t = kini + Math.min(180, Math.max(5, Math.round(+b.menit) || 60)) * MENIT;
    await DB.prepare('UPDATE hp SET tunda=?2, lanjut=MIN(COALESCE(lanjut,?2),?2) WHERE id=?1').bind(id, t).run();
    return { ok: true, lanjut: t };
  }
  if (jalur === '/tes') {
    if (kini - h.tes < 10e3) throw new Salah('sebentar', 429);
    await DB.prepare('UPDATE hp SET tes=? WHERE id=?').bind(kini, id).run();
    const r = await kirim(v, e, env, kini);
    if (r === 'mati') { await DB.prepare('DELETE FROM hp WHERE id=?').bind(id).run(); throw new Salah('belum-terdaftar', 404); }
    if (r !== 'ok') throw new Salah('gagal-kirim', 502);
    return { ok: true };
  }
  throw new Salah('tidak-ada', 404);
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url), o = req.headers.get('Origin'), boleh = asal(env).includes(o);
    const kepala = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', ...(boleh && { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' }) };
    const jawab = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: kepala });
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: kepala });
      if (req.method === 'GET' && u.pathname === '/kunci') return jawab({ kunci: (await siapkan(env)).pub });
      if (req.method === 'GET' && u.pathname === '/') {
        await siapkan(env);
        return new Response(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Server pengingat BerUang</title>
<body style="font:17px/1.6 system-ui;max-width:460px;margin:15vh auto;padding:0 20px"><h1 style="font-size:26px">Server pengingat BerUang nyala ✅</h1><p>Salin alamat ini:</p><p><b style="word-break:break-all;user-select:all">${u.origin}</b></p>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
      if (req.method !== 'POST') throw new Salah('tidak-ada', 404);
      if (!boleh) throw new Salah('asal', 403);
      const teks = await req.text(); if (teks.length > 8000) throw new Salah('kepanjangan', 413);
      let b; try { b = JSON.parse(teks); } catch { throw new Salah('isi'); }
      if (!b || typeof b !== 'object') throw new Salah('isi');
      return jawab(await layani(u.pathname, b, env, Date.now()));
    } catch (x) {
      if (x instanceof Salah) return jawab({ salah: x.message }, x.status);
      console.error(x); return jawab({ salah: 'server' }, 500);
    }
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(putaran(env, Date.now())); }
};
