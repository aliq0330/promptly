# 530 — «Sen» menüsü: çevrimiçi / rahatsız etme çipleri iyimser

**Sorun:** «Çevrimiçi» çipine basınca durum değişiyordu ama arayüz donuk görünüyordu. Sağlayıcı önce kanalı bırakıyor, sonra RPC çağırıyor, sonra durumu uyguluyordu; çip bu süre boyunca `disabled` + `opacity-50` idi ve değer sunucu cevabına kadar değişmiyordu.

**Çözüm** (`features/account-menu/use-menu-controls.ts`, `menu-sections.tsx`, `menu-search.tsx`):
- `presence.online/hiddenByAudience` ve `dnd.enabled` dokunuşta ANINDA iyimser değeri gösterir (`pendingInvisible`, `pendingDnd`); cevap gelince ya da hata olunca bırakılır, hata = eski değere döner + `am.chip.failed`.
- Bekleme sırasında çip `disabled` DEĞİL `aria-busy` (soluklaşmaz, imleç `progress`); çifte dokunuşu kancadaki `busy` koruması engeller. Anahtar satırları (arama sonucu, hızlı ayar) da busy yüzünden `disabled` olmaz.
- Çip noktası `transition-colors` ile yumuşak geçer.

**Test:** `run-avatar-menu` senaryo 22 (RPC 1,5 sn bekletilir; çip 400 ms içinde basılı görünür, opaklık 1, sonra kalıcılaşır). Test sahtesi artık async RPC işleyicilerini bekler (`mock.mjs`). Yeni metin yok (İngilizce karşılık gerekmedi). Gerçek Supabase'e karşı denenmedi.
