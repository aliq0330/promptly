# 496 — MCP `save_prompt_draft`: kategori ve alt kategori

**Sorun:** `update_my_draft` kategori/alt kategori alıyordu, `save_prompt_draft` almıyordu (`category: null` sabitti); `get_my_prompt` de bunları döndürmüyordu.

**Yapılan**
- `mcp/src/server.ts` (+ `supabase/functions/mcp/server.ts` kopyası): `save_prompt_draft` girdisine `category?: string | null`, `subcategory?: string | null` (taksonomi SLUG'ı). Verilmezse/boşsa `null` — eski davranış aynı.
- Yeni kategori sistemi YOK: değerler mevcut `import_prompts` RPC'sinden geçer; RPC slug'ı `taxonomy_categories`/`taxonomy_subcategories` ile **içerik türüne göre** doğrular. Tanınmayan slug hata değildir: taslak kategorisiz kaydedilir, rapor öğesine `category_dropped` / `subcategory_dropped` uyarısı düşer. Kategori yoksa alt kategori yok sayılır.
- `src/lib/public-api/me.ts` `getMyPrompt`: `category`/`subcategory` döner (`api_me_prompt` imzası değişmedi — yıkıcı migration yok; yazarın kendi satırı RLS ile okunur). Liste özetleri değişmedi.
- Testler: `mcp/test/remote.test.ts` (iletim, verilmeyince null, `get_my_prompt` dönüşü).

**Canlıya alma:** Edge Function CI ile deploy EDİLMEZ — `mcp` ve `api` işlevleri elle yeniden deploy edilmelidir.
