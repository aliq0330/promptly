# 9.490 — Prompt Compare: iki promptu (ve sürümlerini) yan yana karşılaştırma

Kullanıcı mockup'ı onayladı ve "önerilerinle uygula, merge et" dedi. **Bu dosya aynı zamanda İLERLEME NOTUDUR** (limit dolarsa devam edecek oturum buradan okur; bitince durum tablosu güncellenir).

## Kararlar (kullanıcıyla netleşti)
- **Yer:** ana giriş prompt sayfasındaki ⋮ menüsü ("Karşılaştırmaya ekle", `post-menu.ts` `compare`, yalnız prompt, herkese açık yayında ya da kendi promptu) ve sürüm geçmişi paneli ("Sürümleri karşılaştır"). Ayrı sayfa `/prompts/compare`; kenar çubuğunda "Çalışma" grubunda (`nav-items.ts`), telefonda «Sen» kısayol ızgarasında.
- **Akış:** ⋮ → "Karşılaştırmaya ekle" prompt kimliğini kısa süre (24 sa, yalnız kimlik) tarayıcıda bekletir (`lib/prompt-compare/tray.ts`); ikinci prompt eklenince karşılaştırma açılır. Derin bağlantı `?prompt=<id>` / `?a=&b=&av=&bv=&tab=&mode=`.
- **Arayüzde 2 prompt (A/B)**; veri modeli ve veritabanı 3'e kadar hazır (`MAX_SLOTS`, konum 0–2). Üçüncü yuva arayüze sonra eklenir.
- **AI (analiz + Smart Merge) YALNIZ kullanıcının kendi API anahtarıyla tarayıcıdan** (`lib/ai-generate`; Gemini/OpenAI). Promptly'nin sunucusunda model çağrısı YOKTUR ve anahtar Supabase'e ASLA gitmez (CLAUDE.md §7). Anahtar yoksa "Analiz için sağlayıcı ve anahtar gerekir" gösterilir, uydurma skor yok.
- **Skor nasıl üretilir (arayüzde yazılı):** model sekiz ölçütü 0–100 puanlar; toplam = sekiz ölçütün ortalaması (istemcide hesaplanır, modelin iddiası değil); fark < 3 = berabere; eksik/geçersiz skor reddedilir.
- **DNA:** Prompt DNA sisteminde PUAN yok (yalnız bölümler). Eksen değeri = o eksenin uygulanabilir DNA bölümlerinin kaçının dolu olduğu (KAPSAM); arayüz "kalite puanı değil" der. Kaynak: yazarın kayıtlı DNA'sı (yalnız güncel sürümde) ya da metinden yerel DNA analizi.
- **Çıktılar:** yalnız mevcut `prompt_media` (yazarın çıktısı) ve `prompt_results` (kullanıcı sonuçları). `generator_prompt_results` diye bir tablo YOK. Aynı model/seed/ayar karşılaştırması sonuçlarda kayıtlı olmadığı için SUNULMAZ. Çıktıların AI analizi ilk sürüm KAPSAM DIŞI.
- **Oturum:** `prompt_comparisons` + `prompt_comparison_items` (yalnız referans: prompt kimliği + sürüm no); prompt metni kopyalanmaz. RLS yalnız sahibi; öğe koruması başkasının özel/taslak/topluluk/ekip/silinmiş promptunu reddeder (`compare_forbidden`), kişi başına 50.

## Durum
| Aşama | Durum |
|---|---|
| Saf çekirdek `src/lib/prompt-compare/*` (diff, metrics, structure, dna, findings, access, ai-eval, smart-merge, result-cache, url-state, tray, versions) + testler | yapıldı |
| Migration `20261227100000_prompt_comparisons.sql` + `supabase/tests/prompt-comparisons.sql` (yerel PG16, FAILED=0) + smoke-test | yapıldı |
| Veri katmanı `lib/supabase/prompt-comparisons.ts`, hata kodları (`server-errors.ts`) | yapıldı |
| TR/EN metinleri `translations-prompt-compare.ts` | yapıldı |
| Menü kuralı `post-menu.ts` (+ test) | yapıldı |
| Arayüz `features/prompt-compare/*`, rota, nav, ⋮ satırı, geçmiş paneli düğmesi | yapılacak |
| Playwright UI paketi (3 viewport) | yapılacak |
| tsc / lint / npm test / build, PR, merge | yapılacak |
