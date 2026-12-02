# 507 — Taslaklar penceresinde "Tümünü yayınla"

Oluştur ekranının üst çubuğundaki **Taslaklarım** penceresi (`DraftsButton`; Prompt · İstek · Workflow · Ayar paketi) artık o türün taslaklarını tek dokunuşla yayına alabiliyor.

- **Düğme**: pencerenin üstünde, listenin üzerinde tam genişlik "Tümünü yayınla". `DraftsButton`'a isteğe bağlı `onPublish` prop'u eklendi; verilmezse düğme çizilmez
  (Skill yayınlanmaz — dosyalı Skill'i yalnız `skill-package` Edge Function'ı yayınlar, `skills_publish_guard`, 413-*; `BULK_PUBLISH_KINDS`).
- **Akış (her zaman onaylı)**: düğme → "Taslaklar kontrol ediliyor…" (listedeki HER taslağın ayrıntısı `loadDetails` ile alınır, yalnız görünen 50 değil) → satır içi onay
  ("N hazır taslak yayınlanacak" + "M taslak atlanacak") → "N taslağı yayınla" → sonuç bandı ("N taslak yayınlandı", başarısız varsa sayısı). Hazır taslak yoksa yalnız
  açıklama + Kapat çıkar.
- **Hangi taslaklar**: yalnız kartta "Paylaşmaya hazır" görünenler (`draftMissing` — oluşturma formlarının yayın denetimiyle aynı kurallar). Eksiği olanlar ve şu an formda açık
  olan taslak (`?edit=`) ATLANIR: açık taslağın formdaki kaydedilmemiş hâli toplu yayınla ezilmesin / form sonradan onu yeniden "taslak"a çevirmesin.
- **Yayınlama** (`lib/supabase/drafts.ts` `publishDrafts`): oluşturma formunun son adımıyla aynı güncelleme — Prompt/Workflow/Ayar paketi `status → published`, İstek
  `is_draft → false`; hepsi `eq(taslak durumu)` ile korunur ve `.select("id")` ile gerçekten bir satırın değiştiği doğrulanır (RLS sessizce eleyebilir). En çok 4 istek birlikte;
  biri başarısız olunca diğerleri sürer. Görünürlük (Herkese açık / Sadece ben) taslağın kendi seçimi olarak KORUNUR. Yayın tetikleyicileri (etiket sayımı, `created_at` yenileme)
  tek tek yayında olduğu gibi çalışır.
- Testler: `npm test` (`unbounded-queries.test.ts` dosyayı `export function` sınırlarından böldüğü için yardımcı kod dosyanın SONUNA konuldu), `tsc`, `eslint` temiz.
  Gerçek Supabase'e/tarayıcıya karşı denenmedi (Playwright tarayıcıları bu ortamda yok).

İngilizce karşılıklar eklendi: `cs.drafts.publishAll|publishChecking|publishing|publishAsk|publishSkip|publishNone|publishConfirm|publishDone|publishFailedSome|publishError`.
