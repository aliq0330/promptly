# 500 — Alıntı menüsü tam eşitlendi, alıntı sohbete gönderilir, Skill aramasında @kişi / #etiket

498'in "Sınırlar" bölümündeki üç eksik kapatıldı.

## Yapılan
- **Alıntı ⋮ menüsünde kişi satırları** (`features/prompts/person-menu-rows.tsx`, `usePersonMenuRows`): başkasının alıntısında Takip et (yalnız kartta — detayda yazar satırında düğme var) · Sessize al · Engelle (onay penceresi `BlockDialog`, `post-menu.tsx`'ten dışa açıldı) · Şikâyet et; etiket, ton, grup/sıra `POST_MENU_LAYOUT`'tan, davranış `PostMenu` ile aynı. Durum kancaları (takip/sessize/engel) yalnız menü AÇIKKEN kurulur (`QuoteMenuRows`). Kendi alıntısında kişi satırı yok.
- **Alıntının Paylaş penceresi normal gönderininki gibi:** üstte kişi ızgarası (son yazışılanlar, topluluk/ekip sohbetleri) + "mesaj olarak gönder" (`?shareQuoteId=`), altta Bağlantıyı kopyala / Diğer uygulamalar. Eskiden alıntıda yalnız eylem satırı vardı. Mesaj yeni şema istemez: `quote-share-format.ts` (başlık + `/quotes/local?id=` bloğu, `skill-share-format` kalıbı), balonda `SharedQuoteCard` (alıntılayan, alıntılanan içeriğin başlığı/görseli, not; okunamayan alıntı "gizli ya da kaldırılmış" kartı), yanıt çubuğu ham blok yerine başlık yazar; bekleyen paylaşım şeridi (`usePendingShare` `quoteId`) başlığı alıntılanan içerikten alır, okunamıyorsa gönderilemez. Paylaşılan şey ALINTININ kendisidir.
- **Skill aramasında @kişi / #etiket çipleri:** `SearchScope` `inline` artık `onSearchChange({ query, authorIds, tagSlugs })` bildirir (medya/araç çipleri Skill'e uygulanmaz; Filtre penceresi inline kapsamda kapalı, yani yalnız `@`/`#` çipleri oluşur). `SkillDiscoverSection` çipleri hemen, metni 300 ms bekleterek `skill_feed_page` `p_author_ids` / `p_tag_slugs` olarak gönderir (sunucu zaten destekliyordu; yeni SQL yok).
- Testler: `quote-share-format.test.ts` (birim), `run-quotes` 9e/9f, `run-skills-social` 13b, `run-shared-cards` 4e. `run-quotes` CI'ın `ui` işine eklendi (PORT 4198 → 4344: `run-message-dock` ile çakışıyordu).

## Sınırlar
- Alıntı Hikâye'ye bağlanamaz (hikâye bağlantı türleri prompt/istek/workflow/ayar paketi/skill; yeni tür SQL ister), Space'e eklenemez ve koleksiyona kaydedilemez (alıntı kaydedilmez, `217-*`/`459-*`); bu yüzden Paylaş'ta o üç eylem yok.
- Çevirilerde yeni metin yok (mevcut `quotes.*`, `postMenu.*`, `search.*` anahtarları yeniden kullanıldı).
- Gerçek Supabase'e/cihaza karşı denenmedi; migration yok, Edge Function değişmedi.
