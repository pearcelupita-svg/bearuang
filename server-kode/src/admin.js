/* Halaman admin: isi kunci, lihat pesanan, kirim ulang. */
export const HALAMAN = String.raw`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pesanan BerUang</title>
<style>
:root{--tua:#292a66;--line:#e4e4ea;--mute:#585c69}*{box-sizing:border-box;margin:0}[hidden]{display:none!important}
body{font:16px/1.55 system-ui,sans-serif;background:#f5f5f7;color:#17171c;padding:24px 16px 60px}main{max-width:760px;margin:auto;display:grid;gap:16px}
h1{font-size:27px}h2{font-size:19px}.k{background:#fff;border-radius:22px;padding:22px;display:grid;gap:12px}p,small{color:var(--mute)}
label{font-weight:600;display:grid;gap:5px}label small{font-weight:400}input{font:16px system-ui;min-height:46px;border:1px solid #c9cad3;border-radius:12px;padding:0 12px;width:100%}
button,.b{font:600 15px system-ui;min-height:44px;border:0;border-radius:12px;padding:8px 16px;background:var(--tua);color:#fff;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}.g{background:#ececf3;color:#17171c}button:disabled{opacity:.5}
.s{display:grid;gap:16px}.r{display:flex;gap:8px;flex-wrap:wrap}.u{background:#f5f5f7;border-radius:12px;padding:12px;word-break:break-all;user-select:all;font-family:ui-monospace,monospace;font-size:14px}
.o{border-top:1px solid var(--line);padding-top:14px;display:grid;gap:6px}.t{font-size:13px;font-weight:600;border-radius:8px;padding:2px 9px;background:#ececf3}.ok{background:#e2f5ec;color:#086c4b}.x{background:#fde9e7;color:#b8322f}
#info{position:fixed;left:16px;right:16px;bottom:16px;max-width:560px;margin:auto;background:#17171c;color:#fff;border-radius:14px;padding:14px 18px}ol{padding-left:22px}
</style></head><body><main>
<h1>Pesanan BerUang</h1>
<form class="k" id="masuk" hidden><h2>Masuk</h2><label>Kunci rahasia<small>Tempel isi file kunci-rahasia.txt. Cukup sekali di tiap browser.</small><input id="kunci" type="password" autocomplete="off" required></label><div class="r"><button>Masuk</button></div></form>
<div id="isi" hidden class="s">
<section class="k"><h2>Alamat webhook buat Lynk.id</h2><p>Di Lynk.id buka Settings, Integrations, Webhook. Tempel alamat ini, simpan, lalu salin Merchant Key yang muncul ke kolom di bawah.</p><div class="u" id="alamat"></div><p id="kabar"></p></section>
<form class="k" id="atur"><h2>Pengaturan</h2>
<label>Merchant Key Lynk.id<input id="merchant" type="password" autocomplete="off"></label>
<label>API key Brevo<small>Buat kirim email. Di Brevo: SMTP & API, API Keys.</small><input id="brevo" type="password" autocomplete="off"></label>
<label>Email pengirim<small>Harus yang sudah diverifikasi di Brevo, menu Senders.</small><input id="pengirim" type="email" autocomplete="off"></label>
<label>Kata di judul produk Premium<small>Cuma produk yang judulnya memuat kata ini yang dapat kode.</small><input id="kata" autocomplete="off"></label>
<label>Token Fonnte (boleh kosong)<small>Kalau diisi, WhatsApp ikut terkirim otomatis. Kalau kosong, kirim lewat tombol WhatsApp di daftar pesanan.</small><input id="fonnte" type="password" autocomplete="off"></label>
<div class="r"><button>Simpan</button><button type="button" class="g" id="tes">Kirim email contoh ke gue</button><button type="button" class="g" id="lepas" hidden>Matikan WhatsApp otomatis</button></div></form>
<section class="k"><h2>Pesanan</h2><p id="kosong">Belum ada pesanan.</p><div id="daftar" style="display:grid;gap:14px"></div></section>
</div></main><div id="info" role="status" hidden></div>
<script>
const $=i=>document.getElementById(i),KUNCI='beruang_sesi';let sesi=localStorage.getItem(KUNCI),t;
const ARTI={'kunci-salah':'Kuncinya nggak cocok. Salin ulang dari kunci-rahasia.txt.','email-salah':'Alamat emailnya belum bener.','email-belum':'Isi API key Brevo dan email pengirim dulu, lalu Simpan.','masuk-dulu':'Masuk dulu ya.'};
function info(s){$('info').textContent=s;$('info').hidden=false;clearTimeout(t);t=setTimeout(()=>$('info').hidden=true,7000)}
async function minta(j,b){const r=await fetch(j,{method:'POST',headers:{'Content-Type':'application/json',...(sesi&&{Authorization:'Bearer '+sesi})},body:JSON.stringify(b||{})}),d=await r.json();
 if(!r.ok){if(d.salah==='masuk-dulu'){sesi=null;localStorage.removeItem(KUNCI);tampil(false)}throw new Error(ARTI[d.salah]||d.salah)}return d}
const aksi=(b,f)=>async e=>{e.preventDefault();b.disabled=true;try{await f()}catch(x){info(x.message)}b.disabled=false};
function tampil(x){$('masuk').hidden=x;$('isi').hidden=!x}
const el=(n,s,c)=>{const e=document.createElement(n);if(s!=null)e.textContent=s;if(c)e.className=c;return e};
const KABAR={ok:'Pembayaran terakhir diterima',tes:'Tes dari Lynk.id masuk','tanpa-kunci':'Ada pembayaran masuk, tapi Merchant Key belum diisi','ttd-salah':'Ada kabar masuk yang ditolak: Merchant Key nggak cocok. Salin ulang dari Lynk.id'};
const jam=w=>new Date(w).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'});
async function muat(){const d=await minta('/admin/data'),a=d.atur;tampil(true);
 $('alamat').textContent=location.origin+'/lynk';$('kabar').textContent=d.kabar?KABAR[d.kabar.isi]+' ('+jam(d.kabar.waktu)+').':'Belum ada kabar dari Lynk.id. Tekan Test URL di sana buat ngecek.';
 for(const k of['merchant','brevo','fonnte']){$(k).value='';$(k).placeholder=a[k]?'Sudah diisi':'Belum diisi'}$('pengirim').value=a.pengirim;$('kata').value=a.kata;$('lepas').hidden=!a.fonnte;
 $('kosong').hidden=d.pesanan.length>0;$('daftar').replaceChildren(...d.pesanan.map(p=>{const o=el('div',null,'o'),r=el('div',null,'r'),s=el('div',null,'r');
  o.append(el('b',p.nama+' · Rp '+p.total.toLocaleString('id-ID')),el('small',[jam(p.waktu),p.produk,p.email||'tanpa email',p.hp?'+'+p.hp:'tanpa nomor'].join(' · ')));
  if(!p.premium)s.append(el('span','Bukan produk Premium','t'));else s.append(el('span',p.surel==='ok'?'Email terkirim':p.surel==='gagal'?'Email gagal':'Email belum','t '+(p.surel==='ok'?'ok':p.surel==='gagal'?'x':'')),el('span',p.wa==='ok'||p.wa==='manual'?'WA terkirim':p.wa==='gagal'?'WA gagal':'WA belum','t '+(p.wa==='ok'||p.wa==='manual'?'ok':p.wa==='gagal'?'x':'')));
  if(p.premium&&p.hp){const w=el('a','Kirim WhatsApp','b');w.href='https://wa.me/'+p.hp+'?text='+encodeURIComponent(p.pesan);w.target='_blank';w.rel='noopener';w.onclick=()=>minta('/admin/wa',{ref:p.ref}).then(muat).catch(x=>info(x.message));r.append(w)}
  const m=el('input');m.type='email';m.value=p.email;m.setAttribute('aria-label','Email pembeli');m.style.cssText='flex:1 1 200px;width:auto';const k=el('button',p.premium?'Kirim ulang email':'Kasih kode Premium','g');k.onclick=aksi(k,async()=>{await minta('/admin/kirim',{ref:p.ref,email:m.value});info('Email terkirim ke '+m.value);await muat()});r.append(m,k);
  o.append(s);if(p.galat)o.append(el('small',p.galat));o.append(r);return o}))}
$('masuk').onsubmit=aksi($('masuk').querySelector('button'),async()=>{sesi=(await minta('/admin/masuk',{kunci:$('kunci').value})).sesi;localStorage.setItem(KUNCI,sesi);$('kunci').value='';await muat()});
$('atur').onsubmit=aksi($('atur').querySelector('button'),async()=>{const b={};for(const k of['merchant','brevo','pengirim','kata','fonnte'])b[k]=$(k).value;await minta('/admin/atur',b);await muat();info('Tersimpan')});
$('tes').onclick=aksi($('tes'),async()=>{await minta('/admin/tes');info('Terkirim. Cek inbox dan folder spam.')});
$('lepas').onclick=aksi($('lepas'),async()=>{await minta('/admin/atur',{hapusFonnte:true});await muat()});
if(sesi)muat().catch(x=>info(x.message));else tampil(false);
</script></body></html>`;
