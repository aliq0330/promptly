# 490 — Topluluk ↔ Ekip karşılaştırma düzeltmeleri

489'dan sonra gerçek arayüzün yan yana ekran görüntüleri alındı (ağ taklitli Playwright) ve kalan farklar kapatıldı.

- **Topluluk bant ⋮ menüsü kesiliyordu.** `xl`+'da yan sütun (`xl:sticky`, DOM'da bandın sonrasında) menünün üstüne biniyor, "Topluluk bilgisi" ve "Topluluktan ayrıl" satırları görünmüyordu. `HubDetailBand` artık `z-20` (`--z-sticky` 30'un altında); band içi menü yan sütunun üstünde açılır. Test: `run-communities` 35 (`elementFromPoint`).
- **Ekip bant menüsünde "Bildirimler" simgesizdi** → `Bell` eklendi (toplulukla aynı).
- **Ekip bilgisine sağ üst ⋮ menüsü** (Topluluk bilgisindeki `ChatHeaderMenu` + `ChatActionItems`) ve eylem karosu "Ara" (toplulukla aynı anahtar `messages.contact.search`).
- **Sohbet başlığında ekip için üye sayısı düğmesi** (`data-team-members-toggle`, `lg`+): ekip üye sayısını gösterir, Ekip bilgisini açar. Toplulukta aynı düğme oda panelini açar (ekipte oda paneli yok; kanal listesi Mesajlar'ın sol sütunudur).
- **Mesajlar bildirim şeridinde "Sessiz" iki satıra kırılıyordu** → `MuteCard compact` segmenti `min-w-max` + `nowrap`.
- Ekip bilgisindeki üye satırı gerçek üye listesi gelince avatar yığını çizer (kod 489'da vardı); örnek veride liste boş olduğu için ekran görüntüsünde simge göründü. Gerçek veriye karşı denenmedi.

Yeni anahtar yok (var olanlar kullanıldı); migration yok.
