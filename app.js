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
    try { oturumKaydet(await auth('token?grant_type=refresh_token', { refresh_token: OTURUM.yenile })); }
    catch (e) { if (!navigator.onLine || /fetch|network|load/i.test(e.message)) throw new Error('baglanti'); cikis(); throw new Error('giris'); }
  }
  return OTURUM.erisim;
}
function cikis() { OTURUM = null; yerel.sil('bt_oturum'); yerel.sil('bt_veri'); }
async function rest(yol, { yontem = 'GET', govde } = {}) {
  const t = await token();
  const r = await fetch(`${BT.url}/rest/v1/${yol}`, { method: yontem, headers: { apikey: BT.anahtar, authorization: `Bearer ${t}`, 'content-type': 'application/json', prefer: 'return=minimal' }, body: govde ? JSON.stringify(govde) : undefined });
  if (r.status === 401) { cikis(); throw new Error('giris'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `Hata ${r.status}`);
  return r.status === 204 || r.status === 201 ? null : r.json();
}

// ---------- veri ----------
let VERI = yerel.al('bt_veri');   // { isler, bekleyen, durum, zaman }
async function yukle() {
  try {
    const [isler, bekleyen, durum, ben] = await Promise.all([
      rest('isler?select=veri&order=son_gun.asc.nullslast'),
      rest('tamamlamalar?select=is_id,zaman,yapan_eposta&islendi=eq.false'),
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
let SEKME = yerel.al('bt_sekme', 'bugun');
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

function etiket(g) {
  if (g.tip === 'durusma') return [g.sonGun === bugun() ? 'BUGÜN DURUŞMA' : 'DURUŞMA', 'mavi'];
  if (!g.sonGun) return ['SON GÜN BELİRSİZ', 'sari'];
  const f = fark(g.sonGun, bugun());
  if (g.tip === 'hak_dogumu') return f <= 0 ? ['BAŞVURULABİLİR', 'yesil'] : [`${f} GÜN SONRA BAŞVURULABİLİR`, ''];
  if (f < 0) return [`${-f} GÜN GECİKTİ`, 'kirmizi'];
  if (f === 0) return ['BUGÜN SON GÜN', 'sari'];
  if (f === 1) return ['YARIN SON GÜN', 'sari'];
  return [`${f} GÜN KALDI`, ''];
}
function kaynakYazi(g) {
  const k = (g.kaynaklar || [])[0];
  if (!k) return 'Elle eklendi';
  return [k.tur, k.tarih, k.baslik, k.alt].filter(Boolean).join(' · ') + ((g.kaynaklar || []).length > 1 ? ` (+${g.kaynaklar.length - 1} belge daha)` : '');
}
function durusmaKarti(g) {
  const d = new Date(g.sonGun + 'T00:00:00Z'); const f = fark(g.sonGun, bugun());
  return el('div', { class: 'is' }, el('div', { class: 'bas' },
    el('div', { class: `gun${f === 0 ? ' bugun' : ''}` }, el('b', {}, d.getUTCDate()), el('small', {}, f === 0 ? 'Bugün' : f === 1 ? 'Yarın' : GUN[d.getUTCDay()].slice(0, 3))),
    el('div', { class: 'ne' }, [g.saat, g.dosya?.ad || g.ne].filter(Boolean).join(' · '),
      el('div', { class: 'alt-satir' }, [g.dosya?.muvekkil, g.ne !== 'Duruşma' && g.ne !== 'Duruşmaya katıl' ? g.ne : null, filtre === 'herkes' ? g.sorumlu : null].filter(Boolean).join(' · ')),
      g.aciklama ? el('details', {}, el('summary', {}, 'Ayrıntı'), el('p', {}, g.aciklama)) : null)));
}
function isKarti(g, { tamamla = true } = {}) {
  const [et, sinif] = etiket(g);
  const bekliyor = VERI.bekleyen?.some((b) => b.is_id === g.id);
  const satirlar = el('dl', { class: 'satirlar' },
    g.dosya?.ad || g.dosya?.muvekkil ? [el('dt', {}, 'Dosya'), el('dd', {}, [g.dosya.ad, g.dosya.muvekkil].filter(Boolean).join(' — '))] : null,
    [el('dt', {}, 'Nereden'), el('dd', {}, kaynakYazi(g))],
    g.tip === 'hak_dogumu' ? [el('dt', {}, 'Tarih'), el('dd', {}, `${tr(g.sonGun)} tarihinden itibaren başvurulabilir${g.neden && !/başvuru/.test(g.neden) ? ` — ${g.neden}` : ''}`)] :
    g.tip !== 'durusma' ? [el('dt', {}, 'Son gün'), el('dd', {}, g.sonGun ? `${tr(g.sonGun)}${g.neden ? ` — ${g.neden}` : ''}` : 'Belgede süre bulunamadı — kontrol edin')] : [el('dt', {}, 'Gün'), el('dd', {}, `${tr(g.sonGun)}${g.saat ? ` saat ${g.saat}` : ''}`)],
    g.tutar ? [el('dt', {}, 'Tutar'), el('dd', {}, para(g.tutar))] : null,
    g.sorumlu ? [el('dt', {}, 'Sorumlu'), el('dd', {}, g.sorumlu)] : null);
  const detay = g.aciklama || (g.kaynaklar || []).length > 1 ? el('details', {}, el('summary', {}, 'Ayrıntı'),
    g.aciklama ? el('p', {}, g.aciklama) : null,
    (g.kaynaklar || []).length > 1 ? el('p', {}, g.kaynaklar.map((k) => `• ${[k.tur, k.tarih, k.baslik].filter(Boolean).join(' · ')}`).join('\n')) : null) : null;
  return el('div', { class: `is${bekliyor ? ' bekliyor' : ''}` },
    el('div', { class: 'etiket ' + sinif }, et,
      g.kesin ? el('span', { class: 'ek kirmizi' }, 'KESİN SÜRE') : null,
      g.kontrol && g.sonGun && g.tip !== 'durusma' ? el('span', { class: 'ek sari' }, 'son gün kontrol edilmeli') : null,
      g.uyapKanit ? el('span', { class: 'ek yesil' }, "UYAP'ta yapılmış görünüyor") : null,
      g.durum && !['yapilacak', 'tamamlandi'].includes(g.durum) && g.durumAdi ? el('span', { class: 'ek sari' }, g.durumAdi) : null),
    el('div', { class: 'ne' }, g.ne),
    satirlar, detay,
    bekliyor ? el('div', { class: 'dugmeler' }, el('span', { class: 'ek yesil' }, 'Tamamlandı olarak işaretlendi — bilgisayar açılınca işlenecek'))
      : tamamla && g.acik ? el('div', { class: 'dugmeler' }, el('button', { class: 'ikincil kucuk', type: 'button', onclick: () => tamamlaPenceresi(g) }, 'Tamamlandı')) : null);
}
function tamamlaPenceresi(g) {
  const p = $('#pencere'); const perde = $('#perde');
  const kapat = () => { p.classList.add('gizli'); perde.classList.add('gizli'); };
  const tarih = el('input', { type: 'date', id: 't-tarih', value: bugun(), max: bugun() });
  const not = el('textarea', { id: 't-not', rows: 2, placeholder: 'Ne yapıldı? (ör. dilekçe UYAP\'tan gönderildi)' });
  const hata = el('div', { class: 'hata' });
  p.replaceChildren(el('h3', {}, 'İş tamamlandı mı?'), el('p', {}, g.ne),
    el('label', { for: 't-tarih' }, 'Yapıldığı gün', tarih), el('label', { for: 't-not' }, 'Not (isteğe bağlı)', not), hata,
    el('div', { class: 'dugmeler' }, el('button', { class: 'ikincil', type: 'button', onclick: kapat }, 'Vazgeç'),
      el('button', { type: 'button', onclick: async (e) => {
        e.currentTarget.disabled = true;
        try {
          await rest('tamamlamalar', { yontem: 'POST', govde: { is_id: g.id, islem_tarihi: tarih.value, islem_notu: not.value || null, yapan_eposta: OTURUM.eposta } });
          VERI.bekleyen = [...(VERI.bekleyen || []), { is_id: g.id }]; yerel.koy('bt_veri', VERI);
          kapat(); bildir('Kaydedildi'); ciz();
        } catch (er) { e.currentTarget.disabled = false; hata.textContent = er.message === 'giris' ? 'Oturum kapandı, yeniden girin.' : /fetch|network/i.test(er.message) ? 'Bağlantı yok; bağlantı gelince tekrar deneyin.' : er.message; }
      } }, 'Tamamlandı')));
  p.classList.remove('gizli'); perde.classList.remove('gizli'); perde.onclick = kapat;
}

function ciz() {
  const k = $('#uygulama'); k.innerHTML = '';
  const b = bugun();
  const benim = (g) => filtre === 'herkes' || !BEN_AD || !g.sorumlu || g.sorumlu === BEN_AD;
  const acik = (VERI.isler || []).filter((g) => g.acik && benim(g));
  const isMi = (g) => g.tip !== 'durusma';
  const geciken = acik.filter((g) => isMi(g) && g.sonGun && g.sonGun < b && g.tip !== 'hak_dogumu').sort((x, y) => y.sonGun.localeCompare(x.sonGun));
  const hafta = acik.filter((g) => isMi(g) && g.sonGun && g.sonGun >= b && g.sonGun <= ekle(b, 7));
  const hak = acik.filter((g) => g.tip === 'hak_dogumu' && g.sonGun && g.sonGun <= b);
  const belirsiz = acik.filter((g) => isMi(g) && !g.sonGun);
  const durusma = acik.filter((g) => !isMi(g) && g.sonGun >= b).sort((x, y) => `${x.sonGun} ${x.saat || ''}`.localeCompare(`${y.sonGun} ${y.saat || ''}`));
  const haftaDurusma = durusma.filter((g) => g.sonGun <= ekle(b, 7));
  const kap = el('div', { class: 'kap' });
  const kapEkle = kap.append.bind(kap); kap.append = (...x) => kapEkle(...x.flat(Infinity).filter((y) => y != null && y !== false));
  const git = (id) => $(`#${id}`)?.scrollIntoView({ behavior: 'smooth' });
  kap.append(el('div', { class: 'ust' }, el('h1', {}, { bugun: 'Bugün', takvim: 'Takvim', tumu: 'Tüm işler' }[SEKME]), el('span', { class: 'tarih' }, uzunTarih(b))),
    BEN_AD ? el('div', { class: 'secim' }, [['benim', 'Benim işlerim'], ['herkes', 'Bütün büro']].map(([f, a]) => el('button', { type: 'button', class: f === filtre ? 'aktif' : null, onclick: () => { filtre = f; yerel.koy('bt_filtre', f); ciz(); } }, a))) : null);

  if (SEKME === 'bugun') {
    kap.append(el('div', { class: 'cipler' },
      geciken.length ? el('button', { class: 'cip kirmizi', type: 'button', onclick: () => git('b-gec') }, `${geciken.length} gecikmiş`) : null,
      el('button', { class: 'cip', type: 'button', onclick: () => git('b-haf') }, `${hafta.length + hak.length} iş bu hafta`),
      el('button', { class: 'cip mavi', type: 'button', onclick: () => git('b-dur') }, `${haftaDurusma.length} duruşma bu hafta`),
      belirsiz.length ? el('button', { class: 'cip sari', type: 'button', onclick: () => git('b-bel') }, `${belirsiz.length} iş son günsüz`) : null));
    const bolum = (id, baslik, liste, bos, { sinir = 0, alt } = {}) => {
      const gos = sinir ? liste.slice(0, sinir) : liste;
      const kutu = el('div', { class: 'kutu' }, gos.length ? gos.map((g) => isKarti(g)) : el('div', { class: 'bos' }, bos));
      if (sinir && liste.length > sinir) kutu.append(el('button', { class: 'devam', type: 'button', onclick: (e) => { e.currentTarget.replaceWith(...liste.slice(sinir).map((g) => isKarti(g))); } }, `${liste.length - sinir} tane daha göster`));
      return [el('h2', { id }, baslik, el('small', {}, liste.length)), alt ? el('p', { class: 'grup' }, alt) : null, kutu];
    };
    if (geciken.length) kap.append(bolum('b-gec', 'Gecikmiş işler', geciken, '', { sinir: 5, alt: 'Yapıldıysa "Tamamlandı"ya basın; kendiliğinden kapanmaz.' }));
    kap.append(bolum('b-haf', 'Bu hafta yapılacaklar', [...hak, ...hafta.sort((x, y) => x.sonGun.localeCompare(y.sonGun))], 'Bu hafta son günü olan iş yok.'));
    kap.append(el('h2', { id: 'b-dur' }, 'Bu haftanın duruşmaları', el('small', {}, haftaDurusma.length)),
      el('div', { class: 'kutu' }, haftaDurusma.length ? haftaDurusma.map(durusmaKarti) : el('div', { class: 'bos' }, 'Bu hafta duruşma yok.')));
    if (belirsiz.length) kap.append(bolum('b-bel', 'Son günü belli olmayan işler', belirsiz, '', { sinir: 3, alt: 'Belgede süre bulunamadı. Bilgisayardaki Büro Takip\'ten son günü girin ya da gereksizse kapatın.' }));
  } else if (SEKME === 'takvim') {
    const ileri = acik.filter((g) => g.sonGun && g.sonGun >= b && g.sonGun <= ekle(b, 60)).sort((x, y) => `${x.sonGun} ${x.saat || '99'}`.localeCompare(`${y.sonGun} ${y.saat || '99'}`));
    let gun = null; let kutu = null;
    for (const g of ileri) {
      if (g.sonGun !== gun) { gun = g.sonGun; const f = fark(gun, b); kap.append(el('div', { class: 'grup' }, f === 0 ? `Bugün · ${uzunTarih(gun)}` : f === 1 ? `Yarın · ${uzunTarih(gun)}` : uzunTarih(gun))); kutu = el('div', { class: 'kutu' }); kap.append(kutu); }
      kutu.append(g.tip === 'durusma' ? durusmaKarti(g) : isKarti(g));
    }
    if (!ileri.length) kap.append(el('div', { class: 'kutu' }, el('div', { class: 'bos' }, 'Önümüzdeki 60 günde kayıt yok.')));
  } else {
    const ara = el('input', { type: 'search', class: 'ara', placeholder: 'Ara: mahkeme, esas no, müvekkil, iş…', value: ARAMA, oninput: (e) => { ARAMA = e.target.value; clearTimeout(ciz.z); ciz.z = setTimeout(() => { ciz(); const a = $('.ara'); a.focus(); a.setSelectionRange(a.value.length, a.value.length); }, 250); } });
    kap.append(ara);
    const q = ARAMA.toLocaleLowerCase('tr-TR').trim();
    const uyan = (g) => !q || [g.ne, g.dosya?.ad, g.dosya?.muvekkil, kaynakYazi(g), g.sorumlu].join(' ').toLocaleLowerCase('tr-TR').includes(q);
    const liste = (VERI.isler || []).filter((g) => uyan(g) && benim(g)).sort((x, y) => (y.acik - x.acik) || String(x.sonGun || '9').localeCompare(String(y.sonGun || '9')));
    const ac = liste.filter((g) => g.acik); const kp = liste.filter((g) => !g.acik);
    kap.append(el('h2', {}, 'Açık', el('small', {}, ac.length)), el('div', { class: 'kutu' }, ac.slice(0, 150).map((g) => isKarti(g, { tamamla: g.tip !== 'durusma' })), !ac.length ? el('div', { class: 'bos' }, 'Sonuç yok.') : null));
    if (kp.length) kap.append(el('h2', {}, 'Son 3 haftada kapananlar', el('small', {}, kp.length)), el('div', { class: 'kutu' }, kp.slice(0, 60).map((g) => isKarti(g, { tamamla: false }))));
  }

  // Alt bilgi: son eşitleme ve hesap bazında son tarama
  const ds = VERI.durum || {};
  let tarama = []; try { tarama = JSON.parse(ds.tarama?.deger || '[]'); } catch { /* yok */ }
  const ad = (h) => { const x = String(h).trim().split(/\s+/)[0] || h; return x.charAt(0).toLocaleUpperCase('tr-TR') + x.slice(1).toLocaleLowerCase('tr-TR'); };
  kap.append(el('div', { class: 'alt-bilgi' },
    el('div', { class: 'satir' }, el('span', {}, 'Bilgisayardan son güncelleme'), el('span', { class: ds.son_senk && Date.now() - Date.parse(ds.son_senk.zaman) > 3 * 3600e3 ? 'kotu' : '' }, zaman(ds.son_senk?.zaman))),
    tarama.map((t) => el('div', { class: 'satir' }, el('span', {}, `${t.modul.toUpperCase()} · ${ad(t.hesap)}`), el('span', { class: fark(bugun(), new Date(t.sonTarama.replace(' ', 'T') + 'Z').toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' })) >= 2 ? 'kotu' : '' }, zaman(t.sonTarama.replace(' ', 'T') + 'Z')))),
    el('div', { class: 'satir' }, el('span', {}, OTURUM?.eposta || ''), el('a', { href: '#', onclick: (e) => { e.preventDefault(); cikis(); giris(); } }, 'Çıkış'))));
  k.append(kap);
  k.append(el('nav', { class: 'sekmeler' }, [['bugun', 'Bugün'], ['takvim', 'Takvim'], ['tumu', 'Tüm işler']].map(([s, a]) =>
    el('button', { type: 'button', class: s === SEKME ? 'aktif' : null, onclick: () => { SEKME = s; yerel.koy('bt_sekme', s); ciz(); window.scrollTo(0, 0); } }, a))));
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
  if (JSON.stringify([VERI.isler, VERI.bekleyen]) !== once) { const y = window.scrollY; const acik = [...document.querySelectorAll('details[open]')].length; if (!acik && document.activeElement?.tagName !== 'INPUT') { ciz(); window.scrollTo(0, y); } }
}
setInterval(tazele, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tazele(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
basla();
