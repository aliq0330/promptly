# 511 — Workflow sayfasında "Pano" görünümü (Space'siz)

**İstek:** Workflow'u panoda göstermek için Space/üyelik gerekmesin; workflow'u kim görebiliyorsa pano da görünsün.

**Yapılan:** Workflow sayfasındaki görünüm anahtarı `Akış · Pano · Adım adım` oldu. "Pano" (`workflow-board-view.tsx`), mevcut salt okunur
akış diyagramını (`WorkflowFlowDiagram`; Space panosundaki workflow çerçevesiyle aynı bileşen, yerleşim `lib/workflow-flow-layout.ts`)
workflow'un KENDİ verisinden (`useWorkflowFlow` → `fetchWorkflowFlow`) hesaplayıp çizer: adım düğümleri, çıktı → girdi okları, adımın prompt kartı,
kartlar arası ilişkiler.

**Kurallar:**
- Veritabanına hiçbir şey yazılmaz; yeni tablo/migration YOK. Erişim workflow'unkiyle aynıdır (`fetchWorkflowById` RLS'i): adımda yalnız
  okunabilen promptun kimlik + başlığı görünür, özel prompt metni/başlığı sızmaz.
- Salt okunurdur, düzen otomatiktir (herkese aynı); workflow değişince kendiliğinden güncel (2 dk modül önbelleği, `invalidateWorkflowFlow`).
- Telefonda diyagram en az 720 px genişliğinde çizilir ve `ScrollRow` içinde kayar (sayfa yana taşmaz).
- "Akış" (dikey liste) görünümü KALDI: adım ayrıntısı ve telefonda okunabilirlik için. "Space panosu" önizlemesi de KALDI (yalnız Space üyesine
  çıkan, notlar/ek nesneler içeren gerçek pano); iki bölüm artık çakışmaz çünkü biri herkes için hesaplanan görünüm, diğeri üyenin özel tuvalidir.
- Kayıtlı/sürüklenebilir düzen (yazarın kartları yerleştirmesi) YOK; istenirse ayrı iş (workflow'a bağlı düzen sütunu + `save_workflow_content`).

**Test:** `tests/messaging-ui/run-workflow-space.mjs` 5c (ziyaretçi, özel Space bağı varken Pano çizilir, Space adı sızmaz), 5d (Space bağı yok), 8b (390 px taşma yok).
`npm test` 1676/1676, tsc/lint temiz, build temiz. Bu dosyada 10b ve 10c senaryoları (Space önizlemesinin hata/yeniden deneme yolları) değişiklikten ÖNCE de
kırmızıdır (aynı sürümde doğrulandı; 10c aralıklı), `1 pano` aralıklı kırmızı — ayrı iş. Gerçek Supabase'e ve gerçek mobil cihaza KARŞI DENENMEDİ.

**i18n:** `workflow.run.viewBoard`, `workflow.board.{aria,hint,failed}` — TR + EN eklendi, `node scripts/build-i18n.mjs` çalıştırıldı.
