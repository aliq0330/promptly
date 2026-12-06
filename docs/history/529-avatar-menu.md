# 529 — «Sen» avatar menüsü (üst çubuk sağında; telefonda tam ekran sayfa, tablet/masaüstünde kompakt panel)

Kullanıcı üç mockup tuvali arasından seçti ve «birebir, eksiksiz uygula» dedi. `387-*`/`462-*`'deki «Sen» düzenini (rayın/kenar çubuğunun altındaki kart, telefonda alttan açılan menü) değiştirir.

## Ne değişti
- **Tetikleyici:** üst çubuğun EN SAĞINDA avatar (`AccountMenu`, `data-header-you`; arama · Odak · bildirim · mesajdan sonra). Açıkken turuncu halka, köşede küçük ok. Kenar çubuğundaki `SidebarAccount` ve rayın `RailAccount`'ı kalktı; kenar çubuğunda/rayda «Sen» kartı yoktur.
- **Telefon (`< md`):** tam ekran «Sen» sayfası (`PhoneYouPage`, `data-account-page`, `body`'ye taşınır, `lockBodyScroll`): üst çubuk (Sen · Düzenle · ✕) → «Menüde ve ayarlarda ara» → hero (avatar, ad, `@kullanıcı · Profilini gör`, «Çevrimiçi ▾» + «Rahatsız etme» çipleri) → dikkat şeridi («2 davet · 1 onay seni bekliyor») → 4 sütunlu Bento (Topluluklar «N yeni», Ekipler «N onay», Kaydedilenler küçük resimler, Spaces palet noktaları, Yaratıcı paneli 7 günlük kopyalanma + çizgi, Takip · Studio · Karşılaştır · İçeriklerim) → Hızlı ayarlar (Görünüm Açık/Koyu/Sistem, Dil TR/EN, Rahatsız etme saatleri, Canlı bildirim kartı) → Ayarlar dizini (6 sayfa + Tümü) → Çıkış + Geliştiriciler/Koşullar/Gizlilik. Esc sırası: düzenleme → arama → sayfa.
- **Tablet/masaüstü (`md+`):** avatarın altında perdesiz açılır panel (`AccountPopoverPanel`, tablet 400 px / masaüstü 360 px). Kenar çubuğu/rayla AYNI hedefler tekrarlanmaz: masaüstü panelinde profil, çipler, «Ayarlarda ara» (⌘/Ctrl+K; yalnız ayarlar + İçeriklerim/Profilim aranır, hedefler için üstteki aramaya yönlendirir), İçeriklerim/Ayarlar, Hızlı ayarlar, «Ayar sayfaları» 3×2, çıkış. Tablet ek olarak dikkat şeridi ve «Rayda olmayanlar» (Takip · Panel · Studio · Karşılaştır) gösterir.
- **Arama (telefon + panel):** 30 girişlik dizin (`lib/account-menu/search-index.ts`: 11 gidilecek yer, 19 ayar). Odakta «Son aramalar» (+Temizle), «Sık kullanılan ayarlar», «Neleri arayabilirsin»; sonuçlar «Gidilecek yerler · N» / «Ayarlar · N», `<mark>` vurgu, yol satırı, sayı satırı; anahtar/segment sonuçta menüden çıkmadan çalışır (Çevrimiçi durumu, Rahatsız etme saatleri, Canlı bildirim kartı, Görünüm, Dil), değer/ok satırları ilgili ayar sayfasına gider.
- **Kısayolları düzenle:** sıra (tutamaç sürükleme + ↑/↓), gizle/göster, boyut (Büyük/Geniş/Küçük), «Varsayılana dön»; tercih cihazda (`localStorage` `promptly-menu-tiles:<kullanıcı>`), son aramalar `promptly-menu-recent:<kullanıcı>`.

## Kararlar
- **Yeni SQL/migration YOK.** Rozet/şerit sayıları mevcut RPC'lerden gelir (`my_community_unseen_counts`, `team_project_todos`, davet RPC'leri, `fetchSavedItemsPage`, `listSpaces`, `creator_insights_summary/daily`); sayı yoksa rozet/şerit çizilmez (uydurma sayı yok).
- **«Sistem» görünümü yalnız cihazdadır** (`promptly-theme` = `system`); `profiles.theme_mode` çözülmüş açık/koyuyu tutar, eşitleme sistem modunu ezmez. `ThemeProvider` artık `mode`/`setMode` verir (`setTheme` takma ad).
- **Tetikleyicide çevrimiçi noktası YOK** (mockup'ta yok; ok rozetiyle çakışırdı): durum «Çevrimiçi ▾» çipinde ve profil satırının avatar noktasında görünür. Eski `PresenceMenuToggle` («Görünmez ol» menü satırı) kalktı; `presence.menu*` çevirileri silindi.
- ⌘/Ctrl+K yalnız panel açıkken aramaya odaklar (sitede genel bir kısayol yok).
- Tasarım kuralları: küçük hedefler ≥36 px (alt bağlantılar `min-h-9`), kartlar `card-*`, `font-bold` yalnız başlıklarda.

## Testler
- `tests/messaging-ui/run-avatar-menu.mjs` (21 senaryo, ağ taklitli; telefon sırası/sayılar/çipler/hızlı ayarlar/Sistem teması/arama/düzenleme/Escape/360 px/koyu/masaüstü/tablet/rol satırları/İngilizce/misafir) — CI `ui` işinde.
- `run-nav-layout` yeniden yazıldı (17 senaryo, CI `ui`'de), `run-legal-notice`, `run-presence` (2, 5), `run-developers` (9) yeni menüye uyarlandı; `src/lib/account-menu/account-menu.test.ts` birim testleri.
- Bilinen, bu işten BAĞIMSIZ kırmızılar (ana dalda da aynı): `run-legal-notice` 5 (ilk giriş kurulum kapısı `FIRST_RUN_SINCE` terms tarihinden eski), `run-developers` 13/20.
- Gerçek Supabase'e / fiziksel cihaza karşı DENENMEDİ.

## i18n
Tüm metinler `translations-account-menu.ts` (`am.*`) içinde TR + EN çiftidir; `node scripts/build-i18n.mjs` çalıştırıldı.
