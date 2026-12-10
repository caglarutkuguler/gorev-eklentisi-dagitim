/* Görev Eklentisi (web) — arayüz köprüsü. Windows eklentisinde app.js, C# tarafına WebView2 iletileriyle bağlanır
   (UI/WebKoprusu.cs); burada aynı komutlar tarayıcıda, Microsoft Graph üzerinden posta kutusuna karşı çalışır.
   app.js değişmeden kullanılır: window.GorevKoprusu tanımlıysa köprü olarak onu alır. */
(function (kok) {
  'use strict';
  const C = kok.GorevCekirdek, G = kok.GorevGraph, F = kok.GorevFormlar, D = kok.GorevDil, T = D.T;
  const SURUM = (kok.GorevYapilandirma && kok.GorevYapilandirma.surum) || '0.0.0';
  const dinleyiciler = [];
  const yay = (olay, veri) => { for (const d of dinleyiciler) try { d(olay, veri); } catch (e) { console.error(e); } };
  const gunluk = { bilgi: m => console.info('[görev]', m), uyari: m => console.warn('[görev]', m), hata: (m, e) => console.error('[görev]', m, e || '') };
  const el = (etiket, oz, ...cocuklar) => { const e = document.createElement(etiket); for (const k in oz || {}) { if (k === 'class') e.className = oz[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), oz[k]); else e.setAttribute(k, oz[k]); } e.append(...cocuklar.filter(c => c != null)); return e; };

  let servis = null, ben = null, office = false, posta = null;
  const hk = () => C.norm(ben.eposta);
  const paket = g => g ? Object.assign({}, g, { hk: hk(), benEposta: ben.eposta }) : null;

  // ------------------------------------------------------------------ açılış perdesi ve durum çubuğu
  const perde = el('div', { id: 'webPerde', class: 'web-perde' });
  function perdeGoster(baslik, metin, ...ekler) {
    perde.replaceChildren(el('div', { class: 'web-perde-kutu' }, el('img', { src: 'ncu-logo.png', alt: '', class: 'web-perde-logo' }), el('h1', null, baslik), ...String(metin || '').split('\n').map(p => el('p', null, p)), ...ekler.filter(Boolean)));
    if (!perde.isConnected) document.body.append(perde);
  }
  const perdeKaldir = () => perde.remove();

  const durumKutusu = el('span', { class: 'web-durum', 'aria-live': 'polite' });
  function durum(metin, hata) { durumKutusu.textContent = metin || ''; durumKutusu.classList.toggle('hata', !!hata); }

  function cubukKur() {
    const cubuk = el('div', { class: 'web-cubuk' }, durumKutusu,
      el('span', { class: 'web-hesap', title: T('Görevlerin tutulduğu posta kutusu') }, ben.eposta),
      office ? el('a', { href: new URL('index.html', location.href).href, target: '_blank', rel: 'noopener', class: 'web-baglanti', title: T('Kanban, Gantt ve yük görünümleri için geniş pencere') }, T('Tarayıcıda aç ↗')) : null,
      !office && G.oturumKapat && !kok.__gorevDeneme ? el('button', { type: 'button', class: 'web-baglanti', onclick: () => G.oturumKapat() }, T('Çıkış')) : null);
    (document.querySelector('.alt-imza') || document.body).append(cubuk); // alt bilgi satırının sağında
    document.body.classList.add('web', office ? 'web-office' : 'web-tarayici');
  }

  // ------------------------------------------------------------------ başlatma
  async function baslat() {
    perdeGoster(T('Görevler'), T('Yükleniyor…'));
    const deneme = kok.__gorevDeneme; // otomatik testler: oturum ve Graph yerine sahte posta
    if (deneme) { ben = deneme.ben; posta = deneme.posta; office = !!deneme.office; }
    else {
      let r;
      try { r = await G.oturumBaslat(); }
      catch (e) {
        if (e.kod === 'yapilandirma') perdeGoster(T('Kurulum tamamlanmadı'), T('Eklentinin Microsoft hesabıyla çalışabilmesi için uygulama kaydı kimliği henüz tanımlanmamış.\nYönetici: KURULUM belgesindeki "Uygulama kaydı" adımı.'));
        else if (e.kod === 'naa-yok') perdeGoster(T('Bu Outlook sürümünde açılamıyor'), e.message, el('a', { class: 'web-dugme', href: new URL('index.html', location.href).href, target: '_blank', rel: 'noopener' }, T('Görevleri tarayıcıda aç')));
        else perdeGoster(T('Oturum başlatılamadı'), e.message, el('button', { class: 'web-dugme', onclick: () => location.reload() }, T('Yeniden dene')));
        return new Promise(() => { });
      }
      office = r.office;
      // Dil henüz seçilmemişse Outlook'un arayüz dili esas alınır (farklıysa sayfa o dille yeniden açılır).
      if (office && D.officeDiliniUygula(kok.Office.context && kok.Office.context.displayLanguage)) { location.reload(); return new Promise(() => { }); }
      if (!r.oturumVar) {
        perdeGoster(T('Görev Eklentisi'), T('Görevler posta kutusunda tutulur. Devam etmek için görevlerin gönderilip alınacağı Microsoft 365 / Outlook.com hesabıyla oturum açılır.'),
          el('button', { class: 'web-dugme', onclick: () => G.oturumAc() }, T('Microsoft hesabıyla oturum aç')),
          el('p', { class: 'web-kucuk' }, T('Outlook içinde kullanmak için eklenti dosyası indirme sayfasından alınır. İstenen izinler: profil, e-postaları okuma/taşıma, e-posta gönderme, kişi önerileri. Veriler yalnızca bu tarayıcıda ve posta kutusunda durur; başka bir sunucuya gönderilmez.')),
          dilSecici());
        return new Promise(() => { });
      }
      try { ben = await G.ben(); }
      catch (e) {
        // Posta kutusu Microsoft'ta olmayan hesaplarda (ör. kendi adresiyle açılmış kişisel Microsoft hesabı, IMAP/Gmail kutusu) Graph yanıt veremez.
        const kim = G.hesapAdi && G.hesapAdi();
        const kutuYok = e.kutuYok || [404, 502, 503, 504].includes(e.durum) || /MailboxNotEnabledForRESTAPI|UnknownError|ResourceNotFound/.test(e.kod || '');
        if (kutuYok)
          perdeGoster(T('Bu hesabın posta kutusuna ulaşılamadı'),
            (kim ? T('{0} hesabıyla oturum açıldı, ancak bu hesabın Microsoft 365 / Outlook.com posta kutusu bulunamadı ({1}).', kim, e.message) : T('Oturum açıldı, ancak bu hesabın Microsoft 365 / Outlook.com posta kutusu bulunamadı ({0}).', e.message)) + '\n' +
            T('Web eklentisi yalnızca postası Microsoft 365 ya da Outlook.com üzerinde duran hesaplarla çalışır. Postası başka bir sağlayıcıda (IMAP, Gmail vb.) olan adresler için Windows\'ta klasik Outlook eklentisi kullanılır.'),
            !office && G.oturumAc ? el('button', { class: 'web-dugme', onclick: () => G.oturumAc() }, T('Başka hesapla oturum aç')) : null,
            el('button', { class: 'web-dugme ikincil', onclick: () => location.reload() }, T('Yeniden dene')));
        else perdeGoster(T('Hesap okunamadı'), e.message, el('button', { class: 'web-dugme', onclick: () => location.reload() }, T('Yeniden dene')));
        return new Promise(() => { });
      }
      posta = G.Posta;
    }

    const kalici = kok.indexedDB && !(deneme && deneme.kaliciYok) ? kok.GorevDepo.indexedDbKalici('gorev-eklentisi:' + C.norm(ben.eposta), gunluk.uyari) : kok.GorevDepo.bellekKalici();
    const depo = kok.GorevDepo.Depo(kalici);
    await depo.yukle();
    servis = kok.GorevServis.Servis(ben, depo, posta, gunluk);
    servis.dinle(g => yay('gorevGuncellendi', paket(g)));
    cubukKur();
    perdeKaldir();

    esitle(false);
    setInterval(() => { if (!document.hidden) esitle(false); }, 2 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) esitle(false); });
    kok.addEventListener('online', () => esitle(false));
    if (office) officeBagla();
    // Şeritteki "Yeni Görev" düğmesi (?yeni=1): Outlook içinde açık iletiden ön doldurulmuş form açılır.
    if (new URLSearchParams(location.search).get('yeni') === '1') setTimeout(() => calistir('yeniGorev', { ileti: office }).catch(e => durum(e.message, true)), 300);
  }

  /** Açılış perdesindeki dil seçici (oturum açmadan önce de dil değiştirilebilsin). */
  function dilSecici() {
    const s = el('select', { class: 'web-dil', 'aria-label': 'Dil / Language' }, el('option', { value: 'tr' }, 'Türkçe'), el('option', { value: 'en' }, 'English'));
    s.value = D.kod; s.addEventListener('change', () => D.ayarla(s.value));
    return el('p', { class: 'web-kucuk' }, s);
  }

  let sonHata = null;
  async function esitle(bastan) {
    durum(T('Eşitleniyor…'));
    try {
      const o = bastan ? await servis.yenidenKurHepsi() : await servis.esitle(false);
      sonHata = o.hatalar.length ? o.hatalar[0] : null;
      const bekleyen = servis.depo.gidenKuyruk().length;
      durum(sonHata ? T('Eşitlenemedi: {0}', sonHata) : bekleyen ? T('{0} işlem gönderilmeyi bekliyor', bekleyen) : T('Güncel · {0}', new Date().toLocaleTimeString(D.yerel(), { hour: '2-digit', minute: '2-digit' })), !!sonHata);
      if (bastan) yay('yenile', true);
      return o;
    } catch (e) { durum(T('Eşitlenemedi: {0}', e.message), true); throw e; }
  }

  // ------------------------------------------------------------------ Outlook içinde: açık maile göre görev
  function officeBagla() {
    const kutu = kok.Office.context.mailbox;
    const bak = () => gecerliMail().catch(e => gunluk.uyari('Açık mail okunamadı: ' + e.message));
    try { kutu.addHandlerAsync(kok.Office.EventType.ItemChanged, () => { bak(); iletiSeridi(); }); } catch (e) { /* sabitlenemeyen bölme */ }
    bak();
    iletiSeridi();
  }

  // ------------------------------------------------------------------ Outlook içinde: açık iletiyi okuma / taslağa yazma
  const ofisOgesi = () => { try { return kok.Office.context.mailbox.item || null; } catch (e) { return null; } };
  /** Yazma (compose) penceresinde konu ve alıcılar getAsync ile okunur; okuma penceresinde düz özelliktir. */
  const yazmaModu = oge => !!oge && !!oge.subject && typeof oge.subject === 'object';
  const asenk = f => new Promise(coz => {
    try { f(r => coz(r && r.status === kok.Office.AsyncResultStatus.Succeeded ? r.value : null)); } catch (e) { coz(null); }
  });
  const ofisKisi = a => a && a.emailAddress ? { ad: a.displayName || a.emailAddress, eposta: a.emailAddress } : null;

  /** Açık iletinin konusu, kişileri ve gövde metni. */
  async function iletiOku() {
    const oge = ofisOgesi();
    if (!oge || String(oge.itemType || 'message').toLowerCase() === 'appointment') return null;
    const yazma = yazmaModu(oge);
    const liste = async alan => (yazma ? (await asenk(cb => oge[alan].getAsync(cb))) || [] : oge[alan] || []).map(ofisKisi).filter(Boolean);
    const konu = (yazma ? await asenk(cb => oge.subject.getAsync(cb)) : oge.subject) || '';
    const metin = (await asenk(cb => oge.body.getAsync(kok.Office.CoercionType.Text, cb))) || '';
    return {
      yazma, konu, metin, kime: await liste('to'), bilgi: await liste('cc'),
      gonderen: yazma ? null : ofisKisi(oge.from), tarih: !yazma && oge.dateTimeCreated ? new Date(oge.dateTimeCreated) : null
    };
  }

  /** İletiden yeni görev formunun ön bilgileri: başlık konudan, açıklama gövdeden; yazılan iletide alıcılar sorumlu/bilgi olur,
      okunan iletide kişiler yalnızca öneri olarak sunulur (kimin sorumlu olacağına kullanıcı karar verir). */
  function iletidenDolum(i) {
    const benDegil = l => l.filter(k => !C.kisiEsit(k, ben));
    const baslik = C.duzMetin(i.konu).replace(/^\s*((re|fw|fwd|ynt|ilt|ileti|yanıt|aw|wg|tr)\s*:\s*)+/i, '').trim();
    const satirlar = String(i.metin).replace(/\r/g, '').split('\n').map(x => x.trim());
    let govde = satirlar.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const kesik = govde.length > 3000;
    if (kesik) govde = govde.slice(0, 3000).replace(/\s+\S*$/, '') + ' …';
    const E = C.htmlKodla;
    const kaynakMetni = [T('Kaynak ileti: "{0}"', baslik || T('(konusuz)')), i.gonderen ? T('gönderen {0}', i.gonderen.ad || i.gonderen.eposta) : null,
      i.tarih && !isNaN(i.tarih) ? i.tarih.toLocaleString(D.yerel(), { dateStyle: 'short', timeStyle: 'short' }) : null].filter(Boolean).join(' · ');
    const aciklamaHtml = `<p><i>${E(kaynakMetni)}</i></p>` + govde.split(/\n{2,}/).filter(Boolean).map(p => `<p>${E(p).replace(/\n/g, '<br>')}</p>`).join('');
    const kisiler = [];
    for (const k of [i.gonderen, ...i.kime, ...i.bilgi]) if (k && !kisiler.some(x => C.kisiEsit(x, k))) kisiler.push(k);
    return {
      baslik, aciklamaHtml,
      sorumlular: i.yazma ? benDegil(i.kime) : [], bilgi: i.yazma ? benDegil(i.bilgi) : [],
      oneriler: i.yazma ? [] : benDegil(kisiler),
      kaynak: (i.yazma ? T('Yazılan iletiden: alıcılar sorumlu, bilgi alıcıları bilgi olarak eklendi.') : T('Açık iletiden: konu başlığa, metin açıklamaya aktarıldı.')) + (kesik ? ' ' + T('(Uzun metnin ilk kısmı alındı.)') : '')
    };
  }

  /** Bölmenin üstünde açık iletiyi ve "Bu iletiden görev oluştur" düğmesini gösterir. */
  const seritKutusu = el('div', { class: 'web-ileti', role: 'region', 'aria-label': T('Açık ileti') });
  async function iletiSeridi() {
    const oge = ofisOgesi();
    if (!oge) { seritKutusu.remove(); return; }
    const yazma = yazmaModu(oge);
    const konu = (yazma ? await asenk(cb => oge.subject.getAsync(cb)) : oge.subject) || T('(konusuz)');
    const dugme = el('button', { type: 'button', onclick: () => calistir('yeniGorev', { ileti: true }).then(r => { if (r) yay('yenile', true); }).catch(e => durum(e.message, true)) },
      yazma ? T('Bu taslaktan görev oluştur') : T('Bu e-postadan görev oluştur'));
    seritKutusu.replaceChildren(el('span', { class: 'web-ileti-konu', title: konu }, el('b', null, yazma ? T('Taslak') : T('İleti')), ': ', konu), dugme);
    if (!seritKutusu.isConnected) { const ust = document.querySelector('header'); ust ? ust.before(seritKutusu) : document.body.prepend(seritKutusu); }
  }

  /** Görevin özetini yazılmakta olan iletiye, imlecin bulunduğu yere ekler. */
  async function taslagaEkle(g) {
    const oge = ofisOgesi();
    if (!oge || !yazmaModu(oge)) throw new Error(T('Görev bilgisi yalnızca yazılmakta olan bir iletiye eklenebilir.'));
    const kisiAd = k => k ? (k.ad || k.eposta) : '';
    const sorumlu = (g.sorumlular || []).map(kisiAd).join(', ') || kisiAd(g.sorumlu) || '—';
    const no = C.kisaId(g.gorevId), E = C.htmlKodla;
    const alanlar = [[T('Sorumlu'), sorumlu], [T('Termin'), C.tarihGoster(g.termin)], [T('Durum'), C.durumAdi(g.durum)], [T('Öncelik'), C.oncelikAdi(g.oncelik)]];
    const tur = await asenk(cb => oge.body.getTypeAsync(cb));
    const html = tur === kok.Office.CoercionType.Html;
    const veri = html
      ? `<p style="margin:6px 0;padding:6px 10px;border-left:3px solid #2b579a;background:#eef3fb"><b>${E(T('Görev'))} ${E(no)}: ${E(g.baslik)}</b><br>` +
        alanlar.map(([a, b]) => `${E(a)}: ${E(b)}`).join(' · ') + '</p>'
      : `${T('Görev')} ${no}: ${g.baslik}\n` + alanlar.map(([a, b]) => `${a}: ${b}`).join(' · ') + '\n';
    await new Promise((coz, red) => oge.body.setSelectedDataAsync(veri, { coercionType: html ? kok.Office.CoercionType.Html : kok.Office.CoercionType.Text },
      r => r.status === kok.Office.AsyncResultStatus.Succeeded ? coz() : red(new Error(T('Taslağa eklenemedi: {0}', (r.error && r.error.message) || '')))));
  }

  async function gecerliMail() {
    const oge = kok.Office.context.mailbox.item;
    if (!oge || typeof oge.subject !== 'string' || !C.gorevMailiGibi(oge.subject)) return;
    const depo = servis.depo, iid = oge.internetMessageId;
    const bul = () => {
      const kisa = C.konudanKisaId(oge.subject);
      let g = kisa ? depo.kisaIdIleGetir(kisa) : null;
      if (!g && iid) { const id = servis.maildenGorevId(iid); g = id ? depo.gorevGetir(id) : null; }
      return g;
    };
    let g = bul();
    if (!g) {
      // Henüz eşitlenmemiş mail: gövdesindeki zarf doğrudan okunur.
      const html = await new Promise(coz => oge.body.getAsync(kok.Office.CoercionType.Html, r => coz(r.status === kok.Office.AsyncResultStatus.Succeeded ? r.value : '')));
      const zarf = C.zarfOku(html);
      if (zarf) {
        const r = servis.gelenZarfIsle(zarf, oge.from && oge.from.emailAddress, iid || oge.itemId);
        if (r.basarili) { if (iid) depo.ayarYaz('mail:' + iid, { gorev: zarf.olay.gorevId }); g = depo.gorevGetir(zarf.olay.gorevId); }
      }
      if (!g) { await esitle(false).catch(() => { }); g = bul(); }
    }
    if (g) yay('goreveGit', { gorevId: g.gorevId, hesap: hk() });
  }

  // ------------------------------------------------------------------ komutlar (WebKoprusu.cs ile aynı adlar)
  const gorevAl = p => { const g = servis.depo.gorevGetir(p.gorevId); if (!g) throw new Error(T('Görev bulunamadı.')); return g; };

  async function calistir(komut, p) {
    switch (komut) {
      case 'listele':
        return { ben, bugun: C.bugunYerel(), surum: SURUM + ' (web)', web: true, office, taslak: office && yazmaModu(ofisOgesi()), hesaplar: [{ anahtar: hk(), eposta: ben.eposta, ad: ben.ad, varsayilan: true }], gorevler: servis.depo.tumGorevler().map(paket) };
      case 'detay': return paket(gorevAl(p));
      case 'islem': {
        const g = gorevAl(p);
        const yeni = await F.islem(servis, g, p.tur);
        if (yeni && yeni._kuyrukta) durum(T('İşlem kaydedildi; bağlantı gelince gönderilecek.'), true);
        return paket(yeni || servis.depo.gorevGetir(g.gorevId));
      }
      case 'kanbanTasi': {
        const g = gorevAl(p);
        const tur = servis.kanbanIslemi(g.gorevId, p.hedef);
        if (!tur) throw new Error(T('Bu geçiş izinli değil.'));
        return paket(await F.islem(servis, g, tur) || g);
      }
      case 'altAdim': {
        const r = await servis.altAdimIsaretle(p.gorevId, p.altAdimId, p.tamam);
        if (!r.basarili) throw new Error(r.mesaj);
        return paket(r.gorevler[0]);
      }
      case 'yeniGorev': {
        const i = p && p.ileti && office ? await iletiOku().catch(e => { gunluk.uyari('İleti okunamadı: ' + e.message); return null; }) : null;
        const r = await F.yeniGorev(servis, metin => posta.kisiAra ? posta.kisiAra(metin) : Promise.resolve([]), i ? iletidenDolum(i) : null);
        if (r) durum(r.kuyrukta ? T('Görev kaydedildi; bağlantı gelince gönderilecek.') : r.gorevler.length > 1 ? T('{0} görev gönderildi.', r.gorevler.length) : T('Görev gönderildi.'), !!r.kuyrukta);
        return !!r;
      }
      case 'taslagaEkle': await taslagaEkle(gorevAl(p)); durum(T('Görev bilgisi taslağa eklendi.')); return true;
      case 'esitle': await esitle(false); return true;
      case 'yenidenKur':
        if (await F.sor(T('Veritabanını Yeniden Kur'), T('Bu tarayıcıdaki görev kayıtları silinip posta kutusundaki görev maillerinden (Gelen Kutusu, Görevler klasörü, Gönderilmiş Öğeler) yeniden kurulacak.\nGönderilmeyi bekleyen işlemler korunur. Devam edilsin mi?'), [[T('Yeniden kur'), true, true], [T('Vazgeç'), false]]))
          await esitle(true);
        return true;
      case 'hesaplar':
        await F.sor(T('Görev hesabı'), T('Görevler şu posta kutusunda tutulur: {0}', ben.eposta) + '\n' + (office
          ? T('Outlook\'ta başka bir hesabın görevleri için o hesabın posta kutusunda eklenti açılır; her posta kutusunun görevleri ayrıdır.')
          : T('Başka bir hesabın görevleri için sağ üstteki Çıkış ile oturum kapatılıp o hesapla açılır; her posta kutusunun görevleri ayrıdır.')));
        return true;
      case 'mailBaglantisi': {
        const iid = servis.depo.ilkMailId(p.gorevId);
        if (!iid) throw new Error(T('Bu göreve ait mail bulunamadı.'));
        const bag = await posta.mailBaglantisi(iid);
        if (!bag) throw new Error(T('Mail posta kutusunda bulunamadı (silinmiş olabilir).'));
        return bag;
      }
      case 'disariAktar': {
        const tirnak = s => { s = s == null ? '' : String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
        const satirlar = servis.depo.tumGorevler().map(g => [C.kisaId(g.gorevId), tirnak(g.baslik), C.durumAdi(g.durum), g.yuzde, tirnak(C.kisiMetin(g.sahip)),
          tirnak((g.sorumlular || []).map(C.kisiMetin).join(', ')), g.baslangic || '', g.termin || '', C.oncelikAdi(g.oncelik), tirnak(g.proje), g.tahminiSaat != null ? g.tahminiSaat : '', g.harcananSaat || 0].join(';'));
        const csv = '﻿' + ['No', 'Başlık', 'Durum', 'Yüzde', 'Sahip', 'Sorumlular', 'Başlangıç', 'Termin', 'Öncelik', 'Proje', 'Tahmini saat', 'Harcanan saat'].map(b => T(b)).join(';') + '\r\n' + satirlar.join('\r\n');
        const a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), download: `${D.kod === 'en' ? 'tasks' : 'gorevler'}-${C.bugunYerel()}.csv` });
        document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        return true;
      }
    }
    throw new Error(T('Bu işlem web sürümünde desteklenmiyor: {0}', komut));
  }

  const hazir = baslat().catch(e => { gunluk.hata('Başlatma', e); perdeGoster(T('Açılamadı'), e && e.message || String(e), el('button', { class: 'web-dugme', onclick: () => location.reload() }, T('Yeniden dene'))); return new Promise(() => { }); });

  /** Yeni sekme açan komutlar: pencere, kullanıcı tıklaması sürerken (beklemeden önce) açılır; yoksa tarayıcı engeller. */
  function sekmedeAc(adresSozu) {
    const w = kok.open('', '_blank');
    adresSozu.then(adres => {
      if (!/^https:\/\//i.test(adres)) throw new Error(T('Geçersiz bağlantı.'));
      if (w) { try { w.opener = null; } catch (e) { /* yok say */ } w.location.replace(adres); } else kok.open(adres, '_blank', 'noopener');
    }).catch(e => { if (w) w.close(); durum(e.message, true); });
  }

  kok.GorevKoprusu = {
    canli: true, web: true,
    dinle: fn => dinleyiciler.push(fn),
    gonder(komut, p) {
      p = p || {};
      if (komut === 'disBaglantiAc') { sekmedeAc(Promise.resolve(String(p.url || ''))); return Promise.resolve(true); }
      if (komut === 'mailiAc') { sekmedeAc(hazir.then(() => calistir('mailBaglantisi', p))); return Promise.resolve(true); }
      return hazir.then(() => calistir(komut, p));
    }
  };
})(typeof self !== 'undefined' ? self : globalThis);
