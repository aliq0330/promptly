# 492 — Ekip bilgisi, Topluluk bilgisiyle aynı sırada

490'dan sonra iki bilgi sayfası yan yana karşılaştırıldı; kalan düzen farkları kapatıldı. Topluluk bilgisinin sırası esas alındı.

- **Bölüm sırası (Ekip):** Kimlik · eylem karoları · Kim görür/yazar/Üyeler/Çevrimiçi · **Bildirimler** · **Kanallar** · Üyeler · çevrimiçi şeridi · Fotoğraflar · Medya ve içerik · Sabit/Yıldızlı · Yönetim düğmeleri · Ayrılma. (Eskiden Bildirimler ve Kanallar en alta yakındı.)
- **Yinelenen "Ekip sayfasını aç" bandı kaldırıldı**; üstteki "Ekip sayfası" karosu aynı bağlantıdır. `tm.info.openTeam` / `openTeamHint` çeviri anahtarları silindi.
- **Ayrılma (G bölümü), `LeaveCommunitySection compact` ile aynı kalıp:** üye için simgeli tehlike satırı + altında açıklama (`tm.members.leaveBody`); sahip için "Ekibin sahibisin…" uyarısı + "Üyelere git ve devret" (`tm.info.ownerMustTransfer`, `groups.about.goTransfer`). Eskiden sahipte hiçbir şey yoktu.
- Bilerek aynı yapılmayanlar: Topluluk'taki "Sohbet" kartı (ekipte sohbet ayarları kanal başınadır), Üyeler satırı (toplulukta açılır liste, ekipte Üyeler sekmesine bağlantı), Oda/Kanal satır görünümü.

Test: `run-team-hub` 31, 31b. Migration yok; İngilizce karşılık eklendi.
