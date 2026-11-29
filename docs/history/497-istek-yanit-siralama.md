# 497 — İstek yanıtları: Üste çıkar, karşılaştırmaya ekle, seçim ekranı

**Sorun:** İstek sayfasında yanıtlar tam birer `PromptCard` olarak alt alta diziliyordu: 6 yanıt = 6 aynı ağırlıkta büyük kart; seçilen yanıt yalnız küçük bir rozetle ayrışıyordu, isteyen kişinin "Bu yanıtı seç"i düz yazı bağlantısıydı, iki yanıtı kıyaslamanın yolu yoktu, topluluk iyi yanıtı yukarı çıkaramıyordu. (Mockup'lar: Claude tuvali, E düzeni + H/I/J/K seçim ekranları.)

## Yapılan

**Veritabanı** (`20261228100000_request_response_boosts.sql`, yalnız ekleyici; test `supabase/tests/request-response-boosts.sql`, 26 madde)
- `request_response_boosts` (kişi başına YANIT başına tek oy; istemciye kapalı) + `set_response_boost(p_prompt_id, p_on)` + `request_response_boost_state(p_request_id)` (STABLE, ziyaretçiye açık; kim oy verdi ASLA dönmez).
- Kurallar sunucuda: yalnız yayında + herkese açık + topluluğa/ekibe ait olmayan istek yanıtı; yazar kendi yanıtını, **istek sahibi** hiçbir yanıtı yükseltemez (onun aracı "seç"); engel iki yönlü; askı (`enforce_can_post`); saatte 60 oy; **bir istekte kişi başına 3 hak** (`request_boost_limit()`, danışma kilidiyle eşzamanlı çağrı sınırı aşamaz); geri alınca hak geri gelir. Kodlar: `boost_limit`, `self_boost_not_allowed`, `request_owner_cannot_boost`, `interaction_blocked`, `not_found`.
- Sayaç sütunu YOK (sıcak `prompts` tablosuna dokunulmadı): sayılar istek başına `count(*) group by` ile RPC'den gelir.
- `prompt_requests.selection_note` (≤ 300, herkese açık "istek sahibinin notu") + `select_request_response(p_request_id, p_response_prompt_id, p_note)` (eski `select_prompt_request_response` + not; eski RPC durur). Not, seçim kalkınca/başka yanıta geçince tetikleyiciyle (`prompt_requests_selection_note_guard`) temizlenir; RPC işlem-yerel `promptly.selection_note_set` işaretiyle kendi notunu korur.
- **Bildirim cümlesi değişmedi** (`notification-message.ts` kalıbı `Yanıtın "…" isteği için seçildi!` ile eşleşir); not seçilen kartta görünür.

**İstemci** (`src/features/requests/`)
- `ResponseList` yanıt bölümünü çizer; `ResponseRow` (E düzeni: solda Üste çıkar sütunu, küçük görsel, başlık, yazar·araç·zaman, tek satır prompt, eylemler; telefonda sütun yerine satır altı düğme çifti), `SelectedResponseCard` (J), `ResponsePickerDialog` (I masaüstü / K telefon: ortak `Modal`), `CompareTray`.
- Sıralama: Topluluk sırası (oy › kopyalama › yenilik) · En yeni · En çok kopyalanan; **seçilen yanıt her sırada ilk**. Sıra anlık görüntüsü (`rankBoosts`) yükleme ve sıralama değişiminde alınır: oy verince satır parmağın altından KAYMAZ. Saf kurallar `lib/request-responses.ts`.
- **Karşılaştırma yeni ekran değil**: her satırda "Karşılaştırmaya ekle", seçim (en çok 2 = `prompt-compare` `MAX_SLOTS`) bu isteğe özel `sessionStorage`'da (yalnız kimlik); "Karşılaştır" `/prompts/compare?a=&b=&req=<istek>&tab=outputs|difference`'a gider. `req` parametresiyle karşılaştırma sayfası "İsteğe dön" bağlantısı gösterir ve istek sahibine iki yanıt için "Bunu seç" verir (`RequestCompareContext`, aynı onay penceresi + aynı RPC).
- Seçim: "Seçtikten sonra isteği kapat" kutusu YOK — yanıt seçilince istek zaten `answered` (yeni yanıta kapalı); yeniden açmak = seçimi kaldır (bandın "Seçimi kaldır" düğmesi / kartın ⋮ menüsü, onaylı).
- Okuma başarısızsa (ağ/eski veritabanı) Üste çıkar hiç çizilmez ve sıralama "En yeni" ile açılır; sayfa yine çalışır. `selection_note` isteğe bağlı sütundur (`OPTIONAL_COLUMNS`).
- Seçim sonucu liste önbelleğinde olmayan istekte (doğrudan bağlantı) de görünür: `selectResponse` sonucu döner, detay sayfası yerelde de tutar (önceden yalnız önbellekteki istek güncelleniyordu).
- Yeni ikon `Scale` (Phosphor `scales`); çeviriler `translations-request-responses.ts` (`rr.*`, `cmp.fromRequest|pickThis|pickedThis`, `error.boostLimit|selfBoost|requestOwnerBoost|selectionNoteTooLong`) — TR + EN eklendi.

## Sınırlar / yapılmayanlar
- Satırda beğeni düğmesi yok (yalnız sayı; tepki prompt sayfasında). H (satır içi onay) mockup'ı uygulanmadı: onay masaüstünde de pencere (I), telefonda alttan kart (K).
- Karşılaştırma 2 yanıtla (sayfa 2 yuva destekliyor; veritabanı 3'e hazır). "N sıra yükseldi" etiketi yok (geçmiş sıra tutulmuyor). Oy için bildirim yok.
- Gerçek Supabase'e/cihaza karşı denenmedi; SQL testi yerel PostgreSQL 16'da, arayüz testi ağ taklitli Playwright'ta (`tests/messaging-ui/run-request-responses.mjs`, port 4343, `ui` CI işine eklendi).

**Canlıya alma:** migration CI ile uygulanır (`deploy.yml`); Edge Function değişmedi.
