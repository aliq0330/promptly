# 534 — Ayar sayfalarında birbirine yapışan kartlar

**Sorun:** Ayarlar → Gizlilik'te "Engellenenler" satırı üstündeki çevrimiçi durumu kartına, Ayarlar → Geliştirici'de "Geliştirici belgeleri" satırı üstündeki "Erişimlerim" listesine bitişik çiziliyordu (iki kart arasında 0 px). Kök neden: etiketsiz `SettingsLinkCard`'ın üst boşluğu yoktu; ayar sayfalarında kartlar arası boşluk yalnız bölüm etiketinin (`.sx-set-label`, `margin-top: 26px`) kenar boşluğundan geliyor, etiketsiz kart bunu alamıyordu.

**Çözüm:** `SettingsLinkCard` etiketsiz kullanılınca `sx-set-solo` sınıfını alır (`app/ayar-kit.css`, `margin-top: 12px`); etiketli kart değişmedi. Böylece bileşenin her etiketsiz kullanımı (bugünkü iki yer + gelecekte eklenenler) düzeltilmiş olur, sayfa başına ayrı boşluk yazılmaz.

**Ek (aynı taramada çıktı):** Gizlilik'teki çevrimiçi durumu kartının altında ~50 px açıklamasız boş şerit vardı: boşken bile yer kaplayan `aria-live` durum satırı (`min-h-4`) + `space-y-4` + kart dolgusu. Satır artık yalnız mesaj varken görünür, boşken `sr-only` olur (canlı bölge DOM'da kalır, ekran okuyucu duyurusu bozulmaz). `story-viewer.tsx`'teki aynı kalıp tam ekran sahnede bilinçli sabit yükseklik olduğu için bırakıldı.

**Tarama:** tarayıcıda (ağ taklitli) kenarlıklı + yuvarlak köşeli kartlar ile dolgulu yüzeyler arasında dikeyde -1,5…3 px arayla değen, birbirinin içinde olmayan çiftler arandı: telefon/tablet/masaüstü, ~100 rota (Ana Sayfa, Keşfet, tüm ayar sayfaları, oluşturma formları, Studio, Skill, yasal sayfalar, kaydedilenler, bildirimler, mesajlar, topluluk [akış/üyeler/yönetim/hakkında/etkinlik], Space [tüm sekmeler], profil, ekip [genel bakış/onaylar/üyeler/panel/yönetim/proje/dosya], detay sayfaları, giriş/kayıt). Bulunan tek örnek bu iki yerdi; kaynakta art arda `SxCard` taraması (ayrı etiket/`SxGap` olmadan) da temiz çıktı.

**Koruma:** `tests/messaging-ui/run-settings.mjs` senaryo 13 — sekiz ayar sayfasında (anahtar listesi boş/dolu) ardışık kartlar arasında ≥ 8 px boşluk arar; düzeltme geçici devre dışı bırakılınca bu iki yerde `gap=0` ile kırıldığı doğrulandı.

**Denenmedi / sınır:** gerçek Supabase/cihaz yok; tarama ağ taklitli veriyle yapıldı — taklidin boş bıraktığı durumlar (ör. çok uzun listeler, nadir hata/boş durum varyantları) taranmadı. Yeni metin yok (İngilizce karşılık gerekmedi). `tests/messaging-ui/run-developers.mjs` 13/20/21 numaralı senaryoları bu değişiklikten ÖNCE de (temiz halde) kırmızı; kapsam dışı bırakıldı.
