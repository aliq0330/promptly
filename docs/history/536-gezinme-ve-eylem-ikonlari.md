# 536 — Gezinme ve eylem ikonları (Ana Sayfa, Keşfet, Bildirimler, Mesajlar, Yorum, Beğeni, Kaydet, Paylaş)

**Kullanıcı isteği:** 532'deki iki tonlu ikon setinin devamı. Ana Sayfa, Mesajlar, Bildirimler, Keşfet, Beğeni, Yorum, Kaydet ve Paylaş
için de kendi ikonlarımız; **hareket yalnız telefon alt menüsünde** (dokununca bir kez), her yerde aynı çizim renkli ve hareketsiz.
**Mesajlar ile Yorum kesinlikle karışmayacak:** topluluk/ekip/oda/kanal mesajlaşması hep Mesajlar ikonunu kullanır. Tasarım önce tuvalde
gösterildi ("Gezinme ve etkileşim ikonları" panosu), onay sonrası uygulandı.

## Ne yapıldı

- **8 yeni ikon** (`CUSTOM_ICONS`, bileşen adı `…Glyph`): `HomeGlyph` (çatı + turuncu kapı), `CompassGlyph` (halka + turuncu iğne),
  `BellGlyph` (çan + turuncu dil), `MessagesGlyph` (köşeli tek balon + üç turuncu nokta), `CommentGlyph` (yuvarlak balon + iki turuncu
  çizgi), `HeartGlyph` (kalp + turuncu iç kalp), `BookmarkGlyph` (yer imi + turuncu kıvılcım), `ShareGlyph` (tepsi + turuncu ok).
- **Mesajlar ↔ Yorum ayrımı (kural):** `MessagesSquare→MessagesGlyph` (üst çubuk, mesaj düğmesi, dock, sohbet listeleri, ekip/topluluk sohbet
  girişleri, bildirim "mesaj" türleri, **oda simgesi `message`** [`room-icon.tsx`]); `MessageCircle→CommentGlyph` (yorum sayacı, kart
  satırları, istatistik, Odak rayı, pano yorumları, bildirim `comment` türü). Çeşitlemeler (`MessageCircleReply` yanıt,
  `MessageCircleHeart` yorum beğenisi, `MessageCircleQuestion` soru, `MessageSquareOff/Warning/Quote`) başka anlamlar olduğundan
  DEĞİŞMEDİ.
- **Kod dönüşümü** TypeScript AST ile (yalnız gerçek tanımlayıcılar): `Home/Compass/Bell/Heart/Bookmark/Share2` → ilgili `…Glyph`.
  Bilerek değişmeyen: `taxonomy-icons.ts` (kullanıcının seçtiği kategori simgeleri sözlüğü), `BellOff/BellRing` gibi başka adlı Phosphor
  ikonları.
- **Hareketli alt menü (`motion-icons.tsx` + `globals.css` `.mi-*`):** `HomeIcon` (çatı oturur, kapı açılır), `CompassIcon` (iğne döner),
  `MessagesIcon` (balon sıçrar, noktalar sırayla zıplar; `.mi-md1-3`), `BellIcon` (gövde sallanır, çan dili ayrı), `FocusIcon` (532) —
  hepsi yeni çizimlerle aynı gövde. `BookmarkIcon` (kaydet düğmesi) yeni yer imi + kıvılcım çizimini kullanır; kaydedince dolma/kıvılcım
  geri bildirimi önceden vardı ve değişmedi. Üst çubuk zili de aynı `BellIcon`'dur (yeni bildirimde sallanması önceden vardı).
- **Alt menüde pasif sekmeler de imzalı:** gövde gri, turuncu imza korunur (tuvaldeki karar; 532'deki "pasifte tek ton" yalnız
  `[disabled]`/dolu zeminlerde geçerli kalır).

## Kural değişikliği

`CLAUDE.md` Bölüm 4: ikon sözlüğü (Yorum `CommentGlyph`, Mesajlar `MessagesGlyph`, Beğeni `HeartGlyph`, Kaydet `BookmarkGlyph`, Paylaş
`ShareGlyph`), "Mesajlar ile Yorum karıştırılmaz" ve "ikon hareketi yalnız telefon alt menüsünde" notu eklendi.

## Doğrulama

`npx tsc --noEmit`, `npm run lint` (0 hata), `npm test` (1703 geçti), `npm run build` temiz. Telefon alt menüsü ağ taklitli Playwright ile
görsel olarak denendi (5 sekme de iki tonlu); Mesajlar/Yorum yüzeylerinin tek tek ekran görüntüsü alınmadı, ayrım kod taramasıyla
doğrulandı. Gerçek Supabase'e/fiziksel cihaza karşı denenmedi. Yeni görünür metin yok → İngilizce karşılık gerekmedi.
