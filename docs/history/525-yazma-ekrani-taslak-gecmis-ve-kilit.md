# 525 — Yazma ekranında taslak kaydı: kilit açılmıyor, ✕ geriye sarıyor

Belirti: çok taslak üretip (sonra "Tümünü yayınla", 507) normal bir gönderi paylaşılınca kayıt oluyor ama ekran kapanmıyor; ✕ da çıkmıyor, kayıt sayısı kadar geri sarıyor.

Kök neden iki parçaydı (507'nin kendisi değil, çok taslak akışını görünür kıldı):

1. **Kilit açılmıyordu.** `handleSaveDraft` yeni taslağı kaydedince adresi `/create?edit=<id>`'ye çevirir; aynı form örneği yaşadığı için `isSubmitting` `true` kalıyordu ve sonraki "Paylaş" (`publish()` ilk satırı) sessizce dönüyordu. İstek formunda aynı hata vardı. Artık başarı yolunda `setIsSubmitting(false)`.
2. **Geçmiş şişiyordu.** Yazma ekranı içindeki adres değişimleri (`?edit=` geçişi, `varsFailed`/`outputFailed` yönlendirmesi, taslaklar penceresinde "Devam et") `push` idi; her biri geçmişe bir `/create` kaydı ekliyor, ✕ (`useComposeLeave` → `router.back()`) önceki yazma ekranlarına dönüyordu. Hepsi `replace` oldu. Yayından sonra içeriğe gidiş `push` olarak kaldı.

Not: ✕'in `router.back()` kullanması bilerek korundu (geldiği sayfaya dönmek). Dosyalar: `create-prompt-form.tsx`, `create-request-form.tsx`, `drafts-button.tsx`. Çeviri eklenmedi (görünen metin yok). Gerçek tarayıcıda/Supabase'e karşı denenmedi; `tsc` ve `eslint` temiz.

## Ek: taslaktan Paylaş yayınlıyor ama ekranda kalıyor (asıl kök neden)

Canlı Postgres günlüğü: `null value in column "type" of relation "prompt_variables" violates not-null constraint` (POST `/rest/v1/prompt_variables` → 400). `replaceVariablesForPrompt` düz metin değişkenlerde `type/options/config` göndermiyordu; aynı promptta tipli + düz değişken karışınca PostgREST toplu eklemede eksik anahtarı açık `NULL` yazar (sütun DEFAULT'u uygulanmaz) → ekleme reddedilir. Prompt zaten yayınlanmıştı, ama `saveVariables` `false` dönünce form "sayfada kal" yoluna girdi ve hata mesajı telefonda KAPALI olan "Kim görsün?" adımının içinde kaldığı için görünmedi.

- `prompt-variables.ts`: bir satır tipliyse HER satır `type/options/config` taşır.
- `create-prompt-form.tsx`: `publishError` oluşunca "Kim görsün?" adımı açılır ve oraya kaydırılır (`revealComposeField("compose-publish")`).
- Bilinen zararsız gürültü: önizleme kartı `prompt_likes`'ı `prompt_id=in.(preview)` ile sorgular (400). Dokunulmadı.
