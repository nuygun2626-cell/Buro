// Büro Takip — bulut sayfası. Telefonda ve bilgisayarda aynı liste; Mac kapalıyken de açılır.
// Veriler Supabase'de (Frankfurt), yalnız giriş yapmış ve büroda kayıtlı kişilere açık.
'use strict';
const $ = (s, k = document) => k.querySelector(s);
const el = (t, o = {}, ...c) => {
  const e = document.createElement(t);
  for (const [k, v] of Object.entries(o)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const x of c.flat(Infinity)) if (x != null && x !== false) e.append(x.nodeType ? x : document.createTextNode(String(x)));
  return e;
};
const yerel = { al(k, v = null) { try { const x = localStorage.getItem(k); return x ? JSON.parse(x) : v; } catch { return v; } }, koy(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* yok */ } }, sil(k) { try { localStorage.removeItem(k); } catch { /* yok */ } } };
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const GUN = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const fark = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
const ekle = (g, n) => { const d = new Date(g + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const tr = (g) => (g ? g.slice(0, 10).split('-').reverse().join('.') : '');
const uzunTarih = (g) => { const d = new Date(g + 'T00:00:00Z'); return `${d.getUTCDate()} ${AYLAR[d.getUTCMonth()]} ${GUN[d.getUTCDay()]}`; };
const zaman = (z) => { if (!z) return '—'; const d = new Date(z); const g = d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }); const s = d.toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }); const f = fark(bugun(), g); return f === 0 ? `bugün ${s}` : f === 1 ? `dün ${s}` : `${tr(g)} ${s}`; };
const para = (t) => `${Number(t).toLocaleString('tr-TR')} TL`;
function bildir(m) { const b = $('#bildirim'); b.textContent = m; b.classList.remove('gizli'); clearTimeout(bildir.z); bildir.z = setTimeout(() => b.classList.add('gizli'), 3500); }
function bant(m) { const b = $('#bant'); b.textContent = m || ''; b.classList.toggle('gizli', !m); }

// ---------- oturum (Supabase Auth, kütüphanesiz) ----------
let OTURUM = yerel.al('bt_oturum');
async function auth(yol, govde) {
  const r = await fetch(`${BT.url}/auth/v1/${yol}`, { method: 'POST', headers: { apikey: BT.anahtar, 'content-type': 'application/json' }, body: JSON.stringify(govde) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(hataCevir(j.error_description || j.msg || j.message || j.error || `Hata ${r.status}`));
  return j;
}
function hataCevir(m) {
  if (/invalid login/i.test(m)) return 'E-posta ya da şifre yanlış.';
  if (/email not confirmed/i.test(m)) return 'E-posta henüz onaylanmadı. Gelen onay e-postasındaki bağlantıya tıklayın.';
  if (/email rate limit|over_email_send_rate/i.test(m)) return 'Şu an çok fazla e-posta gönderildi. Bir saat sonra tekrar deneyin.';
  if (/already registered|already been registered/i.test(m)) return 'Bu e-postayla hesap zaten var. "Giriş yap"ı kullanın.';
  if (/password.*(6|characters)/i.test(m)) return 'Şifre en az 8 karakter olmalı.';
  if (/rate limit/i.test(m)) return 'Çok fazla deneme. Birkaç dakika sonra tekrar deneyin.';
  return m;
}
function oturumKaydet(j) { OTURUM = { erisim: j.access_token, yenile: j.refresh_token, bitis: Date.now() + (j.expires_in - 60) * 1000, eposta: j.user?.email || OTURUM?.eposta }; yerel.koy('bt_oturum', OTURUM); }
async function token() {
  if (!OTURUM) throw new Error('giris');
  if (Date.now() > OTURUM.bitis) {
    // Aynı anda birden çok istek yenileme isterse tek yenileme yapılır (yenileme anahtarı tek kullanımlık)
    token.surer = token.surer || (async () => {
      try { oturumKaydet(await auth('token?grant_type=refresh_token', { refresh_token: OTURUM.yenile })); }
      catch (e) { if (!navigator.onLine || /fetch|network|load/i.test(e.message)) throw new Error('baglanti'); cikis(); throw new Error('giris'); }
      finally { token.surer = null; }
    })();
    await token.surer;
  }
  return OTURUM.erisim;
}
function cikis() { OTURUM = null; yerel.sil('bt_oturum'); yerel.sil('bt_veri'); }
async function rest(yol, { yontem = 'GET', govde, temsil = false } = {}) {
  const t = await token();
  const r = await fetch(`${BT.url}/rest/v1/${yol}`, { method: yontem, headers: { apikey: BT.anahtar, authorization: `Bearer ${t}`, 'content-type': 'application/json', prefer: temsil ? 'return=representation' : 'return=minimal' }, body: govde ? JSON.stringify(govde) : undefined });
  if (r.status === 401) { cikis(); throw new Error('giris'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `Hata ${r.status}`);
  if (r.status === 204 || (r.status === 201 && !temsil)) return null;
  return r.json();
}

// ---------- veri ----------
let VERI = yerel.al('bt_veri');   // { isler, bekleyen, durum, zaman }
async function yukle() {
  try {
    const [isler, bekleyen, durum, ben] = await Promise.all([
      rest('isler?select=veri&order=son_gun.asc.nullslast'),
      rest('tamamlamalar?select=id,is_id,zaman,yapan_eposta&islendi=eq.false'),
      rest('durum?select=ad,deger,zaman'),
      rest(`izinli?select=ad&eposta=eq.${encodeURIComponent(OTURUM.eposta)}`),
    ]);
    if (ben?.[0]?.ad) { BEN_AD = ben[0].ad; yerel.koy('bt_ben_ad', BEN_AD); }
    else if (!isler.length) throw new Error('Bu e-posta Büro Takip\'te kayıtlı değil. Avukatın Büro Takip\'te sizi kullanıcı olarak eklemesi gerekir.');
    VERI = { isler: isler.map((r) => r.veri), bekleyen, durum: Object.fromEntries(durum.map((d) => [d.ad, d])), zaman: Date.now() };
    yerel.koy('bt_veri', VERI);
    bant(null);
  } catch (e) {
    if (e.message === 'giris') throw e;
    if (!VERI) throw e;
    bant(`Bağlantı yok — ${zaman(new Date(VERI.zaman).toISOString())} itibarıyla kayıtlı liste gösteriliyor.`);
  }
}

// ---------- ekranlar ----------
let SEKME = yerel.al('bt_sekme', 'bugun'); if (!['bugun', 'durusma', 'tumu'].includes(SEKME)) SEKME = 'bugun';
let filtre = yerel.al('bt_filtre', 'benim');
let BEN_AD = yerel.al('bt_ben_ad', null);
let ARAMA = '';
function giris(mesaj) {
  const k = $('#uygulama'); k.innerHTML = '';
  let kayit = false;
  const ep = el('input', { type: 'email', autocomplete: 'username', id: 'g-ep', value: OTURUM?.eposta || yerel.al('bt_son_eposta', '') });
  const sf = el('input', { type: 'password', autocomplete: 'current-password', id: 'g-sf' });
  const hata = el('div', { class: 'hata', role: 'alert' }, mesaj || '');
  const dugme = el('button', { type: 'submit' }, 'Giriş yap');
  const bilgi = el('p', {}, 'Büro Takip\'te kayıtlı e-postanızla girin.');
  const gec = el('a', { href: '#', onclick: (e) => { e.preventDefault(); kayit = !kayit; dugme.textContent = kayit ? 'Hesabı oluştur' : 'Giriş yap'; gec.textContent = kayit ? 'Hesabım var, giriş yap' : 'İlk kez mi giriyorsunuz? Şifre belirleyin'; bilgi.textContent = kayit ? 'Büro Takip\'te kayıtlı e-postanızı yazın ve kendinize bir şifre belirleyin (en az 8 karakter).' : 'Büro Takip\'te kayıtlı e-postanızla girin.'; sf.autocomplete = kayit ? 'new-password' : 'current-password'; } }, 'İlk kez mi giriyorsunuz? Şifre belirleyin');
  const form = el('form', { onsubmit: async (e) => {
    e.preventDefault(); hata.textContent = ''; dugme.disabled = true;
    try {
      const eposta = ep.value.trim().toLowerCase();
      yerel.koy('bt_son_eposta', eposta);
      if (kayit) {
        if (sf.value.length < 8) throw new Error('Şifre en az 8 karakter olmalı.');
        const r = await auth('signup', { email: eposta, password: sf.value });
        if (!r.access_token) {
          hata.textContent = '';
          bilgi.textContent = `${eposta} adresine bir onay e-postası gönderildi. E-postadaki bağlantıya tıklayın (açılan sayfa "bağlanılamıyor" derse önemli değil, onay yine de tamamdır), sonra buraya dönüp şifrenizle giriş yapın.`;
          kayit = false; dugme.textContent = 'Giriş yap'; gec.textContent = 'İlk kez mi giriyorsunuz? Şifre belirleyin';
          return;
        }
      }
      oturumKaydet(await auth('token?grant_type=password', { email: eposta, password: sf.value }));
      await basla();
    } catch (er) { hata.textContent = er.message; } finally { dugme.disabled = false; }
  } }, el('label', { for: 'g-ep' }, 'E-posta', ep), el('label', { for: 'g-sf' }, 'Şifre', sf), hata, dugme);
  k.append(el('div', { class: 'giris' }, el('h1', {}, 'Büro Takip'), bilgi, form, el('p', { class: 'alt-not' }, gec)));
}

// ---------- liste satırı (Todoist/Clio düzeni: tek satır başlık, altında dosya; sağda tarih; dokununca ayrıntı) ----------
const kisaTarih = (g) => { const d = new Date(g + 'T00:00:00Z'); return `${d.getUTCDate()} ${AYLAR[d.getUTCMonth()].slice(0, 3)}`; };
function tarihEtiketi(g) {
  if (!g.sonGun) return ['', ''];
  const f = fark(g.sonGun, bugun());
  if (g.tip === 'hak_dogumu') return f <= 0 ? ['Başvurulabilir', 'yesil'] : [kisaTarih(g.sonGun), ''];
  if (g.tip === 'durusma') return [`${f === 0 ? 'Bugün' : f === 1 ? 'Yarın' : kisaTarih(g.sonGun)}${g.saat ? ` ${g.saat}` : ''}`, f === 0 ? 'mavi' : ''];
  if (f < 0) return [`${-f} gün geçti`, 'kirmizi'];
  if (f === 0) return ['Bugün', 'sari'];
  if (f === 1) return ['Yarın', 'sari'];
  if (f < 7) return [GUN[new Date(g.sonGun + 'T00:00:00Z').getUTCDay()], ''];
  return [kisaTarih(g.sonGun), ''];
}
const kaynakKisa = (g) => { const k = (g.kaynaklar || [])[0]; return k ? k.tur : 'Elle'; };
const bekliyorMu = (g) => VERI.bekleyen?.some((b) => b.is_id === g.id);
function satir(g) {
  const [tarih, renk] = tarihEtiketi(g);
  const durusma = g.tip === 'durusma';
  const bek = bekliyorMu(g);
  const daire = durusma || !g.acik ? el('span', { class: `isaret${durusma ? ' durusma' : ''}`, 'aria-hidden': 'true' }, durusma ? '⚖' : '')
    : el('button', { class: `daire${bek ? ' dolu' : ''}`, type: 'button', 'aria-label': 'Tamamlandı olarak işaretle', onclick: (e) => { e.stopPropagation(); if (!bek) hizliTamamla(g); } }, bek ? '✓' : '');
  const alt = [g.dosya?.ad || null, g.dosya?.muvekkil || null, filtre === 'herkes' && g.sorumlu ? g.sorumlu.replace(/^Av\.\s*/, '').split(' ')[0] : null].filter(Boolean).join(' · ');
  return el('div', { class: `satir${bek ? ' bekliyor' : ''}`, role: 'button', tabindex: '0', onclick: () => ayrinti(g), onkeydown: (e) => { if (e.key === 'Enter') ayrinti(g); } },
    daire,
    el('div', { class: 'orta' },
      el('div', { class: 'baslik' }, g.ne, g.kesin ? el('span', { class: 'rozet kirmizi' }, 'kesin') : null),
      alt ? el('div', { class: 'alt' }, alt) : null),
    el('div', { class: `sag ${renk}` }, bek ? 'işlenecek' : tarih));
}

// ---------- ayrıntı penceresi ----------
function pencereAc(...icerik) {
  const p = $('#pencere'); const perde = $('#perde');
  const kapat = () => { p.classList.add('gizli'); perde.classList.add('gizli'); };
  p.replaceChildren(el('div', { class: 'tutamak', 'aria-hidden': 'true' }), ...icerik.flat().filter(Boolean));
  p.classList.remove('gizli'); perde.classList.remove('gizli'); perde.onclick = kapat;
  p.scrollTop = 0;
  return kapat;
}
function ayrinti(g) {
  const [tarih, renk] = tarihEtiketi(g);
  const bilgi = (ad, deger) => (deger ? el('div', { class: 'bilgi' }, el('div', { class: 'ad' }, ad), el('div', { class: 'deger' }, deger)) : null);
  const kaynak = (g.kaynaklar || []).map((k) => [k.tur, k.tarih, k.baslik, k.alt].filter(Boolean).join(' · ')).join('\n') || 'Elle eklendi';
  const sonGun = g.tip === 'durusma' ? `${uzunTarih(g.sonGun)}${g.saat ? `, saat ${g.saat}` : ''}`
    : g.tip === 'hak_dogumu' ? `${tr(g.sonGun)} tarihinden itibaren başvurulabilir`
    : g.sonGun ? `${uzunTarih(g.sonGun)}${g.neden ? `\n${g.neden}` : ''}` : 'Belgede süre bulunamadı. Bilgisayardaki Büro Takip\'ten girin.';
  const bek = bekliyorMu(g);
  let kapat = null;
  const kapatDugme = el('button', { type: 'button', class: 'ikincil', onclick: () => kapat() }, 'Kapat');
  kapat = pencereAc(
    el('div', { class: `ust-etiket ${renk}` }, g.tip === 'durusma' ? 'Duruşma' : tarih || 'Son gün yok', g.kesin ? ' · KESİN SÜRE' : '', g.kontrol && g.sonGun && g.tip !== 'durusma' ? ' · son gün kontrol edilmeli' : ''),
    el('h3', {}, g.ne),
    bilgi('Dosya', [g.dosya?.ad, g.dosya?.tur].filter(Boolean).join('\n')),
    bilgi('Müvekkil', g.dosya?.muvekkil ? `${g.dosya.muvekkil}${g.bizimRol ? ` (biz ${g.bizimRol.toLocaleLowerCase('tr-TR').replace(/i$/, '')}iz)` : ''}` : null),
    bilgi('Taraflar', g.taraflar ? g.taraflar.split(' · ').join('\n') : null),
    bilgi(g.tip === 'durusma' ? 'Tarih' : 'Son gün', sonGun),
    bilgi('Nereden çıktı', kaynak),
    bilgi('Ne yazıyor', g.aciklama),
    bilgi('Sorumlu', g.sorumlu),
    g.tutar ? bilgi('Tutar', para(g.tutar)) : null,
    g.uyapKanit ? el('p', { class: 'not yesil' }, "UYAP'ta bu işin yapıldığını gösteren bir evrak var. Doğruysa tamamlayın.") : null,
    g.acik && g.tip !== 'durusma' && bek ? el('p', { class: 'not' }, 'Tamamlandı olarak işaretlendi; bilgisayar açılınca işlenecek.') : null,
    el('div', { class: 'dugmeler' }, kapatDugme,
      g.acik && g.tip !== 'durusma' && !bek ? el('button', { type: 'button', onclick: () => tamamlaPenceresi(g) }, 'Tamamlandı') : null));
}
async function tamamlaGonder(g, tarih, not) {
  const r = await rest('tamamlamalar?select=id', { yontem: 'POST', temsil: true, govde: { is_id: g.id, islem_tarihi: tarih, islem_notu: not || null, yapan_eposta: OTURUM.eposta } });
  const kayit = { is_id: g.id, id: r?.[0]?.id ?? null, ne: g.ne };
  VERI.bekleyen = [...(VERI.bekleyen || []).filter((x) => x.is_id !== g.id), kayit]; yerel.koy('bt_veri', VERI);
  yakindaTazele();
  return kayit;
}
// Tamamlanan iş listeden hemen düşer; altta "Geri al" (Mac henüz işlemediyse kayıt silinir)
function tamamlandiBildir(kayit) {
  const b = $('#bildirim');
  b.replaceChildren(el('span', {}, 'Tamamlandı'), el('button', { type: 'button', class: 'geri-al', onclick: async () => {
    b.classList.add('gizli');
    try {
      const silinen = kayit.id ? await rest(`tamamlamalar?id=eq.${kayit.id}&islendi=eq.false&select=id`, { yontem: 'DELETE', temsil: true }) : [];
      if (silinen?.length) { VERI.bekleyen = VERI.bekleyen.filter((x) => x.is_id !== kayit.is_id); yerel.koy('bt_veri', VERI); ciz(true); bildir('Geri alındı'); }
      else bildir('Bilgisayar işi çoktan kapattı. Yeniden açmak için bilgisayardaki Büro Takip\'i kullanın.');
    } catch (e) { bildir(/fetch|network/i.test(e.message) ? 'Bağlantı yok, geri alınamadı.' : e.message); }
  } }, 'Geri al'));
  b.classList.remove('gizli'); clearTimeout(bildir.z); bildir.z = setTimeout(() => b.classList.add('gizli'), 6000);
}
// Daireye dokununca: bugünün tarihiyle hemen tamamla
async function hizliTamamla(g) {
  try { const k = await tamamlaGonder(g, bugun(), null); ciz(true); tamamlandiBildir(k); }
  catch (e) { bildir(/fetch|network/i.test(e.message) ? 'Bağlantı yok, kaydedilemedi.' : e.message === 'giris' ? 'Oturum kapandı, yeniden girin.' : e.message); }
}
function tamamlaPenceresi(g) {
  const tarih = el('input', { type: 'date', id: 't-tarih', value: bugun(), max: bugun() });
  const not = el('textarea', { id: 't-not', rows: 2, placeholder: 'İsteğe bağlı: ne yapıldı?' });
  const hata = el('div', { class: 'hata' });
  let kapat = null;
  kapat = pencereAc(el('h3', {}, 'Tamamlandı'), el('p', { class: 'not' }, g.ne),
    el('label', { for: 't-tarih' }, 'Yapıldığı gün', tarih), el('label', { for: 't-not' }, 'Not', not), hata,
    el('div', { class: 'dugmeler' }, el('button', { class: 'ikincil', type: 'button', onclick: () => kapat() }, 'Vazgeç'),
      el('button', { type: 'button', onclick: async (e) => {
        const d = e.currentTarget; d.disabled = true;
        try { const k = await tamamlaGonder(g, tarih.value || bugun(), not.value); kapat(); ciz(true); tamamlandiBildir(k); }
        catch (er) { d.disabled = false; hata.textContent = /fetch|network/i.test(er.message) ? 'Bağlantı yok; sonra tekrar deneyin.' : er.message === 'giris' ? 'Oturum kapandı, yeniden girin.' : er.message; }
      } }, 'Kaydet')));
}
// Bir şey değiştirince kısa aralıklarla tazele (Mac'in işlemesi ~15 sn)
function yakindaTazele() { for (const s of [10, 25, 45, 90]) setTimeout(() => tazele(), s * 1000); }

// ---------- kilit ekranı bildirimleri ----------
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const anaEkranda = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushVar = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let BILDIRIM = yerel.al('bt_bildirim', null);   // 'acik' | 'kapali' (soruldu, istemedi)
function anahtarDiz(b64) { const p = '='.repeat((4 - (b64.length % 4)) % 4); const r = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); }
async function bildirimAc() {
  try {
    const izin = await Notification.requestPermission();
    if (izin !== 'granted') { bildir('Bildirime izin verilmedi. Ayarlar → Büro Takip → Bildirimler\'den açabilirsiniz.'); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: anahtarDiz(BT.vapid) });
    const j = sub.toJSON();
    try { await rest('push_abonelikleri', { yontem: 'POST', govde: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, cihaz: (IOS ? 'iPhone' : navigator.platform || '').slice(0, 40), eposta: OTURUM.eposta } }); }
    catch (e) { if (!/duplicate|409|unique/i.test(e.message)) throw e; }
    BILDIRIM = 'acik'; yerel.koy('bt_bildirim', BILDIRIM);
    reg.showNotification('Büro Takip', { body: 'Bildirimler açık. Her sabah 08:30\'da bugünün, akşam 18:00\'de yarının son günleri gelecek.', icon: 'ikon-180.png' });
    ciz(true);
  } catch (e) { bildir(`Bildirim açılamadı: ${e.message}`); }
}
function bildirimKarti() {
  if (BILDIRIM === 'acik' || BILDIRIM === 'kapali') return null;
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return null;
  if (IOS && !anaEkranda()) return el('div', { class: 'bildirim-kart' }, el('div', {}, el('b', {}, 'Son günler kilit ekranına gelsin'), el('div', { class: 'alt' }, 'Önce Safari\'de Paylaş → "Ana Ekrana Ekle" deyin, sonra uygulamayı ana ekrandan açın.')));
  if (!pushVar()) return null;
  return el('div', { class: 'bildirim-kart' },
    el('div', {}, el('b', {}, 'Son günler kilit ekranına gelsin'), el('div', { class: 'alt' }, 'Her sabah 08:30 bugünün, akşam 18:00 yarının işleri. Bilgisayar kapalıyken de.')),
    el('div', { class: 'kart-dugme' }, el('button', { type: 'button', onclick: bildirimAc }, 'Aç'),
      el('button', { type: 'button', class: 'ikincil', onclick: () => { BILDIRIM = 'kapali'; yerel.koy('bt_bildirim', BILDIRIM); ciz(true); } }, 'Şimdi değil')));
}

// ---------- ekranlar ----------
const gunEkle = (g, n) => ekle(g, n);
function ciz(yerindeKal = false) {
  const y = window.scrollY;
  const k = $('#uygulama'); k.innerHTML = '';
  const b = bugun();
  const benim = (g) => filtre === 'herkes' || !BEN_AD || !g.sorumlu || g.sorumlu === BEN_AD;
  const acik = (VERI.isler || []).filter((g) => g.acik && benim(g) && !bekliyorMu(g));
  const is = acik.filter((g) => g.tip !== 'durusma');
  const durusmalar = acik.filter((g) => g.tip === 'durusma' && g.sonGun >= b).sort((x, z) => `${x.sonGun} ${x.saat || ''}`.localeCompare(`${z.sonGun} ${z.saat || ''}`));
  const geciken = is.filter((g) => g.sonGun && g.sonGun < b && g.tip !== 'hak_dogumu').sort((x, z) => z.sonGun.localeCompare(x.sonGun));
  const kap = el('div', { class: 'kap' });
  const koy = (...x) => kap.append(...x.flat(Infinity).filter((v) => v != null && v !== false));
  const bolum = (baslik, liste, { renk = '', sinir = 0, bos } = {}) => {
    if (!liste.length && !bos) return null;
    const kutu = el('div', { class: 'liste' }, liste.length ? (sinir ? liste.slice(0, sinir) : liste).map(satir) : el('div', { class: 'bos' }, bos));
    if (sinir && liste.length > sinir) kutu.append(el('button', { class: 'devam', type: 'button', onclick: (e) => e.currentTarget.replaceWith(...liste.slice(sinir).map(satir)) }, `${liste.length - sinir} tane daha`));
    return [el('h2', { class: renk }, baslik, el('span', { class: 'say' }, liste.length)), kutu];
  };
  const baslik = { bugun: 'Bugün', durusma: 'Duruşmalar', tumu: 'Tüm işler' }[SEKME];
  koy(el('header', { class: 'ust' }, el('div', {}, el('h1', {}, baslik), el('div', { class: 'tarih' }, uzunTarih(b))),
    BEN_AD ? el('button', { class: 'kim', type: 'button', onclick: () => { filtre = filtre === 'herkes' ? 'benim' : 'herkes'; yerel.koy('bt_filtre', filtre); ciz(); } }, filtre === 'herkes' ? 'Bütün büro ▾' : 'Benim işlerim ▾') : null));

  if (SEKME === 'bugun') {
    koy(bildirimKarti());
    const yarinG = gunEkle(b, 1);
    const bugunIs = is.filter((g) => g.sonGun === b || (g.tip === 'hak_dogumu' && g.sonGun && g.sonGun <= b));
    const yarin = is.filter((g) => g.sonGun === yarinG && g.tip !== 'hak_dogumu');
    const hafta = is.filter((g) => g.sonGun > yarinG && g.sonGun <= gunEkle(b, 7) && g.tip !== 'hak_dogumu').sort((x, z) => x.sonGun.localeCompare(z.sonGun));
    const bugunDur = durusmalar.filter((g) => g.sonGun === b);
    const sonGunsuz = is.filter((g) => !g.sonGun).length;
    koy(bolum('Gecikmiş', geciken, { renk: 'kirmizi', sinir: 5 }),
      bolum('Bugün', [...bugunDur, ...bugunIs], { bos: 'Bugün son günü olan iş yok.' }),
      bolum('Yarın', yarin),
      bolum('Bu hafta', hafta),
      sonGunsuz ? el('button', { class: 'bilgi-satir', type: 'button', onclick: () => { SEKME = 'tumu'; ARAMA = ''; yerel.koy('bt_sekme', SEKME); ciz(); window.scrollTo(0, 0); } }, `${sonGunsuz} işin son günü belli değil — Tüm işler'de →`) : null);
  } else if (SEKME === 'durusma') {
    let gun = null; let kutu = null;
    for (const g of durusmalar.filter((x) => x.sonGun <= gunEkle(b, 60))) {
      if (g.sonGun !== gun) { gun = g.sonGun; const f = fark(gun, b); koy(el('h2', { class: f === 0 ? 'mavi' : '' }, f === 0 ? 'Bugün' : f === 1 ? 'Yarın' : uzunTarih(gun))); kutu = el('div', { class: 'liste' }); koy(kutu); }
      kutu.append(satir(g));
    }
    if (!durusmalar.length) koy(el('div', { class: 'liste' }, el('div', { class: 'bos' }, 'Önümüzdeki 60 günde duruşma yok.')));
  } else {
    const ara = el('input', { type: 'search', class: 'ara', placeholder: 'Ara: mahkeme, esas no, müvekkil, iş', value: ARAMA, oninput: (e) => { ARAMA = e.target.value; clearTimeout(ciz.z); ciz.z = setTimeout(() => { ciz(true); const a = $('.ara'); a.focus(); a.setSelectionRange(a.value.length, a.value.length); }, 250); } });
    koy(ara);
    const q = ARAMA.toLocaleLowerCase('tr-TR').trim();
    const uyan = (g) => !q || [g.ne, g.dosya?.ad, g.dosya?.muvekkil, kaynakKisa(g), g.sorumlu, g.aciklama].join(' ').toLocaleLowerCase('tr-TR').includes(q);
    // Clio'daki gibi: işler dosyasının altında
    const gruplar = new Map();
    for (const g of is.filter(uyan).sort((x, z) => String(x.sonGun || '9').localeCompare(String(z.sonGun || '9')))) {
      const ad = g.dosya?.ad || 'Dosyası belli olmayan'; if (!gruplar.has(ad)) gruplar.set(ad, []); gruplar.get(ad).push(g);
    }
    if (!gruplar.size) koy(el('div', { class: 'liste' }, el('div', { class: 'bos' }, 'Sonuç yok.')));
    for (const [ad, liste] of [...gruplar].sort((x, z) => (x[0] === 'Dosyası belli olmayan') - (z[0] === 'Dosyası belli olmayan'))) {
      const muv = liste.find((g) => g.dosya?.muvekkil)?.dosya.muvekkil;
      koy(el('h2', { class: 'dosya-baslik' }, el('span', {}, ad, muv ? el('span', { class: 'muv' }, muv) : null), el('span', { class: 'say' }, liste.length)),
        el('div', { class: 'liste' }, liste.map((g) => { const s = satir(g); if (g.dosya?.ad) s.querySelector('.alt')?.remove(); return s; })));
    }
  }

  // Alt bilgi: son güncelleme + hesap bazında son tarama
  const ds = VERI.durum || {};
  let tarama = []; try { tarama = JSON.parse(ds.tarama?.deger || '[]'); } catch { /* yok */ }
  const ad = (h) => { const x = String(h).trim().split(/\s+/)[0] || h; return x.charAt(0).toLocaleUpperCase('tr-TR') + x.slice(1).toLocaleLowerCase('tr-TR'); };
  const eski = (z) => fark(bugun(), new Date(z).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' })) >= 2;
  koy(el('details', { class: 'alt-bilgi' }, el('summary', {}, `Son güncelleme: ${zaman(ds.son_senk?.zaman)}`),
    tarama.map((t) => { const z = t.sonTarama.replace(' ', 'T') + 'Z'; return el('div', { class: 'satir2' }, el('span', {}, `${t.modul.toUpperCase()} · ${ad(t.hesap)}`), el('span', { class: eski(z) ? 'kotu' : '' }, zaman(z))); }),
    ['uyap', 'uets', 'kep'].filter((m) => !tarama.some((t) => t.modul === m)).map((m) => el('div', { class: 'satir2' }, el('span', {}, m.toUpperCase()), el('span', { class: 'kotu' }, 'bağlı değil / hiç taranmadı'))),
    pushVar() && BILDIRIM !== 'acik' ? el('div', { class: 'satir2' }, el('span', {}, 'Kilit ekranı bildirimleri kapalı'), el('a', { href: '#', onclick: (e) => { e.preventDefault(); bildirimAc(); } }, 'Aç')) : BILDIRIM === 'acik' ? el('div', { class: 'satir2' }, el('span', {}, 'Bildirimler açık (08:30 / 18:00)'), el('span', {}, '')) : null,
    el('div', { class: 'satir2' }, el('span', {}, OTURUM?.eposta || ''), el('a', { href: '#', onclick: (e) => { e.preventDefault(); cikis(); giris(); } }, 'Çıkış'))));
  k.append(kap);
  k.append(el('nav', { class: 'sekmeler' }, [['bugun', 'Bugün', geciken.length], ['durusma', 'Duruşmalar', 0], ['tumu', 'Tüm işler', 0]].map(([s, a, n]) =>
    el('button', { type: 'button', class: s === SEKME ? 'aktif' : null, onclick: () => { SEKME = s; yerel.koy('bt_sekme', s); ciz(); window.scrollTo(0, 0); } }, a, n ? el('span', { class: 'rozet-say' }, n) : null))));
  if (yerindeKal) window.scrollTo(0, y);
}

async function basla() {
  if (!OTURUM) return giris();
  try { await yukle(); ciz(); }
  catch (e) {
    if (e.message === 'giris') return giris('Oturum süresi doldu, yeniden girin.');
    if (e.message === 'baglanti' && VERI) { ciz(); return; }
    $('#uygulama').replaceChildren(el('div', { class: 'giris' }, el('h1', {}, 'Büro Takip'), el('p', { class: 'hata' }, /fetch|network|baglanti/i.test(e.message) ? 'İnternet bağlantısı yok.' : e.message), el('button', { type: 'button', onclick: basla }, 'Tekrar dene')));
  }
}
// Açıkken 1 dakikada bir, uygulamaya geri dönünce hemen tazele
async function tazele() {
  if (!OTURUM || document.hidden || !$('#pencere').classList.contains('gizli') || !VERI) return;
  const once = JSON.stringify([VERI.isler, VERI.bekleyen]);
  try { await yukle(); } catch { return; }
  if (JSON.stringify([VERI.isler, VERI.bekleyen]) !== once) { if ($('#pencere').classList.contains('gizli') && document.activeElement?.tagName !== 'INPUT') ciz(true); }
}
setInterval(tazele, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tazele(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
basla();
