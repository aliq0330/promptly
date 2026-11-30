# 504 — Avatar yuvarlak, alt kartta yatay şerit kapatmaz, Sana özel kart çizgisi

Üç küçük düzeltme (kullanıcı kararıyla; mockup `docs/mockups/modal-kaydirma/`, seçilen çözüm **B**).

1. **Avatar tam yuvarlak.** `components/ui/avatar.tsx` `rounded-sm` → `rounded-full` (473'ün "avatar kare köşeli" kararı geri alındı; CLAUDE.md'deki
   `rounded-full` istisnası zaten avatar içindi). Profildeki kamera düğmesi de aynı dile uydu. Topluluk/ekip görselleri (`GroupAvatar`, `TeamMark`)
   avatar değil kimlik karosudur, kare kaldı.
2. **Alt kartta yatay şerit kartı kapatmaz.** Neden (`useSheetDismiss`, `modal.tsx`): kod yalnız dikey hareketi izliyordu (şeritte 8 px aşağı kayma kartı
   sürüklemeye başlatıyordu) ve bırakırken hız TEK son örnekten hesaplanıyordu (küçük bir kayma "fırlatma" sayılıyordu).
   Çözüm B: yatay kaydırılabilen (`overflow-x: auto|scroll` + taşan genişlik) bir öğenin üzerinde başlayan dokunma kartı hiç sürüklemez
   (`blocked()` içinde). Ek: hız son ~100 ms'den, fırlatmayla kapanmak için en az 48 px. Kurallar saf `lib/sheet-gesture.ts` (+ `sheet-gesture.test.ts`).
   Yeni bir yatay şerit için ayrıca bir işaret gerekmez (genel algı); şeritten kapatma isteniyorsa kartın şerit dışı alanı sürüklenir.
3. **Sana özel'de kartlar arası çizgi.** `FeedGrid` yeni `dividers` prop'u: her gönderinin altına profil satırlarındakiyle aynı `border-b border-border`.
   Yalnız Sana özel'de açık (`feed-tabs.tsx`); "Öne çıkan" kart ve kişi öneri şeridi çizgisiz.

İngilizce karşılık: yeni görünen metin yok.
