# 9.489 — Bilgi yüzeyleri tam eşitleme: oda/kanal bilgisi tam ekran, ekip bilgisi zenginleşti, ekip şikâyeti, ekip kanalında kişisel arşiv

488 dört bilgi yüzeyini aynı iskelete getirmişti ama bilerek bir listeyi açık bırakmıştı. Kullanıcı hepsinin kapanmasını, oda/kanal bilgisinin de Topluluk/Ekip bilgisi gibi TAM EKRAN olmasını ve Mesajlar'da ekip ile topluluğun ⋮ menüleri dahil her şeyin aynı olmasını istedi ("birinde eksik olan diğerinde tamamlansın"). İki migration (yalnız ekleme; biri CHECK kısıtını genişletmek için `-- ci:allow-destructive` taşır, veri silinmez).

## Oda ve Kanal bilgisi = tam ekran panel
`RoomInfoSheet` / `ChannelInfoSheet` artık `Modal`+`DialogShell` değil `InfoPanelShell`'dir (telefonda tam ekran, geniş ekranda sağdan panel); kimlik (`InfoIdentity`, 104 px simge), `InfoFacts`, bildirim kartı, `InfoRow` satırları (sabit · yıldızlı · ara · üst bilgi), yönetim düğmeleri. Önceki `data-room-info-row` / `data-channel-info-row` / `data-room-edit` / `data-channel-edit` vb. işaretleri korunur (`InfoRow attrs`). Onay pencereleri `ConfirmDialog overLayers`.

## Ekip bilgisi, Topluluk bilgisinin eksiklerini aldı
Üye avatar yığını (Üyeler sayfasına bağlanır), açık kanalın çevrimiçi üyeleri, paylaşılan fotoğraflar (`InfoPhotosCard`) ve bağlantılar/içerik (`InfoSharedRows`) — aynı bileşenler, kanalın konuşması üzerinden. "Sohbet ayarları" (kim yazar/geçmiş) ekipte YOK ve gelmedi: ekipte yazma izni KANAL başınadır, ayar Kanal bilgisinin "Düzenle"sindedir (yapısal fark).

## Ekip için "Şikâyet et" (`20261226100000_team_report.sql`)
- `reports.target_type` CHECK'ine `'team'` (kısıt yeniden kurulur; veri silinmez), `_report_reasons_for('team')` (sekiz neden, `lib/report-reasons.ts` ile birlikte), `submit_report` `team` dalı: yalnız ekibin ÜYESİ (sahip hariç) şikâyet edebilir, üyelik satırı çağıranın RLS'inden okunur (`_team_role` istemciye kapalıdır); ekip dışı kişi için ekibin varlığı sızmaz.
- **Gizlilik kararı (kullanıcı onayladı):** site moderatörüne yalnız ekibin ADI, sebep ve (yazdıysa) ek bilgi gider; `moderation_report_queue` ekip satırında bağlantı ve yazar BOŞTUR, `moderate_report` bu türde "kaldır" demez (yalnız incelendi/reddedildi). Ekip KANALI mesajı şikâyeti eskisi gibi ekip yönetimine gider (`team_report_message`), değişmedi.
- Arayüz: Ekip bandı ⋮ → "Ekibi şikâyet et" (sahipte yok), moderasyon kuyruğunda "Ekip" etiketi, şikâyet penceresinde ekibe özel yardım metni.

## Ekip kanalında Arşivle / Listemden kaldır GERÇEKTEN çalışır (`20261226110000_team_channel_personal_state.sql`)
488 bunları kapatmıştı çünkü kişisel işaretler (`conversation_members.archived_at/deleted_at`) yazılıyordu ama ekip kanal listeleri okumuyordu. Yeni `team_channels_overview_v3` = v2 + `my_archived_at`/`my_deleted_at` (v2 durur; istemci v3 → v2 → ilk işlev). `useTeamChannelList`: `channels` = benim listemdekiler, `allChannels` = açık sohbetin kendi kanalı bulunsun diye işaretliler dahil, `myArchived` = arşivim; Mesajlar ekip sayfasında yeni **"Arşivlediklerim"** süzgeci. "Listemden kaldır" arşivde sayılmaz; yeni mesaj `deleted_at`'ı sunucuda temizler (mevcut tetikleyici). "Mesajları temizle" gibi hepsi YALNIZ kişinin kendi listesini etkiler. `ChatActionItems clearOnly` kalktı.

## Eşitlenen küçük farklar
- Bant ⋮ menüleri aynı sırada: Bağlantıyı kopyala · Davet et · Bildirimler · Bilgi · Şikâyet · Ayrıl. "Bilgi" ikisinde de AYNI yüzeydir (sohbetteki Topluluk/Ekip bilgisi paneli: `?panel=about` / yeni `?panel=info`); ekip bandı varsayılan kanalı bulup oraya gider. Topluluk bandının "Bildirimler"i doğrudan bildirim tercihleri sayfasına (`about&sub=prefs`) gider.
- Topluluk bilgisi: arşivlenmiş odaları geri alma (oda yönetimine) ve Oda bilgisinde Sil (yalnız sahip) — ekipteki karşılıklarıyla aynı.

## Kapsam dışı / yapısal farklar (bilerek)
Proje katmanı (yalnız ekipte), etkinlik/duyuru/akış (yalnız toplulukta), "Kim yazar" satırı (toplulukta tek ayar, ekipte kanala göre), katılım modeli ve roller. Mesajlar'daki topluluk/ekip listesi zaten aynı iskeleti (`HubFrame`, `HubHeader`, seçim modu, ⋮) kullanıyordu; tek ekleme ekipteki "Arşivlediklerim" süzgecidir.
