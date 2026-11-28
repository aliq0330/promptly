# 9.486 — Bildirim standardı Faz 2: oda düzeyi, "tüm sohbetler" düzeyi, süreli sessizlik

485 arayüz standardını getirmişti; bu dilim eksik kalan DAVRANIŞI veritabanına koyar (mockup tuvaldeki "Standart" panosu). Migration `20261224100000_notify_standard_phase2.sql` (yalnız ekler; eski `community_rooms_overview` / `team_channels_overview` AYNEN durur, yenileri `_v2`; istemci önce v2'yi ister, yoksa eskiye düşer).

## Kural (Topluluk ve Ekip'te aynı)

- **Düzey BİLDİRİMİ belirler**: Tüm mesajlar = okunmamış dönem başına tek bildirim (≤500 satır/olay), Bahsetmeler = yalnız @anma, Sessiz = bildirim yok + okunmamış sayısı 0. Okunmamış sayısı yalnız "Sessiz"de susar.
- **Zincir** (kendi seçimim → üst kademenin düzeyi → varsayılan): oda = `community_room_state.notify_level` → `conversation_members.chat_notify_level` ("Tüm topluluk sohbetleri"; eski sohbet `muted_at` = Sessiz) → `mentions`; kanal = `team_notify_level` → `team_member_prefs.chat_level` ("Tüm ekip sohbetleri") → kanalın `notify_default`. "Varsayılan" = kendi seçimi silmek (null). Üst düzey bir VARSAYILANDIR, alttaki kendi seçimiyle ezebilir; HARD sessizlik (ekip/proje sessizliği, topluluk süreli sessizliği, oda/kanal süreli sessizliği) her zaman aşağı iner.
- **Süreli sessizlik her kademede**: topluluk (`notify_muted_until`, ARTIK sohbetleri ve odaları da susturur), oda (`community_room_state.muted_until`), ekip/proje (`team_mutes.until_at`), kanal (`conversation_members.team_muted_until`). Zamanlayıcı yok: her okuma `until > now()` ile bakar; düzey seçmek kanaldaki/odadaki süreli sessizliği iptal eder.
- Tek çözümleyici SQL'de: `_community_effective_level(kullanıcı, topluluk, oda)`, `_team_chan_notify_level` (ad çakışması yüzünden `_team_channel_level` DEĞİL — o erişim düzeyidir). Tüketiciler: `group_unread_counts` (topluluk dalı oda başına), `community_rooms_overview_v2`, `notify_community_chat_mentions` (sessiz odada anma bildirimi yok, adres artık `&room=`), yeni `community_chat_notify_all`, `team_channel_notify_all`, `team_channel_mentions`, `team_channels_overview_v2`, `_team_mute_scope`/`_team_channel_mute_scope` (süre).
- Yazma RPC'leri: `set_room_notify`, `set_room_mute_until`, `set_community_chat_level`, `team_mute`, `team_mute_channel`, `team_set_chat_level` (+ eski `set_room_muted`, `team_set_mute`, `team_set_channel_notify` aynı imzayla düzey/süreyle eşitlendi). Okuma: `team_my_mute_until`, `team_my_prefs`.
- Büyük toplulukta O(üye) taranmaz: "Tüm mesajlar" adayları yalnız AÇIKÇA `all` seçenler (kısmi indeksler `conversation_members_chat_all_idx`, `community_room_state_notify_all_idx`).

## Arayüz

`NotifySection` artık dört seçenek + `NotifyMuteFor` (1 saat · 8 saat · 1 gün · 1 hafta, bitiş + "Sesi aç") taşır: oda bilgisi, kanal bilgisi, ekip bildirim sayfası (ekip, proje, kanal seçicisi), topluluk "Senin tercihlerin" (oda seçicisi + "Tüm topluluk sohbetleri" üç seçenekli). Saf eşlemeler `lib/notify-standard.ts` (`roomPickOf`, `channelPickOf`, `channelDefaultLevel`, `isMuteActive`, `muteUntilFromHours`). Menüden oda sessize alınca önbellek `notifyLevel`'ı da yazar (yoksa bilgi sayfası "Varsayılan" gösterirdi).

## Davranış değişiklikleri (bilerek)

1. Topluluk sohbetinde "Sessiz" artık okunmamış sayısını da susturur (Genel dahil; eskiden Genel susmuyordu).
2. Topluluk "Geçici sessize al" yalnız bilgi bildirimlerini değil tüm sohbetleri/odaları da susturur.
3. "Tüm mesajlar" seçen topluluk üyesi bildirim alır (yeni); varsayılan "Bahsetmeler" = bugünkü anma bildirimi, değişmedi.

## Hâlâ YAPILMAYANLAR

- **Ekip merkez "Yalnız önemli"**: ~29 ekip bildirim üreticisinin önem sınıfı kararı ister (hangisi "önemli"); o karar verilmeden uydurulmaz. Ekip merkezi Tümü/Sessiz kalır.
- **Proje düzeyi sohbet düzeyi** ("tüm proje sohbetleri"): proje yalnız sessize alınır (süreli de olabilir).
- `MuteCard` anahtarları (ekip/proje sayfası) ve kanal listesindeki seçim modunun "Sessize al" düğmesi eski anahtar dilinde; işlevleri doğru, yalnız sözlük 485'e henüz bağlanmadı.

## Testler

`supabase/tests/notify-standard.sql` (50 madde); ilgili 11 SQL testi + tüm `supabase/tests/*.sql` yerelde `FAILED=0` (tek istisna `anon-hardening` #4: bu ortamda `root` rolüyle koşulduğu için varsayılan yetkiler farklı, migration'dan ÖNCE de aynı kırmızı). `notify-standard.test.ts` (10). Playwright: `run-team-chat-hub` 23/23, `run-team-hub` 43/43, `run-team-board` 23/23, `run-rooms` 32/34, `run-communities` 57/68, `run-team-projects` 60/61. Kırmızı kalanlar rooms 1·14 ve communities'teki 11 senaryo değişiklikten ÖNCE de aynıydı (stash ile doğrulandı); `run-team-projects` 32b ("Ekle → Oluştur", `data-team-destination` gizli) bu değişikliğin alanı dışında ama baseline'da DOĞRULANAMADI. İngilizce karşılıklar eklendi. Gerçek Supabase'e karşı denenmedi.
