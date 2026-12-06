# Mesajlaşma arayüz testleri (ağ taklitli)

`docs/history/171-*` için: arşiv / liste-silme / geçmiş-temizleme, "Yeni sohbet" penceresi, gizlilik ve engelleme akışları.
Gerçek Supabase'e bağlanmaz — `mock.mjs` PostgREST'in kullanılan kısmını bellekte taklit eder (RLS "yalnız kendi üyelik satırı" kuralı dahil).
DB tarafındaki asıl doğrulama `supabase/tests/conversation-member-state.sql`'dir.

```bash
npm i --no-save playwright            # repoya bağımlılık eklenmez
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run.mjs
```

Son satır `24/24 passed` beklenir (`CHROMIUM_PATH` verilmezse Playwright'ın kendi tarayıcısı kullanılır).

## Grup sohbeti (`docs/history/172-*`)

`run-groups.mjs`: aynı ağ taklidiyle (`mock.mjs`: `db.addGroup`, grup RPC'leri) grup listesi/sohbeti/bilgi penceresi (rol bazlı sekmeler), istek kabul/ret, görünürlük onayı + sonuç özeti, davet/bağlantı, ayarlar, keşif, katılma bağlantısı sayfası, İngilizce, mobil/tablet/koyu tema düzeni. DB/RLS doğrulaması `supabase/tests/chat-groups.sql`'dedir.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-groups.mjs   # 36/36 beklenir
```

## Sohbet geliştirmeleri (`docs/history/174-*`)

`run-chat.mjs`: okundu bilgisi, yazıyor, sabitleme, sohbet içi arama, yıldızlı mesajlar (birebir + grup). Ağ taklidi `mock.mjs` (yeni RPC/tablolar: `mark_conversation_read_up_to`, `message_read_receipts`, `set_message_pinned`, `pinned_messages`, `search_conversation_messages`, `message_stars`, `list_starred_messages`) + **Realtime taklidi** `realtime-hub.mjs` (Phoenix v2 protokolü: `phx_join` yanıtı, broadcast iletimi, `postgres_changes` olayı; birden fazla tarayıcı bağlamı = ayrı oturum). Gerçek Supabase'e/Realtime'a karşı DENENMEDİ — yalnızca istemci mantığını (kanal adı, `private` bayrağı, temizlik, TTL, canlı güncelleme) sınar.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-chat.mjs   # 35/35 beklenir
ONLY="9" node tests/messaging-ui/run-chat.mjs   # yalnız adı "9" ile başlayan senaryolar
```


## Topluluklar (`docs/history/175-*`)

`run-communities.mjs`: Topluluklar ana sayfası (beş sekme + öneriler, arama/kategori/sayfalama/hata durumları), katılım (kurallar zorunluysa onay kutusu), davet/başvuru, oluşturma, detay sayfasının rol bazlı sekmeleri ve erişim kapıları (üye olmayan açık/kapalı topluluk), akış (paylaş modalı, özel içeriğin listelenmemesi, düzenle/sil/kaldır/sabitle/raporla), duyurular, etkinlikler (saat dilimi → ISO an, RSVP, iptal), bildirim tercihi, yönetim bölümleri (özet, moderasyon kuyruğu, ayarlar, kapatma, işlem geçmişi), sohbet entegrasyonu (duyuru kartı, topluluğa bağlantı), eski rotalar, İngilizce ve mobil/tablet/koyu tema düzeni; görünürlük (herkese açık/kapalı/tamamen kapalı): tek üyelik düğmesi (Katıl · İstek gönder · Katıldın ▼ → ayrıl), aramadan istek + geri çekme, öneriler, oluşturma/Ayarlar geçişi; gizlilik (ziyaretçi/oturumsuz mod: `installMock(…, { guest: true })`, kart RPC'si, özel bucket signed URL, görünürlük seçici masaüstü/mobil/klavye, sekme yeniden görünür olunca yenileme) (61/61 beklenir). Ağ taklidi: `mock.mjs` + `mock-communities.mjs` (`db.extraRoutes` kancası). Gerçek Supabase'e KARŞI DENENMEDİ — RLS/RPC doğrulaması `supabase/tests/communities.sql`'dedir.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-communities.mjs
ONLY="9" node tests/messaging-ui/run-communities.mjs   # yalnız adı "9" ile başlayan senaryolar
```

## Topluluk gönderisi etkileşimi (`docs/history/178-*`)

`run-community-posts.mjs` (30 senaryo): "Gönderi oluştur" iki seçenekli menüsü (yeni içerik → mevcut oluşturma ekranı `?community=`, mevcut içeriğe başvur), başvuru gönderisi (not var/yok, "Başvurulan içerik", orijinal bağlantısı), yerel/legacy kart, beğeni → `community_post_id` (içeriğe değil), yorum → gönderi kimliği + karışmama, aynı içerik iki toplulukta bağımsız, üye olmayan/kapatılmış topluluk/ziyaretçi, bildirimden açılış (`&post=&hl=comment:`), erişilemeyen içerik, yazar menüsü yetkileri, oluşturma ekranı topluluk bağlamı + görünürlük dili, NORMAL istek formundan yayınlama → `publish_native_community_post`, hata uyarısı, İngilizce, mobil/tablet/koyu tema. Ağ taklidi `mock-communities.mjs` (`prompt_likes` / `prompt_comments` / `publish_native_community_post`). Gerçek Supabase'e KARŞI DENENMEDİ — RLS/RPC doğrulaması `supabase/tests/community-post-engagement.sql`'dedir.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-community-posts.mjs   # 38/38 beklenir
```

Başvuru sayfası (`docs/history/180-*`): aynı dosyada senaryo 16–16d (sayfa içeriği/not/orijinal bağlantısı/kendi beğeni ve yorumu, içerik erişilemezken sayfa, yerel gönderi yönlenmesi, İngilizce + mobil) ve 10b/10c (bildirim bağlantısı yönlenmesi).


## Topluluk sayfası ↔ sohbet yeniden düzeni (`docs/history/183-*`, `docs/community-system.md`)

`run-groups.mjs` artık hem sohbeti hem topluluk sayfasını sınar (`setupCommunities` ile topluluk uçları da taklitlidir): **sekmesiz kompakt bilgi paneli** (topluluk bağlantısı, kişisel sessize alma, salt-okunur üyeler, sohbet ayarları, tek ayrılma onayı), katılım istekleri/davetler/rol-çıkarma/ayarlar/yetki matrisinin **topluluk sayfasına** taşınması (Üyeler ve Yönetim bölümleri), `?panel=requests` → topluluk yönlendirmesi, bekleyen istek kısayolları (başlık, Üyeler sayacı, sohbet rozeti), sohbet↔topluluk geçişi, Hakkında kişisel tercihleri ve üç genişlikte taşma denetimi. Canlı eşitleme senaryoları (`18`, `18b`) `run-chat.mjs`'tedir (Realtime taklidi: `chat_groups` / `conversation_members` olayı). Gerçek Supabase'e/Realtime'a KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-groups.mjs   # 36/36 beklenir
```

## Topluluk gönderisi eşitliği (`docs/history/184-*`)

`run-community-posts.mjs` (artık 36 senaryo): başvuru sayfası = başvurulan içeriğin normal detay sayfası (16–16f: eylem satırı, gönderiye bağlı beğeni/kaydet/yorum, gönderi menüsü, İngilizce/mobil/tablet/koyu), Kaydedilenler'de gönderi kartı (16g), gönderiyi site içi mesajla paylaşma ve erişimsiz alıcı kartı (17, 17b). Ağ taklidi `mock-communities.mjs` artık koleksiyonları (`collections`, `collection_items`, gönderi `save_count`) da taklit eder. DB/RLS: `supabase/tests/community-post-save.sql`.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-community-posts.mjs   # 36/36 beklenir
```

## Topluluklar ana sayfası (`docs/history/185-*`)

`run-community-home.mjs` (29 senaryo): sekmeler (Gönderiler varsayılan; Yönettiklerim yalnız yöneticiye), Gönderiler akışı kapsamı (açık+kapalı üye; tamamen kapalı ve üye olunmayan yok) + keyset sayfalama + boş/hata durumları, "Sana uygun topluluklar" şeridi (≤10, tamamen kapalı/üye olunan yok, mobilde yatay kaydırma + sonraki kart görünür, tekrar azaltma, neden etiketleri, eylemler), "Tüm topluluklar" düğmesinin şeridin hemen altında olması, Keşfet akışı (kaynaklar, kopyasızlık, çeşitlilik, görüldü bildirimi ve yenilemede düşmesi), `/communities/all` (arama en üstte, kategori/sıralama/sayfalama, hata), davet ve başvurular (gelen başvurular), eski adresler, üyelik kalkınca akıştan düşme, ziyaretçi, İngilizce, mobil/tablet/koyu düzen. `run-communities.mjs` yeni sekme düzenine uyarlandı (61/61). **Sunucu kuralları `mock-communities.mjs`'te TAKLİT edilir**; gerçek kuralların doğrulaması `supabase/tests/community-home.sql`'dedir (39 kontrol). Gerçek Supabase'e KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-community-home.mjs   # 29/29 beklenir
```

Not: `run-community-home.mjs` ve `run-community-posts.mjs` aynı portu (4176) kullanır, `run-communities.mjs` ve `run-chat.mjs` da 4175'i; bunları paralel değil sırayla çalıştır.

## Profil koleksiyon halkaları (`docs/history/192-*`)

`run-profile-collections.mjs` (8 senaryo; 7–8 = profil bölüm menüsü grupları + Filtre simgesi, `docs/history/233-*`): başkasının/kendi profilinde herkese açık + boş olmayan koleksiyonların halka şeridi (özel koleksiyon sızmaz, bağlantı, kapak/simge karosu), koleksiyon yoksa şerit çizilmez, İngilizce etiket + 390px'te taşma yok. Ağ taklidi `mock.mjs` + dosya içi `db.extraRoutes` (`collections`, `collection_items`, `profiles?username=`). Gerçek Supabase'e KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-profile-collections.mjs   # 9/9 beklenir
```

## Hikâyeler (`docs/history/198-*`)

`run-stories.mjs` (ağ taklidi `mock-stories.mjs`, `db.extraRoutes`): Ana Sayfa şeridi (topluluk halkaları yok, görülmemiş önce, takip edilmeyen yok), görüntüleyici (dokun/klavye gezinmesi, kişi geçişi, ilk görülmemişten başlama, kaydırma konumu, görüntüleme kaydı bir kez), sahte saatle otomatik ilerleme + Boşluk/basılı tutma duraklatması, yatay kaydırma + aşağı çekip kapatma, tepki ver/değiştir/kaldır, özel yanıt → mesajlaşma + sohbet kartı, anket (oy/değiştir/yüzde) ve soru, sahip paneli (görüntüleyenler + tepki, yanıtlar, silme), oluşturucu (metin; çift tıklama tek hikâye; doğrulama; fotoğraf yükleme hatası → aynı yola tekrar; içerik türü baytlardan; taslak; `?link=`), `/stories?id=` gizliliği, profil avatar halkası + öne çıkan (öğeler kendi kitlesine göre), yeni öne çıkan, arşiv + saklama anahtarı, İngilizce/390px/koyu tema, misafir, masaüstü. Gerçek Supabase'e KARŞI DENENMEDİ — RLS/RPC doğrulaması `supabase/tests/stories.sql`'dedir.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-stories.mjs   # 21/21 beklenir
SHOT_DIR=/tmp/shots node tests/messaging-ui/run-stories.mjs   # ekran görüntüleriyle
```

## Odak (`docs/history/199-*`)

`run-focus-feed.mjs` (23 senaryo; 18–23 alttan açılan yorum sayfası, `docs/history/200-*`): `/focus` tam ekran sayfası — Ana Sayfa'da Akış yok, Kart | Izgara seçici ve yazma çubuğu yok, yan menüde ve telefon alt menüsünde Odak, üst/yan/alt menünün gizlenmesi, koyu sahne (açık temada da), klavye/tekerlek scroll-snap, tür başına slayt, video (sessiz otomatik oynatma, ses düğmesi, geçince durma) ve ses (oynat düğmesi) — yazarın `prompt_results` çıktısı, Medya süzgeci, gerçek `LikeButton` (+ geri alma), Kaydet/Paylaş pencereleri, yorum bağlantısı, "Promptu incele" + kopyalama sayacı, `feed_page` keyset sayfalama, kapat/Esc → geldiği sayfa, son açık gönderiye dönüş, misafir, 390px/820px, İngilizce, hareket azaltma. `feed_page`, içerik ve `prompt_results` satırları dosyanın içinde taklit edilir; oynatma `HTMLMediaElement.play/pause` taslağıyla sınanır. Gerçek Supabase'e/cihaza/medyaya KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-focus-feed.mjs   # 23/23 beklenir
```

## Keşfet sıkı üst (`docs/history/210-*`)

`run-discover.mjs` (`docs/history/451-*`): görünür başlık + haftanın sayıları; editoryal bölümler sırası (Gündemdeki konular → Popüler promptlar → yaratıcılar → Yükselen araçlar → Tüm paylaşımlar); büyüme yüzdesi gerçek sayılardan; Promptlar bölümünde editoryal yok; konu/araç kartı bağlantıları; trend boşken bölüm yok; Geri'de önbellekten; İngilizce; 1280px taşma yok. `mock.mjs` `following_activity_page`'i paketin `feed_page` taklidine köprüler. Gerçek Supabase'e KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-discover.mjs   # 8/8 beklenir
```

## Konu sayfaları (`docs/history/211-*`)

`run-topic-pages.mjs`: etiket / kategori / araç sayfası (kompakt bant, sayı, Takip Et/Paylaş, bölüm balonları, `feed_page` `p_tag`/`p_tool`/kategori), alt kategori geçişi, araç takibi + geri alma, misafirde giriş penceresi, gönderideki kategori/araç bağlantıları, eski `/search?type=&category=` ve `/discover?tool=` yönlendirmesi, bulunamayanlar, İngilizce, masaüstü. DB tarafı `supabase/tests/topic-pages.sql`. Gerçek Supabase'e KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-topic-pages.mjs   # 9/9 beklenir
```

## Topluluklar Albüm düzeni + sohbet menüsü konumu (`docs/history/212-*`)

`run-community-shelf.mjs` (7): başlıksız üst satır (arama + "+"), "Topluluklarım" rafı (kare kapak, "N yeni"/"99+ yeni", yeni olan önce, üye olunmayan yok, sayaç hatasında rozetsiz), balonda davet sayacı, tek satırlık davet kartı → Davetler, arama → `/communities/all?q=`, ziyaretçi, İngilizce + masaüstü. `run-chat-popovers.mjs` (10): uzun mesajda düğmeler görünen kısımda, emoji seçici büyüyünce yeniden yerleşir; ⋮ ve **uzun basma** (`docs/history/290-*`, CDP dokunma olaylarıyla) aynı mesaj sayfasını açar — en alttaki/en üstteki/ekrandan uzun mesajda sayfa ekrana sığar, görünüm daralınca yeniden yerleşir, kısa dokunuş ve kayan parmak açmaz, parmak kalkınca kapanmaz, Esc/boş alan kapatır, 6 hızlı emoji ile tepki verilir/geri alınır, masaüstünde ⋮ ve sağ tık. Gerçek iOS Safari (uzun basma, klavye, adres çubuğu) DENENMEDİ (görünüm yüksekliği küçültülerek ve CDP dokunmasıyla taklit edilir).

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-community-shelf.mjs   # 7/7 beklenir
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-chat-popovers.mjs     # 10/10 beklenir
node tests/messaging-ui/run-composer-emoji.mjs     # 6/6 beklenir (yazma alanı emoji paneli, docs/history/331-*)
node tests/messaging-ui/run-chat-keyboard.mjs     # 5/5 beklenir (klavyede sohbet paneli görünür alana oturur, docs/history/332-*)
```

## Promptly Spaces (`docs/history/213-*`)

`run-spaces.mjs` (32; 31–32 sade ana sayfa: bölüm menüsü, tür karoları, filtre sayfası, telefon, docs/history/231-*; 25–28 Albüm düzeni + keşif, docs/history/214-*): ilk Space boş durumu + oluşturma (şablon grupları, güvenli varsayılan Özel), liste (süzgeç RPC'ye, gecikmeli arama, liste görünümü, favori, davet kabul), ziyaretçi (yalnız herkese açık, oluştur giriş ister), görüntüleyicide Üyeler/düzenleme yok + gizli not görünmez, erişilemeyen Space, pano (sürükle → tek birleştirilmiş kayıt + ızgara + geri al; kayıt hatası + Tekrar dene; klavye itme + Delete + Ctrl+Z aynı kimlik; seçim kutusu + Grupla + çerçeve; görüntüleyici kaydetmez; dokunmatik kaydırma/kıstırma/dokunma + tam ekran; köşe tutamacı + oran), görseller (space-media klasörüne yükleme, kapalı kaynak yer tutucusu), palet (HEX normalleşir, geçersiz uyarı, görselden gerçek renk #6633cc; saydam görselde dürüst hata), gizli not, üye daveti + çevrilmiş hata, paylaşım bağlantısı (oluştur/iptal), bağlantı sayfası (geçerli/geçersiz/ziyaretçi — token giriş adresine konmaz), prompt detayından "Space'e ekle" (görsel + prompt kartı, metin kopyalanmaz) ve yineleme, İngilizce, 390 px taşma yok. Ayrıca `run-focus-feed.mjs` 24–25 (Odak'tan ve Ana Sayfa kartından ekleme; kart açılmaz) ve `run-stories.mjs` 21 (hikâye bağlantısından ekleme, pencere görüntüleyicinin üstünde, hikâye ilerlemez). Taklit: `mock-spaces.mjs` (yetki kuralının sadeleştirilmiş kopyası; asıl doğrulama `supabase/tests/spaces.sql`). Gerçek Supabase'e / iOS Safari'ye KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-spaces.mjs   # 32/32 beklenir
```

## Yatay şeritler (`docs/history/219-*`)

`run-hscroll.mjs` (5 senaryo): `ScrollRow` — tekerlekle yatay kaydırma (uçlarda sayfaya bırakma), fareyle sürükleme (bağlantıyı açmaz), ok düğmeleri + tek yönlü soluklaşma, profil sekmeleri (seçilen sekme görünür alana alınır), telefonda tekerleğin ele geçirilmemesi. Sentetik fare/tekerlek olaylarıyla; gerçek fareye/trackpad'e KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-hscroll.mjs   # 5/5 beklenir
```

## Ana Sayfa / Keşfet süzgeçleri (`docs/history/221-*`)

`run-feed-filters.mjs` (16 senaryo): Ana Sayfa sekmeleri (yalnız Sana özel + Takip Ettiklerim), tür çipleri, kronolojik Takip, takip edilenler süzgeci (kişi/etiket/araç → `feed_page` `p_authors/p_tags/p_tools`, hap kaldırma/temizleme, takip yazımı yok), süzgeç değişince imleç sıfırlanması, boş durum, misafir; Keşfet bölümleri, sıralama (`p_order`), bölüme göre süzgeç ve arama, AI Araçları/Etiketler/Topluluklar bölümleri, İngilizce + telefon. `feed_page` taklidi sunucu kuralını kabaca yineler (asıl doğrulama `supabase/tests/feed-filters.sql`). Statik HTML'e hidrasyondan önce dokunmak kaybolur: Ana Sayfa senaryoları `gotoHome` ile ilk akış isteğini bekler.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-feed-filters.mjs   # 19/19 beklenir
```

## Sana özel (`docs/history/222-*`)

`run-home-motion.mjs` (10 senaryo; `docs/history/209-*` + 222): canlı vitrin, Sana özel nedenleri (takip edilen kişi nedeni "Takip ettiğin … paylaştı" dahil, "Toplulukta öne çıkıyor"; docs/history/223-*), ilgi alanı çipleri akışta değil — "Yenile" + "Sana özel'i ayarla" satırı, ilk kullanım kartı, ilgi alanı seçince kartın kalkması + yeniden sıralama + kartların kayması, ayar penceresi, Yenile (yeni `p_as_of`), İngilizce, kart renkleri, kart → detay geçişi, hareket azaltma. Sıralamanın kendisi sunucu kuralıdır: `supabase/tests/for-you.sql`.

## Güvenlik/sosyal mantık sertleştirmesi (`docs/history/224-*`)

`run-safety.mjs`: veritabanı hata kodlarının (`rate_limit`, `interaction_blocked`, `self_like_not_allowed`) Türkçe/İngilizce toast olarak görünmesi (ham kod görünmez, bilinmeyen kodda toast yok), örnek hesap rozeti (profil bandı, TR+EN; gerçek hesapta yok), yorum kutusu `maxLength`. Ağ taklidi: `mock.mjs` (`is_demo` sütunu, `username=eq.` süzgeci). Gerçek Supabase'e KARŞI DENENMEDİ — kuralların kendisi `supabase/tests/safety-hardening.sql`'dedir.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-safety.mjs   # 18/18 beklenir
```



## Hazır ayarla dene (`docs/history/228-*`)

`run-preset-try.mjs` (10 senaryo; 3c/3d Studio'da Çalıştır / API seçenekleri + Yayınla, `docs/history/230-*`): prompt sayfasında birleşik Kopyala | Çalıştır + sayaçlı "Hazır ayarla dene" düğmesi (gömülü bölüm yok, `docs/history/229-*`), "Önerilen araç" satırı ve pencere içinde (aynı tür zorunlu, uyum sırası eşleşti → kısmen, neden satırları, son prompt kaynak renkleri, Midjourney alanı GPT Image'da kapalı, alan alan aç/kapa, Studio bağlantısı `?prompt=&preset=`), Studio'da prompt + hazır ayar birlikte (katman, uyum rozeti, kaldırınca prompt kalır), hazır ayar sayfasında "Bir promptla dene" seçicisi ("Uyumlu olanlar" süzgeci), telefon 390px, İngilizce. Hazır ayar/prompt satırları testin içinde (`presetRow` / `pr`); kategori kimlikleri GERÇEK taksonomi kimlikleridir (bilinmeyen kimlik prompt eşlenirken null olur). Gerçek Supabase'e KARŞI DENENMEDİ — kuralın kendisi `src/lib/preset-fit.test.ts`'tedir.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-preset-try.mjs   # 10/10 beklenir
```

Topluluklar sade düzen (`docs/history/232-*`): üst düzey sekmeler tek "Gönderiler ▾ / Akış ▾" menüsüdür; `run-communities` / `run-community-home` / `run-community-shelf` / `run-groups` içindeki `pickTab` / `hasTab` / `tabNames` / `optionText` yardımcıları menüyü açıp seçeneklere bakar (içteki alt sekmeler hâlâ `tab`). `run-communities` 34: arama simgesi + kontrol satırı (Kart/Izgara düğmesi yok).

## Prompt dışa / içe aktarma (`docs/history/250-*`)

`run-exchange.mjs` (38 senaryo; 36–38 toplu tür/kategori: önizleme yazmaz, iki adımlı onay, yazımdan önce yedek, geri al, 100'erli parça, yarıda kalma [`260-*`]; 11–12 başkasının promptu + atıf, 13–18 moderatör toplu yükleme, 19–24 toplu yönetim: etiketle listele, damla damla yayınla, onaylı silme, yarıda kalma; 25–27 silmeden önce etki sayımı + "etkileşimi olanları da sil" [`252-*`]; 28–30 Etiketle + yüklemede otomatik/önerilen etiket): Kütüphanem'de toplu dışa aktarma (JSON/Markdown/CSV dosyası GERÇEKTEN indirilir ve `src/lib/exchange` ile geri okunur; taslak + "Sadece ben" dahil, sayaç/yazar kimliği dosyada yok, `community_id is null` süzgeci), kartın ⋮ menüsünde tek prompt (dosya adı ASCII), içe aktarma (dosya seç → kuru çalıştırma → özet/satır durumları → onay → Taslaklar; dosyadaki yazar/durum/sayaç alanları RPC'ye gitmez), yinelenen/geçersiz kayıt, bozuk dosya mesajları, sunucu hatası (`rate_limit`, "eklendi" denmez), İngilizce, 390px. `import_prompts` RPC'sinin yanıtı burada TAKLİTTİR; gerçek kuralları `supabase/tests/import-prompts.sql` doğrular. Gerçek Supabase'e KARŞI DENENMEDİ.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-exchange.mjs   # 33/33 beklenir
DEBUG=1 ONLY="5" node tests/messaging-ui/run-exchange.mjs   # konsol/sayfa hatalarını yazdırır, yalnız "5" ile başlayan senaryo
```

## Workflow ↔ Space bağlantısı (`docs/history/261-*`, `262-*`)

`run-workflow-space.mjs` (28 senaryo, 262'de yeniden yazıldı: ayrı nesneler + Güncelle): panodaki workflow çerçevesi (akış diyagramı: adım/ok/içerik kartı/ilişki, katman bayrakları, erişilemeyen workflow), Space içinden "Workflow aktar" (yalnız kendi workflow'ların, önizleme, katman kutuları → gönderilen satır, tekrar aktarılamaz, izleyici aktaramaz), workflow sayfasındaki "Space panosu" önizlemesi (herkese açık / özel-ziyaretçi / özel-sahibi / çoklu Space + çip geçişi / bağ yok / gizli not sızmaz), workflow formunda "Space'te göster" (seçim notları, yayında öğe eklenir, mevcut bağ önceden dolu, kapatınca silinir), İngilizce, telefonda taşma yok. Ağ taklidi `mock-spaces.mjs` + test içi workflow uçları (`workflows`, `workflow_steps`, `content_relations`, `space_items`, `prompt_media`; `spaces` gömmesi içeren istek hata sayılır). Gerçek Supabase'e KARŞI DENENMEDİ — yetki kuralı `supabase/tests/space-workflow-flow.sql`'dedir.

```bash
npm i --no-save playwright            # repoya bağımlılık eklenmez
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
node tests/messaging-ui/run-workflow-space.mjs   # 28/28 beklenir
```


## Pano okları (`docs/history/262-*`)

`run-space-connectors.mjs` (15 senaryo): panoda ok çizme aracı (C, iki tıklama, Esc, çoklu seçimi bağla, telefonda dokunma), ok seçme/düzenleme (etiket, çizgi, ok başı, yol, renk, yönü çevir, sil), nesne taşınınca okun izlemesi, geri al/yinele, aynı çiftin tekrar bağlanamaması, İngilizce, telefonda taşma yok. DB tarafı `supabase/tests/space-connections.sql` (27).

```bash
node tests/messaging-ui/run-space-connectors.mjs   # 15/15 beklenir
```

## Pano araç seti (`docs/history/263-*`)

`run-space-board-tools.mjs` (11 senaryo): akıllı kılavuzlar (çıkar + hizalar, Alt'ta yok), Çoğalt / Ctrl+D / Ctrl+C-V (kopya + ok, tek adımda geri al, görsel çoğaltılamaz, izleyici yapamaz), mini harita (gezinme + tercih), Ctrl+F arama, İngilizce, telefon. Sayfa yüklenirken yerleşim kaydığı için sürükleme testleri konumu `settled()` ile sabitlenene dek bekler.

```bash
node tests/messaging-ui/run-space-board-tools.mjs   # 11/11 beklenir
```

## Sohbet "+" menüsü ve Kişi bilgisi (`docs/history/268-*`)

`run-chat-library.mjs` (14 senaryo): "+" alt sayfası (fotoğraf yükle → dosya seçici, prompt içe aktar → içe aktarma penceresi, kütüphaneden paylaş: Prompt/İstek/Workflow/Hazır ayar/Space), seçici (yalnız herkese açık içerik, tür sekmesi, tek seçim, "Ekle" → `?share<Tür>Id=` → banner → gönderim: `shared_prompt_id` / başlık + bağlantı bloğu / Space kartı, vazgeçme), Kişi bilgisi (avatar/ad/@kullanıcıadı, fotoğraflar + görünmeyen mesajın fotoğrafının gösterilmemesi, Ara/Profil, arşivle/temizle/sil onayları, iki adımlı engelleme, grup sohbetinde açılmaması, İngilizce, masaüstünde sağ panel). Space uçları testte küçük bir `context.route` ile taklit edilir (`setupSpaces` ile `setupCommunities` aynı `db.extraRoutes` kancasını kullandığı için birlikte kurulamaz). Gerçek Supabase'e KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium/chrome-linux/chrome node tests/messaging-ui/run-chat-library.mjs   # 14/14 beklenir
```

## İlgimi çekiyor / çekmiyor (`docs/history/275-*`)

`run-interest.mjs` (12 senaryo): Sana özel'de 7. gönderinin altında "Bu gönderi ilgini çekiyor mu?" kartı (iki düğme + ✕), cevap → `set_content_interest` gövdesi + teşekkür + kaybolma, "çekmiyor" → "Geri al" notu, ⋮ menüsündeki iki cevap (seçili işaretli, tekrar basınca geri alma), kendi gönderide yok, RPC hatasında geri alma + uyarı, ✕ ile 6 saatlik duraklatma, Takip Ettiklerim'de ve misafirde yok, Keşfet (gönderiyi gizlemez, önceden cevaplanmış seçili gelir), İngilizce + masaüstü taşma. Ağ taklidi: test içindeki küçük `context.route` (`content_interest` GET) + `db.rpc.set_content_interest`. Gerçek Supabase'e KARŞI DENENMEDİ — cevabın sıralamaya etkisi `supabase/tests/content-interest.sql`'dedir.

```bash
npm i --no-save playwright
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-interest.mjs   # 12/12 beklenir
```

## Kaydırırken kayma (`docs/history/276-*`)

`run-feed-scroll.mjs` (3 senaryo): Sana özel'de 60 gönderi 18'erli sayfalarla yüklenir; telefonda kaydırıp sonraki sayfalar gelince kartlara yeniden dizilme (FLIP) animasyonu uygulanmaz (`Element.prototype.animate` sayılır), önceki kartların sayfa konumu değişmez, masaüstü iki sütunda ilk sayfanın kartları sütun/konum değiştirmez. Ağ taklitli; gerçek Supabase'e / cihaza KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-feed-scroll.mjs   # 3/3 beklenir
```

## Kart başlığı her zaman görünür (`docs/history/277-*`)

`run-card-title.mjs` (4 senaryo): görsel prompt kartında "GÖRSEL PROMPT · araç" + başlık üzerine gelmeden görünür (telefon), "@kullanıcı · zaman" resme yazılmaz, çok görselli kartın "+N" çipi sol üstte ve başlıkla çakışmaz, masaüstünde hover düzeni oynatmaz, İngilizce. Ağ taklitli; gerçek cihaza KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-card-title.mjs   # 4/4 beklenir
```


## Takip edilecek kişiler şeridi (`docs/history/285-*`)

`run-creator-suggestions.mjs` (15 senaryo): Ana Sayfa'da şeridin 12. gönderiden sonra çıkması (ve 45 gönderide 12. + 42.; ikinci şeritte tekrar yok), her neden cümlesi (ortak takip, beğenilen yazar, etiket, araç, yedek), örnek hesap rozeti, "ilgini çekiyor mu?" kartıyla birlikte, iki sekmede tek `suggest_creators` isteği, karttaki ✕ (`dismiss_creator_suggestion` gövdesi, hata → kişi geri gelir + uyarı), başlıktaki ✕ (6 saatlik duraklama, yenilenince istek yok, süre dolunca geri), öneri yok/hata/12'den az gönderi, misafir, İngilizce + masaüstü taşma, tablet genişliği, `/discover?section=creators`. Ağ taklidi: `db.rpc.suggest_creators` / `dismiss_creator_suggestion` + `profiles?id=in.(…)` rotası. Gerçek Supabase'e KARŞI DENENMEDİ — kişilerin kimler olduğu `supabase/tests/creator-suggestions.sql`'dedir.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-creator-suggestions.mjs   # 15/15 beklenir
```


## Prompt metni tam ekran yazma (`docs/history/288-*`)

`run-prompt-fullscreen.mjs` (10 senaryo): formdaki "Tam ekran" düğmesi + katman (başlık, sayaç, sabit satır), imleç kelimedeyken düğmenin kelimenin tamamını göstermesi ve dönüştürmesi + Geri al, seçili ifade, boşlukta pasif / seçimde `{ }` engeli, jetonda "Değişkeni düzenle" (pencere katmanın üstünde), aynı adlı değişkene bağlanma, Hazır ayarlar panelinin katmanın üstüne açılması + Escape sırası, İngilizce, mobil (taşma yok, sabit satır kaymıyor). Ağ taklitli. **Bu oturumda ÇALIŞTIRILAMADI** (npm registry'ye erişim yok); ilk koşuda selector/zamanlama ayarı gerekebilir. Gerçek telefon klavyesine KARŞI DENENMEDİ.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-prompt-fullscreen.mjs   # 10/10 beklenir
```

## Kartlarda kendiliğinden oynatma (`docs/history/292-*`)

`run-card-autoplay.mjs`: Ana Sayfa kartlarında video (sessiz) / ses (sesle) ekranın ortasındaki kartta kendiliğinden oynar, aynı anda tek kart, ortadaki durdur/başlat düğmesi yazıyı açmaz,
ilerleme çubuğu yok, görsel/uzak kart medya kurmaz, tarayıcı sesi reddederse düğme bekler, hareketi azalt. `HTMLMediaElement.play/pause` taslaklanır; gerçek video/ses çözülmez.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-card-autoplay.mjs   # 7/7 beklenir
```

## Yasal bağlantılar + "Koşullar güncellendi" bandı (`docs/history/300-*`)

`run-legal-notice.mjs`: bant (gecikmeyle çıkış, "Tamam"/"Koşulları oku"/`/terms`'i açma = görüldü, yeniden yüklemede dönmez, yürürlükten sonra açılan hesap ve ziyaretçi görmez, İngilizce, telefonda alt menüyle çakışmaz, yazma ekranı/hikâye açıkken gizli) ve bağlantılar (geniş kenar çubuğu, Ayarlar → Yasal, telefonda hesap menüsü). Ağ taklitli; gerçek cihaza KARŞI DENENMEDİ. CI'ın hızlı kesitine eklenmedi.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-legal-notice.mjs   # 14/14 beklenir
```

`run-developers.mjs`: `/developers` sayfası (MCP adresi + araçlar + kurallar, API örnekleri + OpenAPI bağlantısı, kopyalama panoya yazar, ziyaretçi, İngilizce, telefonda taşma yok) ve bağlantıları (kenar çubuğu, Ayarlar, telefonda hesap menüsü); `docs/history/319-*` ile altı bölüm (sıra, üstte içindekiler yok), sabit önceki/sonraki şeridi (▲▼, liste, Esc, başlangıç kartları, sayfa sonu, telefonda alt menü üstünde, İngilizce) ve ortak bağlama sihirbazı. Sihirbaz/izin ekranı/bağlı uygulamalar ayrıca `run-settings.mjs` (8/8b/9/10) ve `run-oauth-connect.mjs` (3/3b/13/15) içindedir. Derleme adresi `https://example.supabase.co` olmalı (CI ile aynı). Ağ taklitli; gerçek cihaza KARŞI DENENMEDİ. CI'ın hızlı kesitine eklenmedi.

```
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-developers.mjs   # 23/23 beklenir
```

## Oturum dayanıklılığı (`docs/history/320-*`)

`run-auth-storage.mjs` (5 senaryo): Safari'deki "kendiliğinden çıkış" hatasının taklidi — `localStorage` yazması `QuotaExceededError` verirken yenileme fırtınası yok + girişli kalır + tek uyarı + yenilemeden sonra oturum korunur; yenilemede 429 oturumu silmez ve ağa art arda gitmez; gerçek geçersiz belirteç (400) hâlâ çıkış yaptırır; İngilizce uyarı. Yenileme ucu `context.route` ile taklit edilir. **Eski istemciyle (düzeltme çıkarılınca) 2 ve 3 numaralı senaryolar KIRILIR** (doğrulandı). Gerçek Safari'ye KARŞI DENENMEDİ (taklit Chromium).

```
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-auth-storage.mjs   # 5/5 beklenir
```

## Yorumda fotoğraf · GIF · içerik eki ve mesajda GIF (`docs/history/308-*`)

`run-comment-extras.mjs` (19 senaryo; 17–19 düzenleme: mevcut GIF/fotoğraf/ek ile açılır, değiştirilir/kaldırılır, PATCH altı sütunu yazar, eski fotoğraf dosyası silinir, yalnız ekli yorumun metni boşaltılır): yazma çubuğunda Fotoğraf · GIF · İçerik düğmeleri; GIF seçici (trend/arama/konu çipi/kendiliğinden sayfalama/yinelenen yok/GIPHY ibaresi), seçince önizleme ve METİNSİZ gönderim (`media_kind=gif`, `media_ref`), fotoğraf (önizlenir, gönderimde `comment-media/<ben>/<uuid>.png` yüklenir, imzalı adresle görünür, ortak/`public` adres hiç istenmez), yanlış dosya türü, fotoğraf↔GIF tek görsel kuralı, içerik seçici (Benimkiler/Kaydettiklerim, İstek/Space'te kaydedilenler yok), küçük önizleme kartı (taslak bağlantı değil; kayıtlı olan bağlantı), kartların SAYFA BAŞINA TEK sorguyla okunması + okunamayan/sonradan özel yapılan içeriğin "gizli" kartı (başlık sızmaz), yanıt kutusunda aynı düğmeler (`parent_id`), ek kaldırma, sunucu `attachment_not_public` hatası (yazı + ek korunur), 390 px taşma yok + düğmeler ≥36 px, İngilizce; mesajda "+ → GIF" (`attachments[{path:"giphy:<kimlik>"}]`, dosya yüklenmez/imzalanmaz, balonda GIF rozeti ve GERÇEKTEN çizilmiş görsel, taslak metin korunur, İngilizce). GIPHY ve Supabase TAKLİTTİR (gerçek GIPHY'ye KARŞI DENENMEDİ); veritabanı kuralları `supabase/tests/comment-media.sql`'dedir. **Derleme GIPHY anahtarıyla alınmalıdır** (seçici anahtarsız "yapılandırılmadı" der):

```bash
NEXT_PUBLIC_GIPHY_API_KEY=test-key NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-comment-extras.mjs   # 19/19 beklenir
SHOTS=/tmp/shots node tests/messaging-ui/run-comment-extras.mjs   # ekran görüntüleri
```

## Bildirim merkezi (`docs/history/326-*`)

`run-notifications.mjs`: zil rozeti (kart sayısı), zilin altında hızlı eylemli panel (konum/ok/Esc/dışarı tıklama), sunucu gruplaması ("Amy, Carol ve 1 kişi daha"), hızlı beğen + tepki değiştirme/geri alma, satır içi yanıt, takip-geri, öneri farkı + kabul/reddet, mesaj isteği, kilometre taşı, gerçek zamanlı "N yeni" hapı (liste yeniden dizilmez), bölünmüş gelen kutusu + `?n=`, sessize al / ertele / tür kapat, silme + geri al (5 sn), süzgeç menüsü (sunucuda), sayfa sayfa yükleme, mobil genişleyen kart + tam sayfa detay, İngilizce, koyu tema + J/K/E kısayolları, Ayarlar → Bildirimler, ardından (327) emoji seçicisi kartta açılır/ayrıntıda açık gelir, yorum ek önizlemesi (1 ek / 2 ek), "Sesi aç" durumu + kişi ⋮ menüsü, tam sayfa ayrıntıda onay penceresi ve yanıt kutusu yerleşimi (34 senaryo beklenir). RPC'ler dosyada JS ile taklit edilir (`makeNotifications`); asıl SQL doğrulaması `supabase/tests/notification-center.sql`'dedir. Gerçek Supabase'e/Realtime'a KARŞI DENENMEDİ.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-notifications.mjs   # 30/30 beklenir
```


### Yorum tepkileri (`docs/history/327-*`)

`run-comment-reactions.mjs`: prompt sayfasındaki yorum dizisi gönderideki tepki sistemini kullanır — kalbe dokununca altı emojili seçici, seçilen emoji kalbin yerine geçer, sayı toplamdır (başkalarının tepkileri dahil), en çok verilen emojiler yığında, yığın "Tepkiler" penceresini açar, mobilde seçici ekrana sığar. Sayılar `comment_reaction_counts` RPC'sinden taklit edilir; SQL doğrulaması `supabase/tests/comment-reaction-counts.sql`'dedir. Gerçek Supabase'e KARŞI DENENMEDİ.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-comment-reactions.mjs   # 4/4 beklenir
```

## Mesajlar dock'u (`docs/history/328-*`)

`run-message-dock.mjs` (17 senaryo): büyük ekranda (≥ lg) sağ altta sabit hap + okunmamış sohbet sayısı, panelin sağ altta açılması (modal değil, adres değişmez), panelde sohbet açma/mesaj gönderme, sayfa değişince kalma, küçült/odak/geri, "Tam sayfada aç", üst menü simgesi, `/messages`'ta/tablette/telefonda/ziyaretçide dock yok, 1023↔1024 eşiği (canlı yeniden boyutlama), mesaj istekleri, arama, yeni sohbet (var olan kişi / taslak / ilk mesajla oluşma), İngilizce, yazma ekranında gizlenme, koyu tema + taşma. Ağ taklidi `mock.mjs`. Gerçek Supabase'e/Realtime'a/cihaza KARŞI DENENMEDİ.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-message-dock.mjs   # 17/17 beklenir (port 4198)
```

## Çevrimiçi durum, son görülme ve gizlilik (`docs/history/329-*`)

`run-presence.mjs` (**25 senaryo**, çok oturum): Ayarlar → Gizlilik (Otomatik/Görünmez + kitle), hesap menüsünden hızlı Görünmez, sohbet listesi/başlık/Kişi bilgisi/dock'ta nokta ve "Çevrimiçi"/"Son görülme", görünmez olunca ANINDA sönme, karşılıklılık (gizleyen hiç istek atmaz), iki yönlü engel, "Karşılıklı takip" kitlesi + yetkisiz doğrudan kanal katılımının reddi, çok sekme, bağlantı kopması → son görülmeye düşüş + geri çekilmeyle yeniden katılım, yeni sohbette çevrimiçi önce, topluluk sohbeti "N çevrimiçi" + bilgi sayfası, Üyeler "Çevrimiçi" süzgeci, Hakkında'da yönetim ekibi, etkinlik katılımcıları, davet sayfası (yalnız herkese açık), kartlarda toplu sayı çağrısı, profil noktası (hikâye halkasının dışında), Telegram odağı, ziyaretçi (sıfır istek), İngilizce, telefon (iPhone 13) ve tablet koyu tema. `realtime-hub.mjs` presence protokolünü (track/untrack, `presence_state`/`presence_diff`, `authorizeWrite`, `kick`) taklit eder; `mock-presence.mjs` SQL kurallarının aynasıdır. Gerçek Supabase/Realtime/Telegram/cihaza KARŞI DENENMEDİ — DB/RLS/RPC doğrulaması `supabase/tests/presence.sql`'dedir.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-presence.mjs   # 25/25 beklenir
```

## "Çalıştı mı?" rozeti + oydan sonra davet (`docs/history/341-*`)

`run-works-badges.mjs` (14 senaryo): oydan sonra isteğe bağlı davet ("Çalışmadı" = belirgin yorum kutusu ve sonuç önerisi YOK, "Çalıştı" = sönük + "Sonucunu paylaş" öne çıkar, "Şimdi değil"/geri alma daveti kapatır, oy durur), yazılan yorumun yeniden yüklemeden listeye eklenmesi ve yazarın oyunun rozet olarak yanında durması, yorumlarda ✓/✗ rozeti (oy vermemişte yok; TEK toplu `prompt_works_for_users` çağrısı), ziyaretçi de görür, kendi oyum rozeti anında değiştirir/kaldırır, sonuç kartında rozet, sonuç penceresinde BOŞ gelen "Çalıştı olarak da işaretle" kutusu (işaretlenince `set_prompt_works(true)`, işaretlenmezse oy yazılmaz; oy varsa not, oy veremeyende hiçbiri), rozet okuması 500 verirse sessiz kalır, İngilizce, 390 px taşma yok. Ağ taklitli; gerçek Supabase'e KARŞI DENENMEDİ — gizlilik/erişim kuralları `supabase/tests/prompt-works-for-users.sql`'dedir.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-works-badges.mjs   # 14/14 beklenir
```

## Ekip kütüphanesi — KALDIRILDI (`docs/history/362-*`)

Ekip kütüphanesi, onay akışı ve ekip API/MCP PR-C ile kalktı; eski `run-space-library`/`run-team-spaces`/`run-teams` paketleri silindi. Ekip arayüzü artık `run-team-hub.mjs` ve `run-team-projects.mjs` ile sınanır.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
```

## Topluluk sohbet odaları (`docs/history/352-*`)

`run-rooms.mjs` (29 senaryo): Mesajlar çipleri (Tümü · Kişisel · Topluluk · Ekip, boş durum), topluluk satırında `# oda` etiketi + ok, sohbet merkezi (bölümler, rozet, kilit, yetkiye göre Oda Ekle), oda sohbeti (çip, başlık, yalnız açık odanın mesajları, başlıktan merkeze), oda değiştirici (arama, geçiş), gönderme (`room_id`), salt okunur oda, okundu imleci, sessize alma, oda ekle/düzenle formu (doğrulama, "ne olacak" cümlesi, RPC parametreleri, aynı ad hatası), yönetim (sayaç, sıralama, arşiv, silme yalnız sahip, Bölüme taşı, 20 sınırı), masaüstü oda ağacı + "Bu oda" paneli, sohbet sabitleme, İngilizce, mobil taşma, eski veritabanı geri dönüşü. Ağ taklidi `mock-rooms.mjs` (`db.rpc` geçersiz kılmaları + `db.addRoom`); gerçek kurallar `supabase/tests/community-rooms.sql`'dedir. Gerçek Supabase'e KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-rooms.mjs   # 29/29 beklenir (port 4179)
```


## Ekip projeleri v2 (`docs/history/362-*`)

`run-team-projects.mjs`: Projeler sekmesi, proje/dosya/pano sayfaları, alan görünümü (mevcut Space sağlayıcısı + `mock-spaces.mjs`: `addSpace(…, { teamId, teamProjectId, teamFileId })`, `addItem(…, { rev_state, rev_note, created_by })`), onay paneli, değişiklik önerisi, lider onay kuyruğu, proje sohbeti grubu, İngilizce ve telefon. Ağ taklitli; gerçek Supabase'e KARŞI DENENMEDİ — kurallar `supabase/tests/team-projects-v2.sql` ve `team-project-review.sql`.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium/chrome node tests/messaging-ui/run-team-projects.mjs   # 17/17 beklenir
```

## Ekip panosu (`docs/history/367-*`)

`run-team-board.mjs` (19 senaryo): tam tuval düzeni (bant/sekme yok, sol menü yerinde), pano değiştirici (öğeler karışmaz), genel bakış, yeni/yeniden adlandır/çoğalt/kaldır, Ekle menüsü, panoya taşı/kopyala, konumlu yorum paneli (Açık/Çözüldü, yer göster, çözüldü, yanıt, yazma, `?comment=`), Paylaş + JSON dışa aktarma, çerçeve/metin/şekil/kalem, sunum, görüntüleyici, telefon (alt menü görünür), tablet, İngilizce. `SHOTS=<klasör> ONLY="s-" node tests/messaging-ui/run-team-board.mjs` üç ekran boyutunda görüntü alır. Ağ taklidi: `db.rpc` geçersiz kılmaları + `db.extraRoutes` ile `space_pin_comments`. Gerçek Supabase'e KARŞI DENENMEDİ — kurallar `supabase/tests/team-board-group.sql`.

```bash
node tests/messaging-ui/run-team-board.mjs   # 19/19 beklenir
```

## Ekip/topluluk sohbet sayfaları ve hiyerarşik sessize alma (`docs/history/369-*`)

`run-team-chat-hub.mjs` (12 senaryo): Mesajlar'da ekip tek satır (yığılmış simge, kanal adları, ›) → ekip sayfası → proje sayfası → sohbet (çip satırı yok, geri sayfaya döner), ekibi/projeyi sessize alma (`team_set_mute`, satırlarda kaynak etiketi, okunmamış rozeti kalkar), kanal bilgisinde miras bandı + "sesini aç", lider/düzenleyici yetkisi, projeye kanal ekleme, "Sohbeti olmayan dosyalar" + "Sohbet oluştur", yeni dosya sohbet sorusu (varsayılan kapalı), İngilizce. Ağ taklidi `seed()` içindeki `st` nesnesidir (sessizlik durumu). Gerçek Supabase'e KARŞI DENENMEDİ — kurallar `supabase/tests/team-chat-hierarchy.sql`'dedir.

```bash
CHROMIUM_PATH=... node tests/messaging-ui/run-team-chat-hub.mjs   # 12/12 beklenir
```

## Ekip dosyası asıl / pano yansıma (`docs/history/376-*`)

`run-team-projects.mjs` (52 senaryo): Ekle menüsü (Oluştur · Seç satırları), 32b oluşturma ekranı ekip bağlamı + hedef kartı, 32c iki sekmeli içerik seçici (`search_content` yazar-hariç imzası, `team_attach_content`), 32d panodaki yansımada "Panodan kaldır" / "Dosyadan sil", 43–44b çok panolu "Panoya ekle" (`team_board_place_items`); `run-team-board.mjs` 5/5b panoda aynı satırlar + seçici (`p_board`). `mock-spaces.mjs` `file_item_id` taşır; seçici/yerleşim okumaları için senaryolar `db.extraRoutes` zincirler. Veritabanı tarafı: `supabase/tests/team-file-items.sql`, `team-content-isolation.sql`.

```bash
npm i --no-save playwright
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npx next build --webpack
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-team-projects.mjs   # 52/52 beklenir
```

## Kanal listesi sohbet listesi gibi (`docs/history/381-*`)

`run-team-chat-hub.mjs` (senaryo 13–20) ve `run-rooms.mjs` (12–12e): ekip/proje/topluluk kanal listesi bilgisayarda SOL SÜTUNDA sohbet listesinin yerini alır (sağ bölme hep sohbet; ekipte kanal seçili değilse varsayılan kanal açılır, `?id=` bağlantısında da sütun kanal listesidir), telefonda aynı liste sayfa; sohbet listesiyle aynı arama, ⋮ menüsü (Kanal seç · Tümü okundu) ve seçim modu (Sabitle · Okundu · Sessize al · Sil; Sil yalnız yetkiliye, varsayılan/ana kanal ve proje kilitli). Ağ taklidi: `mock-rooms.mjs` (`set_room_pinned`, `my_room_pins`) + ekip RPC'leri `run-team-chat-hub.mjs` içinde (`team_set_channel_notify`, `team_delete_channel`). DB tarafı `supabase/tests/room-pins.sql` (10/10). Gerçek Supabase'e KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-team-chat-hub.mjs   # 20/20 beklenir
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-rooms.mjs            # 33/33 beklenir
```

## Dock'ta kanal listesi (`docs/history/382-*`)

`run-team-chat-hub.mjs` 21–23 ve `run-rooms.mjs` 12f: Mesajlar dock'unda ekip/proje/topluluk satırı panelin içinde sade kanal/oda listesine (başlık + arama + düz satırlar) açılır, kanal sohbeti panelde açar, ‹ bir üst seviyedir, sohbetin üstünde çip satırı yoktur. Gerçek Supabase'e KARŞI DENENMEDİ.

## Yorum sıralaması · sabit yorum (`docs/history/385-*`)

`run-comment-order.mjs` (9 senaryo): varsayılan sıra EN YENİ (kısa açılışta en yeni 3, "Tümünü gör" en eskiyi açar), sıralama çipleri (tablet/masaüstü; telefonda alt sayfa menüsü) (En eski / En beğenilen → `order=` sunucuya gider, liste yeniden dizilir), içerik sahibi sabitler (en üste çıkar, etiket, yenilemeden sonra da başta, ikinciyi sabitlemek ilkini düşürür, kaldırma), sahip olmayan "Sabitle" görmez + "Yazar" rozeti, sabitleme hatasında iyimser sabit geri alınır, "N yeni yorum" hapı (`page.clock` ile 45 sn yoklama, HEAD sayımı), İngilizce, telefonda alt sayfa menüsü + taşma yok. Ağ taklidi `mock-communities.mjs` (`prompt_comments` sıralaması + `rpc/set_comment_pinned`). Gerçek Supabase'e KARŞI DENENMEDİ; veritabanı kuralları `supabase/tests/comment-pin.sql`'dedir.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium/chrome-linux/chrome node tests/messaging-ui/run-comment-order.mjs   # 9/9 beklenir
```

## Ortak koleksiyon (`docs/history/386-*`)

`run-collab-collections.mjs` (20 senaryo): sahip/ortak/ziyaretçi/yabancı rolleri (Ortak etiketi, iki sekme, "X ekledi" satırları, **içeriği yalnız ekleyen kaldırır**), özel ortak koleksiyonun ortak olmayana görünmemesi, Ortaklar sekmesi (davet → kullanıcı adıyla RPC, hata mesajı, geri çekme, ortağı çıkar iki seçenek, ayrıl), "İçerik ekle", sıradan koleksiyonu ortak yapma (ortak olamayacak içerik uyarısı + "Çıkar"), `/saved` davet şeridi ve raf etiketi, kaydet penceresinde kilitli satır, profil, İngilizce, telefon taşma, koyu tema. Ağ taklidi testin içindedir (`withCollab`: RLS/tetikleyici kurallarının istemciyi ilgilendiren kısmı). Gerçek Supabase'e KARŞI DENENMEDİ — DB tarafı `supabase/tests/collaborative-collections.sql`.

```bash
node tests/messaging-ui/run-collab-collections.mjs   # 20/20 beklenir
```



## Gezinme yerleşimi (`docs/history/387-*`)

`run-nav-layout.mjs` (17 senaryo; «Sen» ayrıntısı `run-avatar-menu.mjs`, 21 senaryo, `docs/history/528-*`): masaüstü kenar çubuğu (gruplar, «Sen» kartı YOK, Odak/mesaj üst çubukta, **Mesajlar hapı kalır**), tablet etiketli ray, üst çubuğun sağındaki avatar (telefonda tam ekran sayfa, tablet/masaüstünde açılır panel), telefon alt çubuk (Odak yok), çubuk göstergesi, misafir (giriş yuvası, Yasal bağlantıları kenar çubuğunda), İngilizce. Kenar çubuğu, ray ve alt çubuk DOM'da birlikte durur: seçicilerde `:visible` kullan. Gerçek cihaza/iOS Safari'ye KARŞI DENENMEDİ.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npx next build --webpack   # Turbopack bu sandbox'ta Google yazı tipinde takılabilir
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-nav-layout.mjs   # 17/17 beklenir
SHOTS=/tmp/nav-shots node tests/messaging-ui/run-nav-layout.mjs   # ekran görüntüleri
```

## Skill paketi ve gelişmiş editör (`docs/history/389-*`)

`run-skills-package.mjs` (23 senaryo): kolay mod bozulmadı, gelişmiş mod bölümleri, **ad yokken dosya yüklenmez / ad verilince taslak kendiliğinden açılır**, kötü dosyaların (ELF, iç içe ZIP, geçersiz JSON, .exe) yüklemeden reddi ve sebebin satırda görünmesi, betik klasörü uyarısı + "Betik" rozeti, tam ekran düzenleyici (yeni dosya, canlı güvenli Markdown önizlemesi — `<script>` ve `javascript:` bağlantısı çalışmaz/çizilmez, JSON hatasında Kaydet kapalı, kaydedilmemiş değişiklik sorusu, masaüstünde `role="tree"` + üç bölme, telefonda dosya seçici + sekmeler), var olan dosyayı düzenleme/değiştirme/silme, sürüm yayını (ilk 1.0.0, sürüm önerisi, ZORUNLU değişiklik notu, 1.10.0 > 1.1.0, uyarı onayı sonrası **aynı `client_token`** ile yeniden gönderme, doğrulama hatası/servis yok mesajı), detay sayfası (ZIP birincil eylem, sürümler, manifest + betik uyarısı, kullanımdan kaldır, imzalı adresten eski sürümü indirme), ZIP içe aktarma (zip slip + ELF raporu, yazar/sürüm dosyadan alınmaz), İngilizce, telefon taşması. Ağ taklidi testin içindedir (`withSkills` + `installSkillRoutes`: `skills`/`skill_files`/`skill_versions`/`skill_relations`, `skill-files` Storage yüklemesi/indirmesi/imzası ve Edge Function `skill-package`). **Gerçek Supabase'e / Storage'a / Edge Function'a KARŞI DENENMEDİ** — DB kuralları `supabase/tests/skills-package.sql`, paket kuralları `src/lib/skills/*.test.ts`.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy NEXT_PUBLIC_SKILLS_ENABLED=true npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node tests/messaging-ui/run-skills-package.mjs   # 23/23 beklenir (port 4189)
```

`run-skills-social.mjs` (11 senaryo): yayında + herkese açık Skill'de beğeni/yorum sayaçları + İstatistik + yorum bölümü, taslakta "yayınlanınca açılır" notu (beğeni/yorum yok), tepkinin `prompt_likes`'a **`skill_id`** ile yazılması (seçilen tepki sütunlu, başka hedef sütunu boş), yorumun `prompt_comments`'a `skill_id` ile yazılıp listede görünmesi, ⋮ menüsünde Şikâyet penceresi (yalnız başkasının Skill'inde), listedeki kartta sayaçlar, profilde "Skill'ler" bölümü (ziyaretçi yalnız yayındakini, sahibi taslağı da görür), İngilizce, telefon taşması. Ağ taklidi testin içindedir. **Gerçek Supabase'e / Realtime'a / cihaza KARŞI DENENMEDİ** — DB kuralları `supabase/tests/skills-social.sql`.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy NEXT_PUBLIC_SKILLS_ENABLED=true npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-skills-social.mjs   # 11/11 beklenir (port 4190)
```

## Chrome uzantısı kartı (`docs/history/429-*`)

`run-extension-card.mjs`: Ayarlar → Geliştirici → "Chrome uzantısı" kartı — sürüm uzantının manifestinden, indirme bağlantısı gerçek zip'e gider (içerik doğrulanır, `tests/` yok), `chrome://extensions` kopyalanabilir blok (asla bağlantı değil), kullanım + izin metinleri, "Bağlı uygulamalar" bağlantısı, İngilizce (çeviri parametreleri dolu), telefonda taşma yok. Derleme `npm run build` ile zip'i üretir. Uzantının KENDİSİ bu pakette değil, `promptly-extension/tests/e2e/run.mjs` ile gerçek Chromium'da sınanır.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-extension-card.mjs   # 6/6 beklenir
```

## Canlı bildirim kartı (`docs/history/434-*`)

`run-live-toasts.mjs`: sitedeyken Realtime `notifications` INSERT'i gelince üst köşede kart (bilgisayar sağ üst / telefon üstten), 5 sn'de kapanma + üstüne gelince/basılı tutunca duraklama, aynı içeriğe gelen beğenilerin birleşmesi, en çok 3 kart, ✕/Esc, dokununca okundu + hedef sayfa, Yanıtla/Takip et, gösterilmeme kuralları (bildirimler sayfası, zil paneli, o sohbet, haftalık özet, ertelenmiş, okunmuş), Ayarlar → Bildirimler anahtarı (kalıcılık), İngilizce, hareketi azalt, koyu tema/tablet, bozuk yük (19/19 beklenir). Realtime `realtime-hub.mjs` ile taklit edilir; gerçek Supabase'e/Realtime'a KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-live-toasts.mjs   # 19/19 beklenir
```

## Canlı bildirim ek özellikleri (`docs/history/435-*`)

`run-live-notify-extras.mjs`: tür grubu anahtarları, Rahatsız etme kartı (RPC ile kaydet, hata, saat dilimi) ve sessiz saatte kart/ses yok, bildirim sesi (AudioContext taklidi), sekme başlığı + simge rozeti, yoğunlukta özet kartı (bilgisayar/telefon), kilometre taşı kutlama kartı, kartın içinden yanıt (yorum + mesaj) ve hızlı tepki, Ana Sayfa "N yeni gönderi" hapı, İngilizce, koyu tema (21/21 beklenir). Sessiz saat SQL'i `supabase/tests/notification-quiet-hours.sql`'dedir. Gerçek Supabase'e/Realtime'a KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-live-notify-extras.mjs   # 21/21 beklenir
SHOT_DIR=/tmp/shots node tests/messaging-ui/run-live-notify-extras.mjs   # ekran görüntüleri (isteğe bağlı)
```

## Prompt değişkenleri: tek dokunuşla tanımlama + örnek değerler (docs/history/439-*)

`run-variable-define.mjs` (6 senaryo): metinde tanımsız `{jeton` için uyarının yanında "Tümünü tanımla (N)" (JSON/kod parantezi sayılmaz, tıklayınca değişkenler oluşur, tamamı tanımlıysa uyarı kalkar), metin değişkeninde "Örnek değerler" (düzenleme penceresinde yazılır, Önizlemede çip olur, çip doldurur, serbest yazma sürer, virgül yazarken kaybolmaz, boşsa çip alanı çizilmez), etiketlerde `time_of_day` → "time of day", İngilizce ve mobil (taşma yok, düğme ≥36px). Ağ taklitli; gerçek Supabase'e KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-variable-define.mjs   # 6/6 beklenir
SHOTS=/tmp/shots node tests/messaging-ui/run-variable-define.mjs                          # ekran görüntüleri (isteğe bağlı)
```

## 1-1 sesli/görüntülü arama (`docs/history/449-*`)

`run-calls.mjs` (22 senaryo): iki ayrı tarayıcı bağlamı (Alice = ME, Bob) aynı ağ/Realtime taklidine bağlanır ve Chromium **sahte kamera/mikrofon cihazlarıyla** açılır — bu yüzden iki taraf arasında GERÇEK bir `RTCPeerConnection` (P2P, host adayları) kurulur; ses/video akışı, süre, mikrofon/kamera durumu, reddet/vazgeç/cevapsız (zaman `page.clock` ile hızlandırılır), izin reddi, meşgul/engel, WebRTC'siz tarayıcı, sayfa yenileme, çoklu sekme, masaüstü/mobil/İngilizce/koyu tema ve sinyalleşme güvenliği (private kanal, SDP/ICE'in REST'e gitmemesi) sınanır. Sunucu kuralları testte `installCallServer` ile TAKLİT edilir (`mock.mjs` `db.rpc` kancası artık üçüncü argüman olarak oturumdaki kullanıcıyı verir); **gerçek Supabase'e KARŞI DENENMEDİ** — DB/RLS doğrulaması `supabase/tests/calls.sql`'dedir.

```bash
npm i --no-save playwright   # yoksa
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node tests/messaging-ui/run-calls.mjs   # 22/22 beklenir (port 4207; PORT=… ile değişir)
```

## 1-1 arama (`docs/history/449-*`, `450-*`)

`run-calls.mjs` (38 senaryo): **iki ayrı tarayıcı bağlamı + Chromium sahte kamera/mikrofon ile GERÇEK WebRTC bağlantısı** (ses akışı, video karesi, süre, mikrofon/kamera durumu), reddet/vazgeç/cevapsız, izin reddi, meşgul, engel, desteklenmeyen tarayıcı, yenileme, çoklu sekme, sinyalleşme güvenliği (private Broadcast) + 450: görüntülü hazırlık ekranı, küçült/mini pencere (sayfa değiştirince sürer), fareyle sürükle + dokununca görüntü yer değiştirme, ⋯ cihaz menüsü, kalite çipi, sohbet akışında arama kayıtları + canlı ekleme, mesaj listesi önizlemesi, Aramalar bölümü, kişi bilgisi geçmişi, Ayarlar → Aramalar (gizlilik/`call_privacy`, cevapsız bildirimi, cihaz tercihleri), zil tercihi, sekme başlığı uyarısı, Mesajlar ray düzeni, mobil, İngilizce. Ağ + Realtime taklitli (`realtime-hub.mjs`; sunucu kuralları `run-calls.mjs` içindeki `installCallServer`'da TAKLİT edilir, asıl doğrulama `supabase/tests/calls.sql` + `call-settings.sql`). Gerçek Supabase'e/cihaza/Safari'ye KARŞI DENENMEDİ.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-calls.mjs   # 38/38 beklenir
ONLY="24" node tests/messaging-ui/run-calls.mjs
```

`run-card-art.mjs` (6 senaryo, port 4320; `docs/history/479-*`): Ana Sayfa kartlarında zengin sanat — İstek yanıt küçük resimleri + "+" kutusu + sol alt durum çipi, Workflow adım düğümleri + oklar, Ayar paketi gerçek slider çubukları/renk (önce/sonra kaydırıcısı yok), Skill paket kutusu (en yeni sürüm), veri yokken eski sanat, telefonda taşma yok. Ağ taklitli; gerçek cihaza KARŞI DENENMEDİ.
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-card-art.mjs   # 6/6 beklenir

## Gönderi ⋮ menüsü + Profilde sabitle (`docs/history/480-*`)

`run-post-menu.mjs` (16 senaryo, port 4330): kart ve detay ⋮ menülerinin satır kümesi (başkasının / kendi gönderisi, mockup sırası, gruplar arası ayırıcı), olumsuz satırların kırmızı / "İlgimi çekiyor"un yeşil olması, yatay üç nokta, telefonda alttan açılan kart ↔ masaüstünde açılır panel, detay düğmesinin belirgin (≥ 40 px, kenarlıklı) olması, Bağlantıyı kopyala'nın menüde olmaması, eylemlerin yazma çağrıları (`set_profile_pin` + sabit sınırı hatası, `set_notification_mute` içerik/kişi, takip, engel onayı, `set_content_interest`), profilde sabitlenen gönderinin en üstte raptiyeyle görünmesi (başkasının ve kendi profili, anında), İngilizce. Ağ taklidi; gerçek Supabase'e KARŞI DENENMEDİ — sabitleme kuralları `supabase/tests/profile-pins.sql`'dedir.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy NEXT_PUBLIC_SKILLS_ENABLED=true npm run build
node tests/messaging-ui/run-post-menu.mjs   # 16/16 beklenir
```

## Prompt Compare (`docs/history/491-*`)

`run-prompt-compare.mjs` (22 senaryo): `/prompts/compare` boş durum + seçici, deep link ile iki prompt kartı ve fark sayıları, üç diff görünümü, alt analiz sekmeleri (bulgular, yapı, DNA radarı, metrikler), başkasının özel promptu → erişim hatası, Sürüm Kıyasla zaman çizelgesi (varsayılan A/B + adres), AI değerlendirme (anahtar yok/var, skor, önbellek, kota/biçim hatası), Smart Merge (seçenekler isteğe yansır, kaynak prompta yazılmaz, düzenleyiciye taşıma), Çıktı ve DNA sekmeleri, oturum kaydı (yalnız kimlik/sürüm yazılır), misafir, prompt ⋮ → "Karşılaştırmaya ekle", gezinme, üç genişlikte taşma, İngilizce, koyu tema. Ağ taklidi: bu dosyanın kendi `install` fonksiyonu (prompts/sürümler/DNA/sonuçlar/karşılaştırma tabloları + sahte Gemini uçları). Gerçek Supabase'e ve gerçek AI sağlayıcısına KARŞI DENENMEDİ — RLS/erişim `supabase/tests/prompt-comparisons.sql`'dedir.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/messaging-ui/run-prompt-compare.mjs   # 22/22 beklenir
```

## Oluşturma formları adımlı düzen (`docs/history/505-*`)

`run-create-steps.mjs` (9 senaryo): İstek · Ayar paketi · Workflow · Beceri formları Prompt formuyla aynı Creator Studio kabuğunda — adım listesi ve sırası, ilk adımın açık olması, canlı önizleme sekmeleri (Kart · Detay; Ayar paketinde **Dene**, Workflow'da **Akış**, Beceri'de **Paket**), "Paylaşmadan önce" listesi, eksik zorunlu alan, Beceri'de Talimat ↔ dosya gezgini SKILL.md'sinin tek durumu paylaşması, telefonda alt eylem çubuğu (Önizle · Taslak · Paylaş) + ipucu satırı + `n / N hazır`, İngilizce. Ağ taklidi `mock.mjs`; gerçek Supabase'e KARŞI DENENMEDİ.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy NEXT_PUBLIC_SKILLS_ENABLED=true npm run build
node tests/messaging-ui/run-create-steps.mjs   # 9/9 beklenir
```

Adımlı formlarda yalnız AÇIK adımın gövdesi görünür (`data-compose-step-body[hidden]`); başka adımdaki alana dokunan test önce `[data-compose-step-summary="<adım>"]`'ı tıklar (bkz. `openStep` yardımcıları). `run-skills-package.mjs` her adımdaki alana dokunduğu için kapalı gövdeleri `@layer base` içinde görünür yapar (Tailwind'in `[hidden]` kuralı o katmandadır).
