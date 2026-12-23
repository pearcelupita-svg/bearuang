// Mengirim "colekan" ke HP jam 18.00. Isi notifikasinya disusun di HP, jadi tidak ada data keuangan di sini.
// Kode dari app disimpan di secret PENGINGAT. Kalau HP-nya lebih dari satu, tulis satu kode per baris.
import { createPrivateKey, sign } from 'node:crypto';

const { PENGINGAT = '', JAM = '18:00', ZONA = 'Asia/Jakarta', LANGSUNG } = process.env;
const kode = PENGINGAT.split(/\s+/).filter(Boolean);
if (!kode.length) { console.log('Secret PENGINGAT belum diisi, jadi tidak ada yang dikirim.'); process.exit(0); }

const b64u = x => Buffer.from(x).toString('base64url');
function izin(k) {
  const isi = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64u(JSON.stringify({
    aud: new URL(k.e).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: 'https://github.com' }));
  const kunci = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: k.d, x: k.x, y: k.y }, format: 'jwk' });
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(k.x, 'base64url'), Buffer.from(k.y, 'base64url')]).toString('base64url');
  const ttd = sign('sha256', Buffer.from(isi), { key: kunci, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `vapid t=${isi}.${ttd}, k=${pub}`;
}

if (!LANGSUNG) {
  const jam = new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const [h, m, d] = jam.format(new Date()).split(':').map(Number), [th, tm] = JAM.split(':').map(Number);
  const tunggu = (th * 60 + tm) * 60 - (h * 3600 + m * 60 + d);
  if (tunggu < -4 * 3600) { console.log('Sudah lewat terlalu jauh, dilewati hari ini.'); process.exit(0); }
  if (tunggu > 0) { console.log(`Menunggu ${Math.round(tunggu / 60)} menit sampai ${JAM}.`); await new Promise(r => setTimeout(r, tunggu * 1000)); }
}

let gagal = 0;
for (const [i, baris] of kode.entries()) {
  try {
    if (!baris.startsWith('BRP1.')) throw new Error('kode tidak dikenal, salin ulang dari app');
    const k = JSON.parse(Buffer.from(baris.slice(5), 'base64url'));
    const r = await fetch(k.e, { method: 'POST', headers: { Authorization: izin(k), TTL: '14400', Urgency: 'high' } });
    if (r.status === 404 || r.status === 410) throw new Error('langganan sudah mati, nyalakan ulang reminder di app lalu ganti secret PENGINGAT');
    if (!r.ok) throw new Error(`ditolak (${r.status}) ${(await r.text()).slice(0, 200)}`);
    console.log(`HP ${i + 1}: terkirim.`);
  } catch (e) { gagal++; console.log(`::error::HP ${i + 1}: ${e.message}`); }
}
process.exitCode = gagal ? 1 : 0;
