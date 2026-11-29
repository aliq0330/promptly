# 493 — Ekip kanalına "Bu kanal" yan paneli

Topluluk odasında sohbetin sağında "Bu oda" paneli vardı (sabit mesaj, çevrimiçi üyeler, bağlantılar); ekip kanalında yoktu ve başlıktaki 👥 düğmesi farklı iş yapıyordu (Ekip bilgisi açıyordu). İkisi aynı yapıya getirildi.

- **Ortak iskelet:** `ChannelSidePanel` (`features/messages/rooms/room-side-panel.tsx`) — başlık, sabit mesaj, çevrimiçi üyeler (+ "Tümü"), alt bağlantılar (`href` ya da `onClick`). `RoomSidePanel` (topluluk) onun ince sarmalayıcısıdır; davranışı değişmedi (`data-room-panel`, `data-room-panel-settings` kaldı).
- **Ekip:** `TeamChannelSidePanel` (`features/teams/team-channel-side-panel.tsx`): "Bu kanal", kanalın sabit mesajı, kanalın üyeleri arasında çevrimiçi görünenler (`useChannelPresence().onlineMembers`; "Tümü" → ekibin Üyeler sekmesi), "Ekip sayfası" ve yalnız yetkiliye (proje kanalında proje lideri, ekip kanalında `manage_channels`) "Kanal ayarları" (sohbetteki kanal ayarı penceresini açar).
- **Açılış kuralı aynı:** `lg`+'ta başlıktaki 👥 sayısı düğmesi (`data-room-panel-toggle`) paneli açıp kapatır; 2xl'de (≥1536 px) kendiliğinden açık gelir; telefon/tablette yoktur. Durum tek (`roomPanel`).
- **Ekip bilgisine** artık başlıktaki ad/kanal bilgisi satırı ve ⋮ menüsü ("Ekip bilgisi") üzerinden gidilir.
- Metinler: `tm.sidePanel.*` (TR+EN). `tm.panel.*` ekibin "Panel" sekmesinindir, karıştırma.

Test: `run-team-hub` 32 (1600 px: kendiliğinden açık, bağlantılar, Kanal ayarları açılır), 32b (1280 px'te kapalı, düğme açar/kapatır, üye ayar görmez), 30 güncellendi. Migration yok.
