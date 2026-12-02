# 510 — Sohbet listesi yana kayıyordu

**Belirti:** Telefonda (iOS Safari) grup/topluluk sohbetinde, özellikle başkasının paylaştığı içerik kartı olan mesajlarda
mesaj listesi "bazen" yana kayıyor, altta yatay kaydırma çubuğu çıkıyordu.

**Neden (ölçüldü, 390 px görünümde liste 414 px'e taşıyordu):**
1. Mesaj satırı (`flex items-stretch`), sarmalayıcının `items-start/end` hizası altında "fit-content" genişliktedir ve alt sınırı
   min-content'tir: avatar (32) + sabit 288 px'lik paylaşım kartı (`w-72`) + görünmez ama yer kaplayan emoji/⋮ düğmeleri (2×36)
   ≈ 402 px — liste içi genişliği 366 px'i aşar. İçerik kabındaki `max-w-[75%]` bunu düzeltmez (min-content hesabında yüzde çözülmez).
   Avatarlı (başkasının) satırda taşma sağa gittiği için kaydırılabilir; kendi mesajımda sola gittiği için kartın solu sessizce kırpılırdı.
2. Mesaj listesi yalnız `overflow-y-auto` idi; CSS'te bu durumda `overflow-x` de `auto` olur, yani en küçük taşma yana kaydırma doğurur.

**Düzeltme:**
- `message-bubble.tsx`: satıra `max-w-full`, içerik kabına `min-w-0` — satır listeye sığar, baloncuk/kart kalan yere göre daralır.
- `local-conversation-view.tsx`: liste `overflow-x-hidden` (yedek koruma; yatay kaydırma sohbette hiçbir zaman istenmez).

**Test:** `tests/messaging-ui/run-chat-library.mjs` senaryo 12b — grupta başkasının paylaştığı prompt kartı + kısa mesajlar; liste `scrollWidth ≤ clientWidth`,
her satır listenin sağ kenarını geçmez, mesaja dokununca da taşmaz. Düzeltmesiz derlemede 414 > 390 ile düşer, düzeltmeyle geçer.

**Notlar:** Gerçek iOS Safari'de DENENMEDİ (Chromium, 390 px, ağ taklitli). Çeviri/yeni metin yok (İngilizce karşılık gerekmedi).
`run-chat` senaryo 15 (768 px koyu tema, `[data-pinned-bar]` sağ kenarı 780 > 768) bu değişiklikten ÖNCE de kırmızıydı (aynı sürümde doğrulandı) — ayrı iş.
