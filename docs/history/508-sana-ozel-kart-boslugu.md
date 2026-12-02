# 508 — Sana özel: kartlar arası çizgi kalktı, boşluk arttı

504'te Sana özel'e eklenen kartlar arası çizgi (`FeedGrid` `dividers`, `border-b border-border`) kaldırıldı; kartların birbirine karışmaması için
yerine boşluk geldi: `FeedGrid` yeni `spacious` prop'u her gönderinin altına ek `pb-5 sm:pb-6` verir (toplam telefonda ~32 px, `sm`+ ~40 px;
önce ~12/16 px + çizgi). Yalnız Sana özel'de açık (`feed-tabs.tsx`); Takip Ettiklerin, Keşfet ve öteki listeler, "Öne çıkan" kart ve kişi
öneri şeridi değişmedi. Yeni metin/çeviri yok (İngilizce karşılık gerekmedi).
