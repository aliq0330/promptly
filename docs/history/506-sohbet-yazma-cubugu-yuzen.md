# 506 — Sohbet yazma çubuğu: yüzen çubuk + satır içi "+" ızgarası

Kullanıcı mesaj yazma alanının "daha farklı" olmasını istedi; iki turda altı yön mockup'landı (A tek kart · B sade çizgi · C eylem şeridi · **D yüzen çubuk** ·
E mod anahtarı · F balon yazma), **D** seçildi.

- **Çubuk** (`features/messages/message-composer.tsx`): alt kenara yapışık satır yerine çevresinde boşluk olan tek bir yüzen çubuk — `rounded-xl card-inset border-border shadow-md`,
  içinde `[+] [textarea] [😊] [↑]` (40 px kontroller, `rounded-sm`); odakta mavi kenarlık + `shadow-focus`. Davranış aynı: Enter gönderir (masaüstü), Shift+Enter satır, yapıştırma/sürükle-bırak
  fotoğraf, emoji paneli/popover'ı, taslak büyümesi (en çok 128 px).
- **"+" ızgarası** (`features/messages/chat-attach.tsx`): `ChatAttachSheet` (alt sayfa `Modal`) yerine `ChatAttachPanel` — çubuğun ÜSTÜNDE satır içi ızgara; "+" basınca "×" olur.
  Üst satır Fotoğraf · GIF · İçe aktar, altında "Kütüphaneden paylaş" ve beş tür (Prompt · İstek · Workflow · Ayar paketi · Beceri). Esc ve panel dışına dokunmak kapatır; emoji paneli
  açılınca ızgara kapanır (ve tersi). Panel açılıp kapanırken liste kısaldığı için sohbetin görünen ucu yerinde tutulur (`rememberListAnchor`, emoji paneliyle ortak).
  `data-composer-plus`, `data-chat-attach`, `data-attach-photo|gif|import|library` öznitelikleri korundu; yeni kutular kısa etiket taşır, tam metin/ipucu `aria-label`/`title`'dadır.
- Pencere olarak kalanlar: kütüphane seçicisi (`ChatLibraryPicker`), GIF seçicisi, içe aktarma — ızgaradan seçilince açılır.
- Testler: `run-chat-library`, `run-comment-extras`, `run-team-hub` metinleri yeni kutu etiketlerine göre güncellendi (GIF ipucu artık `title`). Mockup'lar: `docs/mockups/` altına eklenmedi (Artifact olarak paylaşıldı).

İngilizce karşılıklar eklendi: `messages.attach.photoTile` (Photo), `messages.attach.importTile` (Import).
