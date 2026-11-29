# 502 — Türkçe arayüzde "Skill" → "Beceri", "Prompt Compare" → "Prompt karşılaştırma"

**Durum: uygulandı (repoda; yalnız görünen Türkçe metin — migration yok, canlıya ayrıca bir şey uygulanmaz; Telegram metni için `telegram` Edge Function'ı elle yeniden deploy edilir).**

## Neden
Kullanıcı Türkçe arayüzde İngilizce "Skill" ve "Prompt Compare" adlarının yerine Türkçe karşılık kullanılmasını istedi (340'taki "Hazır ayar → Ayar paketi" kalıbı). İngilizce arayüz **Skill** ve **Prompt Compare** olarak kalır.

## Değişenler (yalnız görünen Türkçe)
- `lib/i18n/translations*.ts`: `tr` değerlerinde Skill → **beceri/Beceri** (Türkçe ek uyumuyla: `Skill'i` → `beceriyi`, `Skill'ler` → `beceriler`, `Skill'ini` → `becerini`, `Skill'in` → `becerinin`; üçüncü kişi iyelik `herkese açık becerisi yok`). Cümle başı/etiket başı büyük, cümle içi küçük harf (ayar paketi kuralıyla aynı). `{{skills}}` yer tutucusu, `SKILL.md` dosya adı ve DB değerleri değişmedi.
- Prompt Compare: `cmp.title` / `cmp.nav` TR → **Prompt karşılaştırma** (kenar çubuğu, sayfa başlığı, telefon başlığı).
- `features/legal/legal-content.ts` Türkçe cümleleri (Skill bölümleri + API kapsamı) — yalnız ad değişti, **`TERMS_VERSION` artmadı** (anlam değişmedi).
- Telegram botu: `skillScripts` uyarısı ve `/skill` komut açıklaması (`src/lib/public-api/telegram/*` + `node scripts/sync-function-shared.mjs` ile Edge kopyası).
- Playwright senaryoları: `run-nav-layout`, `run-prompt-compare`, `run-discover`, `run-skills-social` metin eşleşmeleri.

## Bilerek değişmeyenler
- Rotalar (`/skills`, `/prompts/compare`), kod/tablo adları, `NEXT_PUBLIC_SKILLS_ENABLED`, `skill` Telegram komutu.
- `lib/notification-message.ts` ve Telegram `notify.ts` kalıpları: SQL tetikleyicilerinin yazdığı "Skill'ini beğendi" metniyle EŞLEŞİR; ekranda gösterilen karşılıkları (`notifMsg.*`, `nc.obj.skill`) "beceri" oldu.
- Kod yorumları ve `docs/` metinleri.

## Doğrulama
`npx tsc --noEmit`, `npm run lint` (0 hata), `npm test` (1671 geçti) temiz; `build-i18n` ve `sync-function-shared` çalıştırıldı. Playwright UI paketleri bu oturumda koşturulmadı (yalnız metin eşleşmeleri güncellendi) — **denenmedi**.
