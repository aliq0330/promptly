# 9.488 — Bilgi yüzeylerini eşitleme: oda, kanal, topluluk, ekip bilgisi + ⋮ menüleri; ekipte Sohbet sekmesi kalktı

Kullanıcı Oda bilgisi, Kanal bilgisi, Topluluk bilgisi, Ekip bilgisi ve sohbet ⋮ menülerinin birbirinden çok farklı olduğunu söyledi ("ekipte ayrı Sohbet sekmesi var, toplulukta yok"); karşılaştırma + mockup çıkarıldı, üç karar onaylandı: (1) Sohbet sekmesi kalksın, (2) ekip kanalının ⋮ menüsü topluluk menüsüyle aynı listeye gelsin, (3) ekip bandına bağlantıyı kopyala eklensin. Veritabanı değişikliği YOK; yalnız istemci.

## Dört bilgi yüzeyi AYNI iskelet

Bölüm sırası her yerde: **A** kimlik · **B** erişim ve sayılar (`InfoFacts`: Kim görür · Kim yazar · Üyeler · Çevrimiçi) · **C** bildirimler · **D** sabit · yıldızlı · sohbette ara · **E** bağlı yer / alt liste · **F** yönetim · **G** ayrıl.

- **Oda bilgisi**: + üye/çevrimiçi sayısı, + Yıldızlı mesajlar, E: "Topluluk bilgisi" satırı (eski "Topluluk sayfası" bağlantısı yerine; sayfa bağlantısı Topluluk bilgisinin karosundadır).
- **Kanal bilgisi**: + Yıldızlı mesajlar, E: "Ekip bilgisi" satırı, F "Düzenle" artık sohbet ekranında pencere açar (`ChannelSettingsSx`; eskiden ekip sayfasındaki Sohbet sekmesine giderdi).
- **Topluluk bilgisi**: sessize alma karosu ve "Bildirim tercihleri" bağlantı satırı kalktı; yerine C kartı (`CommunityNotifyCard`); "Kim yazar" B'ye taşındı (Sohbet kartında yalnız geçmiş görünürlüğü kaldı).
- **Ekip bilgisi** (en büyük fark): + B sayıları, + sabit/yıldızlı, + Üyeleri yönet / Ekip ayarları kısayolu, + **Ekipten ayrıl** (G; `LeaveTeamDialog`), + Arşivlenmiş kanallar (geri alma, yalnız kanal yönetimine), "Kanal ekle" artık pencere açar (`NewChannelDialog`, sohbet ekranında).
- **C kartı tek bileşen** (`features/notify/hub-notify-cards.tsx`): merkez (Tümü · Yalnız önemli · Sessiz) + "Tüm sohbetler" (Tüm mesajlar · Bahsetmeler · Sessiz) + geçici sessiz. **Düzeltilen eksik:** Ekip bilgisindeki eski 3'lü segment ekibin HER kanalına tek tek yazıyordu (`setChannelNotify` döngüsü) ve 486'daki "Tüm ekip sohbetleri" düzeyine bağlı değildi; artık `setTeamChatLevel`/`setTeamHubLevel` kullanır.

## Başlık dokunuşu ve ⋮ menüsü

- Sohbet başlığına dokunmak **bulunulan yerin bilgisini** açar: ekip kanalında Kanal bilgisi, topluluk odasında Oda bilgisi (oda yoksa Topluluk bilgisi). Üst düzeye E bölümünden geçilir.
- Sohbet ⋮ menüsü iki sistemde AYNI liste: Oda/Kanal bilgisi · Topluluk/Ekip bilgisi · Bildirimler · Sohbette ara · Sabit mesajlar (varsa) · Mesajları temizle · (yalnız toplulukta) Arşivle · Listemden kaldır. **Kalkanlar:** "Sessize al", "Odayı sessize al" (C bölümü süreli sessizi de verdiği için ikinci yol olmasın), "Topluluktan ayrıl" (G bölümüne taşındı).
- **Ekip kanalında Arşivle ve Listemden kaldır YOK** (kullanıcı "evet" demişti; kodu okuyunca vazgeçildi): kişisel `archived_at`/`deleted_at` yazılabiliyor ama ekip kanal listeleri (`team_channels_overview_v2`, Mesajlar ekip sayfası) bu işaretleri okumuyor, yani eylem "başarılı" olur ve hiçbir şey değişmezdi. Yalnız "Mesajları temizle" gerçekten çalışır (`cleared_at` mesaj okumasında zaten süzülür). `ChatActionItems clearOnly`. İstenirse ekip listelerine bu işaretler okutularak sonradan açılabilir.

## Ekip sayfası: Sohbet sekmesi kalktı

- Sekmeler: Genel bakış · Onaylar · Üyeler · Panel · Yönetim. Sohbet tek yerde: Mesajlar çalışma alanındaki ekip kanal listesi + sohbet. Bantta "Ekip sohbetini aç" `teamHubHref`'e gider ve **okunmamış sayısını taşır** (eski sekme rozeti buraya geldi).
- Eski `?tab=chat[&channel=]` adresleri `TeamChatRedirect` ile Mesajlar'a yönlenir (`channel` kimlik ya da ekip kanalı adı); `new=1`/`settings=1` kalktı (üreticileri değişti: Mesajlar'daki "+" ve dock "+" artık `NewChannelDialog`'u kendileri açar, dock `?new=1` ile). Ekip bildirim sayfası `?notify=1` (Bant ⋮ → Bildirimler; eskiden yalnız telefonda Sohbet sekmesinden).
- Taşınan işler: kanal ekleme → Ekip bilgisi/Mesajlar "+"; kanal düzenleme → Kanal bilgisi; arşivlenen kanalı geri alma → Ekip bilgisi; bildirim → Bant ⋮ ve Ekip bilgisi C.
- Telefonda ekip sayfasından açılan kanalın geri düğmesi artık ekip sayfasına (Genel bakış) döner.

## Bant ⋮ menüleri

Topluluk: Bağlantıyı kopyala · Üye davet et (yetkiliye) · Bildirim tercihleri · Topluluk bilgisi · Şikâyet et · Topluluktan ayrıl. Ekip: Bağlantıyı kopyala (YENİ) · Davet et · Bildirimler · Ekip bilgisi · Ekipten ayrıl. "Sohbet bildirimleri" adı "Bildirimler" oldu.

## Kapsam dışı / açık

- **Ekip için "Şikâyet et" YAPILMADI**: şikâyet türleri (`reports` CHECK, `submit_report`, `_report_reasons_for`, `lib/report-reasons.ts`, moderasyon kuyruğu) topluluk/içerik/mesaj içindir; özel bir ekibi moderatöre bildirmek yeni bir tür + gizlilik kararı ister (özel ekip içeriği). Ayrı iş.
- Ekip kanalında Arşivle/Listemden kaldır (yukarıda): ekip listelerinin kişisel işaretleri okuması gerekir.
- Ekip bandındaki "Ekip bilgisi" hâlâ Yönetim → Genel ya da Üyeler'e gider (Ekip bilgisi penceresi sohbet bağlamına bağlıdır).
