# 515 — Birincil eylem düğmeleri eylem satırından bölümlerin üstüne taşındı

Kullanıcı kararı (telefonda ekran görüntüsüyle): detay sayfasının eylem satırındaki (`DetailActionBar` `primary`) büyük düğmeler görsel olarak kötü duruyordu.

- **Ayar paketi:** "Studio'da aç" + "Bir promptla dene" "Ayar paketi içeriği" bölümünün hemen üstüne taşındı (telefonda iki düğme yan yana eşit genişlik, `h-12`). Eylem satırında yalnız Beğeni · Yorum · Kaydet · Alıntıla · Paylaş kaldı.
- **İstek:** "Yanıtla" (ziyaretçi) / "İsteği kapat · Yeniden aç" (sahip) "Yaratıcı Yanıtlar" bölümünün içine, yanıt listesinin üstüne taşındı. Koşul (`showManagementAction`) ve davranış aynı.
- **Workflow:** "Adım adım çalıştır" düğmesi kaldırıldı. Çalıştırma moduna "Akış · Pano · Adım adım" anahtarı (ve `?run=1`) ile girilir; Odak'taki "Çalıştır" eylemi değişmedi.

`DetailActionBar`'ın `primary` alanı bu üç türde kullanılmıyor (Sonuç'ta "Promptu aç" hâlâ orada). Veri/migration/çeviri değişikliği yok; yeni metin eklenmedi (İngilizce karşılıklar mevcut anahtarlardır).

Doğrulama: `tsc`, `lint`, `npm test` (1684/1684), `run-detail-pages` 52/52, telefon 390 px ekran görüntüsü. `run-preset-try` 8/10: 3c ve 5 değişiklikten ÖNCE de aynı şekilde kırık (prompt sayfası/Studio kaynaklı).
