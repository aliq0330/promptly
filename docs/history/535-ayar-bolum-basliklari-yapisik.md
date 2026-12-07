# 535 — Bölüm başlıkları üstündeki bloğa yapışıyordu

**Sorun:** 534'ün devamı. Kartlar değil BAŞLIKLAR yapışıktı: Ayarlar → Geliştirici'de "Erişimlerim" başlığı üstündeki "Bağlan" kartlarına, Ayarlar → Geliştirici → Telegram'da "Telegram botu" etiketi sayfa başlık çubuğuna değiyordu. Kök neden: iki bölüm de `.sx-set-label` başlığını `style={{ margin: 0 }}` ile sıfırlıyor (sağda sayaç/yan yana dizilim için) ve bölümün kendisi de üst boşluk taşımıyordu; etiketin normal `margin-top: 26px`'i hiç devreye girmiyordu.

**Çözüm:** `AccessList` bölümü ve `TelegramSection`'ın iki dalı `mt-6` taşır (Geliştirici sayfasındaki "Bağlan" bölümüyle aynı değer).

**Tarama:** 534'teki kart taraması başlıkları görmüyordu. Tarayıcı taramasına iki dedektör eklendi: (1) `h1–h4`/`.sx-set-label`/`.lab` başlığı, kendinden önceki görünür bloğa (kardeş ya da en yakın üst kardeş) < 10 px mesafede mi; (2) kalın, ≤ 14 px, 60 px'ten yüksek bir bloğun hemen altındaki etiket benzeri öğeler. ~96 rota × telefon/masaüstü, ayrıca ayar sayfaları DOLU veriyle (API anahtarları, OAuth izinleri, Telegram bağlantısı) tarandı. Çıkan tek gerçek kusur bu ikisiydi; diğer çıkanlar bilinçli küçük üst etiketlerdir ("Bölüm 1 / 6", oluşturma önizlemesinde tür satırı, topluluk kartında "Görsel" kickerı).

**Koruma:** `tests/messaging-ui/run-settings.mjs` senaryo 14 — altı ayar sayfasında (anahtar/izin/Telegram verisiyle) her `.sx-set-label` kendinden önceki bloktan ≥ 12 px uzakta olmalı; düzeltme geçici kaldırılınca `Erişimlerim gap=0` ile kırıldığı doğrulandı. `run-telegram-settings` derlemesi `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME=PromptlyTestBot` ister (CI verir).

**Denenmedi / sınır:** gerçek Supabase/cihaz yok; tarama ağ taklitli veriyle. Yeni metin yok (İngilizce karşılık gerekmedi).
