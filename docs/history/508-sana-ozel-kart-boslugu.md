# 508 — Gönderi listelerinde çizgi kalktı, kartlar arası boşluk arttı

504'te Sana özel'e eklenen kartlar arası çizgi kaldırıldı ve (kullanıcı isteğiyle) aynı düzen TÜM gönderi listelerine yayıldı: gönderiler arasında
ayırıcı çizgi yok, yerine boşluk var (telefonda 32 px, `sm`+ 40 px; önce 12/16 px).

- `CONTENT_GRID_ITEM_CLASS` = `break-inside-avoid pb-8 sm:pb-10` (Ana Sayfa, Keşfet, topluluk, profil, arama, koleksiyon… `ContentGrid` hücreleri).
- `FeedGrid`'in geçici `dividers`/`spacious` prop'u kalktı (boşluk artık hücrenin kendisinde); "Öne çıkan" kart ve "Takip edilecek kişiler" şeridi aynı boşluğu alır.
- Yatay satır düzeni (`ContentCard` rows): `border-b` kalktı, `py-4 sm:py-5` (profil, arama, koleksiyon, İçeriklerim).
- Takip Ettiklerin zaman çizelgesi: avatarlar arası dikey bağlayıcı çizgi kalktı (`Row` `last` prop'u gitti), satır alt boşluğu `pb-10`. Gün ayracı ve "son ziyaretin" çizgisi anlam taşıdığı için kaldı.

Yeni metin/çeviri yok (İngilizce karşılık gerekmedi).
