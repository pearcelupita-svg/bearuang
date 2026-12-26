/* Isi email dan WhatsApp untuk pembeli. Ubah kalimatnya di sini. */
export const html = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const linkPribadi = (situs, nama, kode) => `${situs}?u=${encodeURIComponent(nama)}&k=${kode}`;

export function pesanWa(situs, nama, kode) {
  return `Halo ${nama}! Makasih udah beli BerUang Premium 🐻

Ini link khusus kamu:
${linkPribadi(situs, nama, kode)}

📱 *Android*
1. Buka link-nya di Chrome, Premium langsung aktif
2. Tekan menu ⋮, pilih "Tambahkan ke layar utama"

💻 *Laptop*
1. Buka link-nya di Chrome atau Edge, Premium langsung aktif
2. Tekan ikon Instal di ujung kanan kolom alamat, biar BerUang kebuka kayak app biasa

🍎 *iPhone*
1. Salin link di atas
2. Buka ${situs}BeaRuang-webapp/ di Safari, tekan Share, pilih "Add to Home Screen"
3. Buka BerUang dari ikonnya, masuk Pengaturan, tekan "Buka BerUang Premium", lalu tempel link kamu

Terakhir, nyalain pengingat di Pengaturan biar nggak lupa nyatat 🔔

Link ini atas nama kamu, jadi jangan dibagikan ya. Simpan pesan ini buat jaga-jaga kalau ganti HP.`;
}

export function email(situs, nama, kode) {
  const link = linkPribadi(situs, nama, kode), app = situs + 'BeaRuang-webapp/', p = 'margin:0 0 14px;font-size:16px;line-height:1.6;color:#33343d';
  const langkah = (judul, isi) => `<h2 style="margin:28px 0 10px;font-size:18px;color:#17171c">${judul}</h2><ol style="margin:0;padding-left:22px;font-size:16px;line-height:1.7;color:#33343d">${isi.map(x => `<li>${x}</li>`).join('')}</ol>`;
  return {
    subject: 'Kode BerUang Premium kamu, plus cara pasangnya',
    textContent: pesanWa(situs, nama, kode).replace(/\*/g, ''),
    htmlContent: `<!doctype html><html lang="id"><body style="margin:0;background:#fff0e3;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:28px 14px"><div style="background:#292a66;border-radius:24px 24px 0 0;padding:28px 26px;color:#fff">
<img src="${situs}BeaRuang-webapp/icons/icon-192.png" width="52" height="52" alt="BerUang" style="border-radius:14px;display:block;margin-bottom:16px">
<h1 style="margin:0;font-size:26px;line-height:1.2">Makasih, ${html(nama)}! Premium kamu udah siap.</h1></div>
<div style="background:#fff;border-radius:0 0 24px 24px;padding:26px">
<p style="${p}">Tekan tombol ini di HP yang mau dipakai. Buka di Chrome (Android) atau Safari (iPhone).</p>
<p style="margin:0 0 20px"><a href="${html(link)}" style="display:inline-block;background:#292a66;color:#fff;text-decoration:none;font-weight:bold;font-size:17px;padding:15px 26px;border-radius:14px">Aktifkan Premium</a></p>
<p style="margin:0 0 6px;font-size:14px;color:#585c69">Atau salin link khusus kamu:</p>
<p style="margin:0;padding:12px 14px;background:#f5f5f7;border-radius:12px;font-size:13px;line-height:1.5;word-break:break-all;color:#17171c">${html(link)}</p>
${langkah('Android', ['Buka link di atas pakai Chrome. Premium langsung aktif.', 'Tekan menu ⋮, pilih <b>Tambahkan ke layar utama</b>.', 'Buka Pengaturan di BerUang, nyalain pengingat.'])}
${langkah('iPhone', ['Salin link khusus kamu di atas.', `Buka <a href="${app}">BerUang</a> di Safari, tekan Share, pilih <b>Add to Home Screen</b>.`, 'Buka BerUang dari ikonnya, masuk Pengaturan, tekan <b>Buka BerUang Premium</b>, lalu tempel link kamu.'])}
${langkah('Laptop', ['Buka link di atas di Chrome atau Edge. Premium langsung aktif di browser itu.', 'Tekan ikon <b>Instal</b> di ujung kanan kolom alamat. Nggak ada? Di Chrome: menu ⋮, <b>Transmisikan, simpan, dan bagikan</b>, <b>Instal halaman sebagai aplikasi</b>. Di Edge: menu ⋯, <b>More tools</b>, <b>Apps</b>, <b>Install this site as an app</b>.'])}
<p style="margin:26px 0 0;font-size:14px;line-height:1.6;color:#585c69">Link ini atas nama kamu, jadi jangan dibagikan. Simpan email ini buat jaga-jaga kalau ganti HP. Ada kendala? Balas aja email ini.</p>
</div></div></body></html>`
  };
}
