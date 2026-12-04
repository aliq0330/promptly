# 522 — Ekip dosya ekranı: tek `view` adresi, Liste | Pano anahtarı, otomatik pano yerleşimi, Gezgin

Kaynak: canvas önerisi (Ekipler — masaüstü/tablet/telefon). Kullanıcı kararı: "birebir yap, bilerek yapılmayan olmasın".

## Ne değişti
- **Adres:** ekip proje sayfası tek `view` parametresiyle çözülür (`project|file|area|board|review`); saf çözümleyici `lib/team-route.ts` (`resolveTeamRoute`), arayüz kancası `features/teams/project/use-team-route.ts`. Eski adresler (`sub=board`, `review=1`, `file=`, `board=`) çalışmaya devam eder. Yeni bağlantı `projectLink(team, project, { view, file, board, … })`.
- **Dosya ekranı:** kök satır liste (`AreaFileList`): Liste | Pano anahtarı, grup **çipleri** (Tümü · gruplar · Bekleyen · + Grup · ⋮), "Senden bekleyen" şeridi, satırlar (durum çipi metinli), boş durum kısayolları, bağlamsal seçim çubuğu (Gruba ekle/Taşı · Gruptan çıkar · Onaya gönder · Sil), **5 sn Geri al** (onay penceresi yok), klavye (↑ ↓ P Esc). Telefonda sabit tam genişlik Ekle; "Pano" telefonda salt okunur önizleme + "Tam ekranda düzenle" (`team-board-preview.tsx`).
- **Pano grubu ve Gruplar sekmesi arayüzden kalktı** (DB'de görünmez kalır: `team_board_groups`). Panolar dosyanın düz listesidir (`fileBoardPagesOf`); `team_reorder_boards` grup şartı aramaz. Pano çubuğunda "Liste" bağlantısı.
- **Panoya otomatik yerleşim (SQL, `20270109100000`):** dosyanın yeni asıl öğesi, yayınlanırken hiç yansıması yoksa dosyanın İLK panosuna yerleşir (ertelenmiş kısıt tetikleyicisi; ilk pano = `board_position`, `spaces.created_at`, `space_id`); dosyanın ilk panosu açılınca mevcut tüm öğeler oraya yerleşir. "Panodan kaldır" kalıcıdır (açılışta eşitleme YOK). Hatalar yutulur: asıl öğe oluşumu asla bozulmaz. Bu yüzden "Panoya ekle" liste/seçim çubuğu/grup menüsünden kalktı; öğe çekmecesindeki ⋮ → "Panoya ekle" (başka/kaldırılmış panoya yerleştirme) ve pano rozetleri kaldı.
- **Gezgin:** `xl`+ sol bölme (proje → dosyalar, mevcut dosya vurgulu, "Yeni dosya"), tablette "Dosyalar" düğmesi + soldan çekmece, telefonda yok (`features/teams/project/team-explorer.tsx`). Öğe çekmecesi tablet 300 px, masaüstü 380 px.
- **Klasör düzeni:** `features/teams/{project,file,review,admin}/` (+ `board/`); importlar betikle yeniden yazıldı, CLAUDE.md yolları güncellendi.
- **Contract dosyaları** (`supabase/contract/20270104100000`, `20270105100000`) aynı otomatik yerleşim koşulunu ve gevşetilmiş `team_reorder_boards`'ı taşır; CI uygulamaz, elle.

## Bilerek bırakılanlar (dürüst liste)
- `LanguageTermScope` + `rewriteAreaTerms` ("Space" → "alan" çalışma anı yeniden yazımı) KALDIRILMADI: ortak Space bileşenlerinin yüzlerce metni prop'a çevrilmeden kaldırmak kullanıcıya "Space" kelimesini sızdırırdı; Playwright (20. senaryo) bunu denetler. Kod borcu olarak sürer.
- Gerçek Supabase'e karşı DENENMEDİ; SQL testleri yerel PostgreSQL'de (normal + `PROMPTLY_CONTRACT=1`), arayüz ağ taklitli Playwright'ta.
- `run-spaces` #30 (iOS klavyesi, "normalde arka plan hafif bulanık") bu işten bağımsız, kişisel Space `Modal` karartısı; CI'daki paketlerde değil.

## Testler
`src/lib/team-route.test.ts`, `team-board.test.ts` (düz pano sayfaları), SQL `team-board-autoplace.sql` (17 kontrol), `team-board-group.sql` uyarlandı (sayımlar yalnız ilgili öğelere bakar), Playwright `run-team-projects` (61), `run-team-board` (23), `run-team-hub`, `run-team-chat-hub`. İngilizce karşılıklar eklendi (`tf.viewMode.*`, `tf.chip.*`, `tf.strip.*`, `tf.empty.*`, `tf.bulk.*`, `tf.explorer.*`, `tf.preview.*`); kullanılmayan eski anahtarlar silindi.
