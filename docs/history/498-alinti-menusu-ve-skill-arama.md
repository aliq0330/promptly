# 498 — Alıntı menüsü normal gönderilerle aynı, Skill aramasında tek kutu, yan sütunda kompakt Skill satırı

**Sorun (kullanıcı ekran görüntüleriyle bildirdi):**
1. Alıntı kartının/sayfasının ⋮ menüsünde "Notu düzenle" yoktu.
2. Keşfet → Skill'ler: sayfanın arama kutusunun altında ikinci bir "Skill ara" kutusu çıkıyordu.
3. Skill detayında "Birlikte kullanılan Skill'ler" yan sütununda tam gönderi kartı (kahverengi kapak, çerçeve) bozuk görünüyordu.
4. Alıntı kartı / alıntı sayfası / topluluk başvuru gönderisi menüsü normal gönderininkinden farklıydı: dikey üç nokta, telefonda alttan kart yerine küçük açılır panel.

## Kök neden (4. madde)
Normal içerik kartı ve detay sayfaları `PostMenu` → `ActionMenu` (`components/ui/action-menu.tsx`, docs/history/480-*) kullanır: **yatay** üç nokta, masaüstünde açılır panel, telefonda alttan açılan kart, satırlar `POST_MENU_LAYOUT` grup sırasıyla. Alıntı (`QuoteMenu`, alıntı sayfası), topluluk başvuru kartı (`feed-tab.tsx`), kaydedilmiş başvuru kartı ve başvuru sayfasının "içerik yok" yedeği ise eski `DropdownMenu`'yu (dikey nokta, her genişlikte küçük panel) elle kuruyordu. İkinci bir menü sistemi kalmıştı.

## Yapılan
- **`ExtrasMenu`** (`features/prompts/extras-menu.tsx`): `PostMenuExtra` satır listesini `ActionMenu` kabuğunda çizer (satırlar `compareLayout` ile gruplanır). `PostMenu`'ye bağlanamayan gönderiler (alıntı, başvuru kartı) bunu kullanır; yeni bir "kendi menüsü olan" gönderi `DropdownMenu` yazmaz.
- **`QuoteMenu`** (kart + sayfa AYNI bileşen, `surface="card"|"detail"`): Paylaş (yalnız kartta) · İstatistik (iki yüzeyde; alıntı sayfasının eylem çubuğundan menüye taşındı — normal detay sayfasıyla aynı) · kendi alıntısı: **Notu düzenle** + Alıntıyı sil · başkasının: Şikâyet et. Misafire Paylaş/İstatistik görünür (eskiden menü hiç yoktu). Yeni not kartta/sayfada yeniden yüklemeden görünür.
- **Notu düzenle:** `update_quote_note(p_id, p_note)` (`20261229100000_update_quote_note.sql`, yalnız ekleyici). `content_quotes`'a istemci yazamadığı için tek yazma yolu RPC: yalnız alıntının SAHİBİ (başkasınınki/yok = aynı `quote_not_found`, varlık sızmaz), `_assert_can_act(true)` (askı/paylaşım engeli), ≤ 500 karakter, boş not = notu kaldır; ziyaretçiye EXECUTE kapalı. SQL testi `supabase/tests/quotes.sql` 91–93, `scripts/smoke-test.mjs` `CHECKS`'e eklendi.
- **Topluluk başvuru gönderisi** (kart, kaydedilmiş kart, "içerik yok" yedeği): `ExtrasMenu` — Notu düzenle · Sabitle · Şikâyet · Yönetici kaldır · Gönderimi kaldır aynı satırlar, yeni kabukta.
- **Keşfet → Skill'ler tek arama kutusu:** `SearchScope`'a `kind: "inline"` eklendi — üstteki kutu yalnız yazıyı bildirir (`onQueryChange`), sonuçları bölüm kendisi çizer; `SkillDiscoverSection` artık kendi `Input`'una sahip değil, `query` alır. Süzgeç durumu `useSkillDiscoverFilters` ile `DiscoverFeed`'e taşındı: Filtre düğmesi öteki bölümler gibi bölüm menüsünün satırında (`SectionNav` `hideControls` Skill'de açık), pencere içeriği `SkillFilterSections` (uzmanlık alanı tablosu pencere açılınca okunur). Eşleşme etiketleri ("Başlıkta eşleşti"…), sunucu süzgeçleri ve sıralama aynen durur.
- **Birlikte kullanılan Skill'ler (yan sütun):** tam `SkillCard` yerine "Benzer Skill'ler"in kullandığı `SkillCards`/`RelatedCards` kompakt satırı (`data-skill-linked` korundu).
- Çeviriler: `quotes.menu.editNote`, `quotes.edit.*`, `quotes.error.notYours` (TR + EN eklendi; `node scripts/build-i18n.mjs` çalıştırıldı).
- Testler: `run-skills-social.mjs` 13 (tek kutu + Filtre menü satırında), `run-quotes.mjs` (Notu düzenle, yatay üç nokta/alt kart).

## Sınırlar
- Alıntı menüsünde Sessize al / Engelle / Takip satırları yok (normal gönderi menüsünde var); yalnız alıntıya özgü işler + Paylaş/İstatistik eklendi.
- Skill aramasında zincir (`@kişi`, `#etiket`) çipleri Skill listesine uygulanmaz (`skill_feed_page` bunları almıyor); yalnız metin.
- Gerçek Supabase'e/cihaza karşı denenmedi; migration CI ile uygulanır (`deploy.yml`), Edge Function değişmedi.
