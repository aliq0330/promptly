# 9.487 — Bildirim standardı Faz 3: ekip merkezi "Yalnız önemli", proje düzeyi sohbet düzeyi, anahtar dilinin kalkması

485 arayüz standardını, 486 oda/sohbet düzeylerini ve süreli sessizliği getirmişti; bu dilim 486'nın "hâlâ yapılmayanlar" listesini kapatır. Migration `20261225100000_notify_standard_phase3.sql` (yalnız ekler; aynı imzalı `create or replace`'ler dışında mevcut fonksiyona dokunmaz, `drop` yok).

## Ekip merkezi: Tümü · Yalnız önemli · Sessiz

- **Önem sınıfı tek yerde** (`_team_notify_is_info(dedupe)`): BİLGİ = `teaminvite-ok` (davetin kabul edildi), `teamlink-join` (bağlantınla biri katıldı), `pinc` (panoda öğene yorum), `teamspace` (ekip alanı olayı) — yalnız "Tümü"nde gelir. ÖNEMLİ = geri kalan her şey (onay isteği/kararı/öneri `revsub|revdec|revprop|revpropdec|teamapprove|teamreview|teamchanges`, davet `teaminvite`, anma/yanıt `pinm|pinr`, `projadd`, çıkarılma/silinme, şikâyet) ve BİLİNMEYEN önek — yeni bir tür sessizce yutulmasın diye varsayılan "önemli"dir. Yeni bir ekip bildirimi bilgi sayılacaksa listeye (`_team_notify_is_info`) eklenir; başka yere kural yazılmaz. Sahiplik/rol/erişim süresi (`teamowner|teamrole|teamguest`) hiçbir düzeyle susmaz.
- **Sohbet bildirimleri** (`tmsg:`, `tmention:`, adreste `channel=`) merkez düzeyinden ETKİLENMEZ: onları sohbet düzeyleri belirler.
- Depolama: "Yalnız önemli" = `team_member_prefs.hub_level = 'important'`; "Sessiz" eskisi gibi `team_mutes` (süreli de olabilir); "Tümü" ikisini de temizler. Uygulama noktası yine TEK `_notifications_apply_preferences` → `_team_notification_silenced`. RPC: `team_set_hub_level(ekip, all|important|none)`, okuma `team_my_prefs_v2`.

## Proje düzeyi sohbet düzeyi

Zincir artık **kanalın kendi seçimi → proje düzeyi → "Tüm ekip sohbetleri" → kanalın varsayılanı** (`team_project_prefs`; `_team_chan_notify_level`, `team_channel_notify_all`, `team_channel_mentions`, `team_channels_overview_v2` aynı imzayla yeniden yazıldı). Proje seçenekleri Varsayılan · Tüm mesajlar · Bahsetmeler · Sessiz; "Sessiz" = projeyi sessize al (HARD, eskisi gibi `team_mutes`, süreli olabilir), diğerleri sessizliği de kaldırır. RPC: `team_set_project_level`, okuma `team_my_project_levels`. v2 listede `team_chat_level` artık "üst kademe düzeyi" (proje, yoksa ekip) — "Varsayılan" kanalın izlediği değer.

## Arayüz

- Ekip Bildirimler sayfası: merkez üç seçenekli segment + açıklama (seçiliye göre), proje satırı/seçici dört seçenek + süre.
- `MuteCard` (ekip/proje sayfası, kanal listesi, topluluk sohbeti) anahtar yerine aynı sözlük: **Tümü | Sessiz** (`MuteChoice`); başlıklar "Ekip bildirimleri", "Proje bildirimleri", "Topluluk sohbetleri". "Yalnız önemli" yalnız Bildirimler sayfasındadır (kartta ikinci bir 3'lü kontrol yok). Seçim modunun "Sessize al" düğmesi bir EYLEMdir (satırları toplu susturur), ayar değil: değişmedi.
- İngilizce karşılıklar eklendi.

## Testler

`supabase/tests/notify-standard-3.sql` (30 madde, `FAILED=0`); `notify-standard`, `team-chat-hierarchy`, `team-channels`, `team-membership`, `team-project-review`, `team-projects-v2`, `team-admin`, `team-file-items`, `team-center-views` yeniden koşuldu `FAILED=0`. Playwright: `run-team-chat-hub` 24/24 (yeni 12b: merkez üç seçenek + `team_set_hub_level`, proje seçici + `team_set_project_level`; MuteCard senaryoları radyoya çevrildi), `run-team-hub` 43/43, `run-team-board` 23/23, `run-rooms` 32/34 (2 kırmızı baştan beri), `run-team-projects` 59–60/61 (32b "Ekle → Oluştur" bu alanın dışında; 486'daki yerel koşuda da kırmızıydı, `main` temel çizgisinde yerelde DOĞRULANAMADI; PR CI'ındaki `ui` işi o sürümde yeşildi). Gerçek Supabase'e karşı denenmedi.

## Kapsam dışı / açık

Yok: 485'ten beri adı geçen bildirim standardı maddelerinin hepsi yapıldı. Ekip önem sınıfı (yukarıdaki liste) ürün kararı olarak ÖNERİLEN sınıflamadır; değişirse yalnız `_team_notify_is_info` + bu belge güncellenir.
