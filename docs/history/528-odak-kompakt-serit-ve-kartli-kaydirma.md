# 528 — Odak: kısa yüzen şerit + görselden kartlı kaydırma

**İstek:** Odak'ta (telefon) alt prompt şeridi (≈ 227 px, ekranın %27'si) çok yer kaplıyordu; ayrıca görselden tutup yukarı/aşağı
kaydırınca diğer gönderilere geçilmiyordu. Önce mockup (claude.ai tasarım kanvası "Odak modu — kısa prompt şeridi + kartlı kaydırma"),
onaylanınca uygulandı.

## Kök neden (kaydırma)

`ResultsRow` (sonuç görselleri satırı) `touch-action: pan-x` taşıyordu. Görselin üstüne konan parmak yalnız yatay kaydırabiliyor,
dikey kaydırma hiç `scroll-snap` sütununa ulaşmıyordu. Düzeltme: `touch-pan-x touch-pan-y` (yatay sonuç gezinmesi aynı, dikey akışın).

## Ne değişti (yalnız telefon; masaüstü `md+` DEĞİŞMEDİ)

- **Kısa şerit:** kapalı hâl tek satır (`.focus-compact`): avatar 40 · başlık (tek satır) üstünde `@kullanıcı · zaman · N değişken` ·
  türün büyük eylemi (Kopyala 44 px). Kart 70 px + ev çubuğu payı (`--focus-card-h`, `--focus-strip-h`); sahne artık TAM EKRAN
  (`.focus-scene-box` 100cqh), şerit görselin üstünde yüzen, 12 px içeriden, 20 px köşeli buzlu cam karttır (`backdrop-filter`).
  Prompt önizleme satırı, değişken çipleri ve şeritteki "Takip Et" kalktı (açık sayfada başlıkta durur); değişken sayısı bilgi satırında.
- **Açılış:** aynı tek `p` ilerlemesi (`--focus-p`) — kart açılışın ilk üçte birinde (`--focus-dock`) kenar boşluğu/köşe/cam
  yüzeyini bırakıp tam sayfa başlığına oturur; başlık yüksekliği `--focus-card-h` → `--focus-open-h` arasında `p` ile akar,
  iki katman (kapalı satır / açık başlık) aynı grid hücresinde çapraz solar. Sürükleme/hız/Esc/⌄ mantığı (527) AYNEN.
- **Kartlı kaydırma:** sütun hâlâ tarayıcının `scroll-snap`'idir (momentum, durak, klavye değişmedi); `useFocusCardDepth`
  (`focus-feed.tsx`) ekrandaki iki gönderiye kare başına `--focus-depth` (0 = dinlenme … 1) yazar, `.focus-slide` (globals.css)
  bunu `scale(1 − 0,08·d)` + `border-radius 36·d` yapar. Hareketi azalt açıkken yazılmaz.
- **Sol ilerleme çubuğu** (`FocusPostRail`): etkin gönderinin çevresinde en çok 5 nokta, etkin olan uzun turuncu hap; dekoratif
  (dokunulmaz). **"Sonraki · başlık" ipucu** (`.focus-next-hint`): şeridin üstünde, kaydırınca/sayfa açılınca söner.
- Sahnenin metin gövdesi ve eylem rayı şeridin üstünde kalacak biçimde `--focus-strip-h`'ye göre dolgulanır; alt karartma 72.

## Sınanan / sınanmayan

- `tests/messaging-ui/run-focus-feed.mjs`: şerit/geometri senaryoları (14, 17, 18, 20, 21) yeni düzene göre güncellendi; yeni 37:
  dokunmatik (CDP `synthesizeScrollGesture`) görsel üstünden yukarı/aşağı kaydırma, derinlik ölçüsü, ray.
- Ağ taklitli Playwright + Chromium. **Gerçek iPhone/Safari'de (buzlu cam, güvenli alan, momentum + derinlik) denenmedi.**
- İngilizce karşılık: `focusFeed.nextUp` (TR + EN) eklendi.
