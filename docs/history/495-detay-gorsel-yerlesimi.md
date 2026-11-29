# 495 — Detay sayfasında görsel yerleşimi ("hero" bant)

**Sorun:** Prompt/İstek/Workflow/Hazır ayar/Sonuç detayında çıktı görseli bandın içinde küçük bir kutuydu (`DetailArt`: telefonda en çok 240 px, tablet/masaüstünde 300 px yükseklik) ve başlık/yazar da bandın içinde onun altındaydı. Görsel sayfanın asıl öğesi olmasına rağmen ekranın dörtte biri kadar görünüyordu.

**Karar (mockup: `docs/mockups/detay-gorsel/index.html`):** `DetailBand hero` (yalnız bu beş sayfa; Skill, konu/koleksiyon/profil/topluluk bandları DEĞİŞMEDİ):

| Ekran | Görsel | Başlık · yazar |
|---|---|---|
| Telefon (<768) | Kenardan kenara, köşesiz; yükseklik ≤ `min(68dvh, 560px)`, oran korunur (daha dikeyse yanlarda bulanık zemin); ⋮ görselin sağ üstünde | Görselin ALTINDA, sayfa zemininde |
| Tablet (768–1023) | Ortada, 24 px yan boşluk, `rounded-xl` + gölge; ≤ `min(56dvh, 600px)` | Görselin altında |
| Masaüstü (≥1024) | Solda, genişlik ≤ 520 px (bandın %46'sı), ≤ `min(72dvh, 560px)` | Sağda, alt hizalı (eski Albüm bandı gibi) |

**Uygulama:** `DetailBand` yeni `hero` kipi (`detail-parts.tsx`): görsel bloğu kendi tint'li kutusudur (bulanık zemin yalnız onu doldurur), `lg`+'da `contents` olup bulanık zemin ve ⋮ tüm banda döner; bant tint'i `--band-tint` değişkeniyle (responsive). `DetailArt` boyutları `--art-h` ile büyütüldü. Görselsiz yer tutucuda telefonda dikey boşluk eklendi. Görsel hâlâ kırpılmaz, tıklayınca lightbox açılır.

**Testler:** `tests/messaging-ui/run-detail-pages.mjs` 2c (telefon: büyük + başlık altta), 2f (tablet), 2g (masaüstü yan yana) — 49/49; `run-home-motion` 12/12, `run-quotes` 13/13, `run-result-stats` 11/11, `run-skills-social` 41/41 (`NEXT_PUBLIC_SKILLS_ENABLED=true` ile derlenmiş). Yeni metin yok (İngilizce karşılık gerekmedi). Gerçek cihaza/canlı Supabase'e karşı denenmedi.
