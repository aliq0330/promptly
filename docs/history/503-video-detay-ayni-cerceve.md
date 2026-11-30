# 503 — Video prompt detayı: kapak ve oynatıcı AYNI çerçevede

**Sorun (telefon, `/prompts/local`):** video promptta önce kapak görseli küçük, yuvarlak köşeli bir kutuda (240 px, `rounded-xl`)
çiziliyor, yazarın video çıktısı yüklenince tamamen farklı bir düzene (tam genişlik oynatıcı) geçip büyüyordu. Oynatıcı telefonda da
`rounded-lg` kaldığı için kenardan kenara oturmuyordu; ayrıca `figure space-y-2` içindeki `sr-only` figcaption altta 8 px bej şerit
bırakıyordu.

**Çözüm (`features/prompts/prompt-playable-output.tsx`):**
- Yükleme (kapak), iskelet ve oynatıcı artık ortak `DetailArt` çerçevesindedir (görsel promptlarla aynı: telefonda kenardan kenara ve
  köşesiz, `md+`'da `rounded-xl`). Çerçevenin oranı kapağınki (9:16 – 16:9 arası; kapak yoksa 16:9) → video geldiğinde boyut DEĞİŞMEZ.
- Oynatıcı çerçeveyi `fill` + `rounded-none` ile doldurur; figcaption'daki `space-y` kalktı.
- Ses promptu eski düzenini korur (yalnız `space-y` kaldırıldı).

**Test:** `tests/messaging-ui/run-media-player.mjs` senaryo 11 (390 px: tam genişlik, 16:9, köşesiz, altta boşluk yok) — düzeltme
olmadan kırmızı. Senaryo 3 (sonuç sayfası, çizgiyle sarma) temel kodda da zaman zaman kırmızıdır (önceden var olan kararsızlık).

İngilizce karşılık: yeni metin eklenmedi.
