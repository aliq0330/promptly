"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FOCUSABLE_SELECTOR, tabTarget } from "@/lib/modal-focus";
import { TEXT_ENTRY_SELECTOR } from "@/lib/keyboard-open";
import { useKeyboardViewport } from "@/lib/use-keyboard-viewport";
import { isHorizontalScroller, shouldDismiss, windowedVelocity, type DragSample } from "@/lib/sheet-gesture";
import { Portal } from "./portal";

/**
 * Module-level (not React state) reference-counted body scroll lock — a
 * plain counter survives multiple Modal instances mounting/unmounting in
 * any order without each one needing to know about the others, and never
 * fights over whose `useEffect` runs last. Unlocks only when the count
 * genuinely reaches zero, so closing one modal never re-enables scroll
 * while another is still open.
 */
let lockCount = 0;
let previousBodyOverflow = "";

/** Exported for `ImageLightbox` — the same shared, ref-counted lock, not a second one. */
export function lockBodyScroll() {
  if (lockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  lockCount += 1;
}

/**
 * Open modals, oldest first. Escape closes only the TOPMOST one, so a modal
 * opened from inside another (field editor over the preset panel, say) closes
 * alone instead of taking its parent down with it.
 */
const openModals: symbol[] = [];

export function unlockBodyScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.body.style.overflow = previousBodyOverflow;
  }
}

/**
 * Alttan açılan kart (mobil bottom sheet) için aşağı sürükleyerek kapatma. Yalnız dokunmatik: `sheet` varyantında her genişlikte, `dialog`
 * varyantında yalnız `< sm` (ortalanmış pencerede sürükleme yoktur). Sürükleme yalnızca içerik en üstteyken (kaydırılabilir bir ata
 * `scrollTop > 0` ise kaydırma kazanır) ve aşağı yönde başlar; kart parmağı izler, arka plan solar. Eşik (yükseklik/hız) aşılırsa kart
 * aşağı kayarak kapanır ve `onClose` çağrılır, aksi hâlde yaylanarak yerine döner. Textarea/select/aralık kaydırıcısı ve `data-no-sheet-drag`
 * üzerinden başlayan hareket sürükleme sayılmaz (metin seçimi/değer ayarı bozulmasın). Yatay kaydırılan bir şerit (çip satırı, tablo)
 * üzerinde başlayan dokunma da kartı sürüklemez: şeritte parmak hafif aşağı kayınca kart kapanıyordu (kurallar saf `lib/sheet-gesture.ts`).
 *
 * Kart telefonda yerden kopuk durur (altta %5 boşluk, `Modal` içinde `floatWrap`): %75'te üstte %20, %90'da üstte %5 boşluk kalır.
 * Üç basamak: kart %75 yükseklikte açılır; içeriği buna sığmayıp kırpılıyorsa yukarı sürükleyince %90'a genişler (`--sheet-snap`), %90'dayken
 * aşağı sürükleyince %75'e iner, %75'teyken aşağı sürükleyince kapanır. %75'te yukarı hareket önce kartı genişletir, içerik kaydırması
 * genişleyince başlar.
 */
const SHEET_BASE = 0.75;
const SHEET_TALL = 0.9;

function useSheetDismiss(mode: "dialog" | "sheet" | "side", onCloseRef: React.MutableRefObject<() => void>) {
  // Portal içeriği ilk işlemeden SONRA bağlandığı için ref değil state: öğeler gelince etki yeniden çalışır.
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
  // 0 = ilk yükseklik (%75), 1 = genişletilmiş (%90). Etki yeniden kurulsa da korunur.
  const levelRef = useRef<0 | 1>(0);

  useEffect(() => {
    if (mode === "side" || !overlay || !sheet) return;

    let tracking = false;
    let dragging = false;
    let closing = false;
    let startY = 0;
    let lastY = 0;
    let velocity = 0;
    let samples: DragSample[] = [];
    let height = 1;
    // Üç hareket: `dismiss` (ilk yükseklikte aşağı → kapanır), `expand` (ilk yükseklikte yukarı → %90), `shrink` (%90'dayken aşağı → ilk yükseklik).
    let gesture: "dismiss" | "expand" | "shrink" | null = null;
    let expandable = false;
    let startHeight = 0;
    let animating = false;
    let raf = 0;

    const snapPx = (fraction: number) => {
      const reserved = parseFloat(getComputedStyle(overlay).getPropertyValue("--sheet-max-h"));
      const cap = Number.isFinite(reserved) ? reserved : Infinity;
      return Math.round(Math.min(fraction * window.innerHeight, cap));
    };
    const setSnap = (px: number) => sheet.style.setProperty("--sheet-snap", `${px}px`);
    const commitLevel = (level: 0 | 1) => {
      levelRef.current = level;
      if (level === 1) sheet.style.setProperty("--sheet-snap", `${SHEET_TALL * 100}dvh`);
      else sheet.style.removeProperty("--sheet-snap");
    };
    const animateSnap = (from: number, to: number, level: 0 | 1) => {
      if (from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        commitLevel(level);
        return;
      }
      animating = true;
      const t0 = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / 220);
        setSnap(from + (to - from) * (1 - Math.pow(1 - p, 3)));
        if (p < 1) raf = requestAnimationFrame(step);
        else {
          animating = false;
          commitLevel(level);
        }
      };
      raf = requestAnimationFrame(step);
    };

    const enabled = () => mode === "sheet" || window.matchMedia("(max-width: 639px)").matches;
    const blocked = (target: EventTarget | null) => {
      let el = target as HTMLElement | null;
      if (el?.closest?.("textarea, select, input[type=range], [data-no-sheet-drag]")) return true;
      while (el) {
        if (isHorizontalScroller({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflowX: getComputedStyle(el).overflowX })) return true;
        if (el.scrollHeight > el.clientHeight + 1 && el.scrollTop > 0) {
          const overflowY = getComputedStyle(el).overflowY;
          if (overflowY === "auto" || overflowY === "scroll") return true;
        }
        if (el === overlay) break;
        el = el.parentElement;
      }
      return false;
    };
    const dim = (progress: number) => {
      overlay.style.backgroundColor = `rgb(var(--p-scrim) / ${(0.45 * (1 - Math.min(1, progress))).toFixed(3)})`;
    };
    const settle = () => {
      sheet.style.transition = "transform 220ms var(--ease-soft)";
      sheet.style.transform = "translateY(0)";
      overlay.style.transition = "background-color 220ms";
      overlay.style.backgroundColor = "";
      window.setTimeout(() => {
        sheet.style.transition = "";
        sheet.style.transform = "";
        overlay.style.transition = "";
      }, 240);
    };

    let skipDrag = false;
    const onStart = (event: TouchEvent) => {
      if (closing || animating || event.touches.length !== 1 || !enabled()) {
        tracking = false;
        return;
      }
      tracking = true;
      dragging = false;
      gesture = null;
      skipDrag = blocked(event.target);
      startY = lastY = event.touches[0].clientY;
      velocity = 0;
      samples = [{ y: startY, t: event.timeStamp }];
      height = sheet.getBoundingClientRect().height || 1;
      startHeight = height;
      // Yalnız içeriği ilk yüksekliğe sığmayıp kırpılan kart genişleyebilir (kısa bir onay penceresi boşuna uzamaz).
      expandable = levelRef.current === 0 && height >= snapPx(SHEET_BASE) - 3;
    };
    const onMove = (event: TouchEvent) => {
      if (!tracking || skipDrag) return;
      const y = event.touches[0].clientY;
      if (!dragging) {
        const delta = y - startY;
        const level = levelRef.current;
        if (delta < -4 && !expandable) {
          tracking = false;
          return;
        }
        if (Math.abs(delta) <= 8) return;
        gesture = delta > 0 ? (level === 1 ? "shrink" : "dismiss") : "expand";
        dragging = true;
        startY = y;
        sheet.style.animation = "none";
        sheet.style.transition = "none";
        overlay.style.transition = "none";
      }
      event.preventDefault();
      samples.push({ y, t: event.timeStamp });
      velocity = windowedVelocity(samples);
      lastY = y;
      if (gesture === "expand") {
        setSnap(Math.min(snapPx(SHEET_TALL), Math.max(snapPx(SHEET_BASE), startHeight + (startY - y))));
        return;
      }
      if (gesture === "shrink") {
        setSnap(Math.min(snapPx(SHEET_TALL), Math.max(snapPx(SHEET_BASE), startHeight - (y - startY))));
        return;
      }
      const dy = Math.max(0, y - startY);
      sheet.style.transform = `translateY(${dy}px)`;
      dim(dy / height);
    };
    const onEnd = () => {
      if (!tracking || !dragging) {
        tracking = false;
        return;
      }
      tracking = false;
      dragging = false;
      if (gesture === "expand") {
        const open = startY - lastY > 40 || velocity < -0.4;
        animateSnap(Math.round(sheet.getBoundingClientRect().height), open ? snapPx(SHEET_TALL) : snapPx(SHEET_BASE), open ? 1 : 0);
        return;
      }
      if (gesture === "shrink") {
        const range = Math.max(0, startHeight - snapPx(SHEET_BASE));
        const down = lastY - startY > Math.min(60, range * 0.4) || velocity > 0.5;
        animateSnap(Math.round(sheet.getBoundingClientRect().height), down ? snapPx(SHEET_BASE) : snapPx(SHEET_TALL), down ? 0 : 1);
        return;
      }
      const dy = Math.max(0, lastY - startY);
      if (shouldDismiss(dy, height, velocity)) {
        closing = true;
        sheet.style.transition = "transform 220ms cubic-bezier(0.4, 0, 1, 1)";
        // Kart yerden kopuk durur (alttan %5 boşluk): tam çıkması için o boşluğu da aşmalı.
        sheet.style.transform = `translateY(${height + 40 + Math.round(window.innerHeight * 0.1)}px)`;
        overlay.style.transition = "background-color 220ms";
        overlay.style.backgroundColor = "transparent";
        window.setTimeout(() => onCloseRef.current(), 210);
        // Üst bileşen kapatmayı reddederse (ör. "değişiklikler silinsin mi?") kart yerine döner.
        window.setTimeout(() => {
          if (!sheet.isConnected) return;
          closing = false;
          settle();
        }, 450);
      } else {
        settle();
      }
    };

    sheet.addEventListener("touchstart", onStart, { passive: true });
    sheet.addEventListener("touchmove", onMove, { passive: false });
    sheet.addEventListener("touchend", onEnd);
    sheet.addEventListener("touchcancel", onEnd);
    return () => {
      cancelAnimationFrame(raf);
      sheet.removeEventListener("touchstart", onStart);
      sheet.removeEventListener("touchmove", onMove);
      sheet.removeEventListener("touchend", onEnd);
      sheet.removeEventListener("touchcancel", onEnd);
    };
  }, [mode, overlay, sheet, onCloseRef]);

  return { overlayRef: setOverlay, sheetRef: setSheet };
}

/** Sürükleme tutamacı (görsel ipucu; dokunma hedefi değil — hareket kartın her yerinden başlar). */
function SheetGrabber({ always }: { always: boolean }) {
  // İç içe: sarmalayıcı doğrudan çocuk olduğu için `*:` kurallarını (gölge/dolgu) alır; çubuğun kendisi almaz.
  return (
    <div aria-hidden style={{ boxShadow: "none" }} className={"pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center" + (always ? "" : " sm:hidden")}>
      <span className="mt-1.5 block h-1 w-9 rounded-full bg-border-strong/70" />
    </div>
  );
}

/**
 * Shared modal shell: portals to `document.body` (see portal.tsx — this is
 * what actually fixes a modal opened from inside a prompt card rendering
 * behind/under other cards' content, since it's no longer trapped in that
 * card's `relative z-10` footer stacking context), dims + blocks the
 * background, locks page scroll while open, and closes on Escape or a
 * backdrop click. `children` is the modal panel itself (its own
 * `bg-surface`/width/`onClick` stopPropagation) — this component only owns
 * the parts that were actually broken (stacking, scroll, escape), not the
 * panel's own layout, so each modal keeps its own content shape.
 */
export function Modal({
  onClose,
  labelledBy,
  children,
  variant = "dialog",
  overLayers = false,
  centered = false,
}: {
  onClose: () => void;
  labelledBy: string;
  children: React.ReactNode;
  /** Tam ekran katmanların (hikâye görüntüleyici z-60) ÜSTÜNDE açılır — o katmandan açılan pencereler için. */
  overLayers?: boolean;
  /**
   * `dialog` (varsayılan): mobilde alt sayfa, `sm`+ ortalanmış pencere.
   * `sheet`: HER genişlikte alta yapışık alt sayfa (Bottom Sheet) — çocuk
   *   kendi `max-h`/kaydırmasını verir.
   * `side`: sağa yapışık, tam yükseklikte panel (masaüstü/yatay tablet).
   */
  variant?: "dialog" | "sheet" | "side";
  /**
   * Küçük seçim/onay pencereleri: telefonda da ekranın ORTASINDA açılır (alt sayfa değil), sürükleyerek kapanmaz. Yalnız `dialog`
   * varyantında anlamlıdır.
   */
  centered?: boolean;
}) {
  // Registered once per mount (not per `onClose` identity) so a parent
  // re-rendering never re-orders the stack and steals Escape from its child.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const { overlayRef: setSheetOverlay, sheetRef } = useSheetDismiss(centered && variant === "dialog" ? "side" : variant, onCloseRef);
  // Odak yönetimi (docs/history/419-*): açılışta odak pencereye girer, Tab pencerenin içinde döner, kapanınca açan öğeye geri verilir.
  const [overlayEl, setOverlayEl] = useState<HTMLDivElement | null>(null);
  const overlayElRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useCallback(
    (element: HTMLDivElement | null) => {
      setSheetOverlay(element);
      setOverlayEl(element);
    },
    [setSheetOverlay],
  );
  useEffect(() => {
    overlayElRef.current = overlayEl;
  });
  const [opener] = useState(() => (typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null));
  useEffect(() => {
    if (!overlayEl) return;
    // Çocuk kendi alanına `autoFocus` verdiyse (klavye açmak istemeyen dokunmatikte verilmez) dokunulmaz; yoksa odak pencerenin kendisine girer.
    const panel = overlayEl.firstElementChild as HTMLElement | null;
    if (panel && !overlayEl.contains(document.activeElement)) {
      panel.setAttribute("tabindex", "-1");
      panel.style.setProperty("outline", "none");
      panel.focus({ preventScroll: true });
    }
    return () => {
      if (opener && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [overlayEl, opener]);
  // Ekran klavyesi açıkken (iOS Safari) katman görünür alana oturur: alt sayfa klavyenin ÜSTÜNDE kalır, başlığı ekranın dışına kaçmaz.
  const keyboard = useKeyboardViewport();
  const fitKeyboard = Boolean(keyboard) && variant !== "side";
  // Klavye açıkken pencere KART olarak kalır (docs/history/470-*; 378/468/469'daki opak tam ekran kaplamanın yerine): katman görünür alana
  // oturur, kart klavyenin hemen üstünde yerden kopuk durur, arkada her zamanki karartılmış sayfa görünür. `--sheet-max-h`: kart görünür
  // alanın üst/alt 8 px boşluğuna sığar.
  const overlayStyle =
    keyboard && fitKeyboard
      ? ({ top: keyboard.top, height: keyboard.height, bottom: "auto", "--sheet-max-h": `${keyboard.height - 16}px`, "--sheet-snap": `${keyboard.height - 16}px` } as React.CSSProperties)
      : undefined;
  // Telefonda alttan açılan kart ekranın dibine YAPIŞMAZ (docs/history/380-*): altta %5 boşluk (alt güvenli alandan az olamaz; klavye açıkken
  // 8 px), yanlardan 10 px, dört köşesi yuvarlak. Toplam yükseklik %75 (üstte %20), yukarı sürüklenince %90 (üstte %5).
  // Sarmalayıcı dokunmayı geçirir ki kartın yanındaki/altındaki boşluğa dokunmak (arka plan gibi) pencereyi kapatsın.
  const floatWrap = (keyboard ? "max-sm:mb-2 " : "max-sm:mb-[max(5dvh,env(safe-area-inset-bottom))] ") + "max-sm:pointer-events-none ";
  const floatCard = "max-sm:*:pointer-events-auto max-sm:*:!w-[calc(100%-1.25rem)] max-sm:*:!rounded-xl ";
  // iOS 26'nın saydam Otomatik Doldur çubuğu düzen görünümünün DIŞINDA durur; WebKit `fixed` katmanları (karartı dahil) oraya çizmez ve
  // o şeritte belgenin kendisi görünür. Görünür alanın altından başlayan, BELGEYE bağlı (`absolute`) bir karartı o şeridi de aynı tonda
  // boyar; görünür alanla çakışmaz (karartı ikiye katlanmaz). Karartı ve bulanıklık klavye açıkken de normaldekiyle AYNIDIR (docs/history/471-*).
  const underlay =
    keyboard && fitKeyboard ? (
      <div
        aria-hidden
        className={"pointer-events-none absolute inset-x-0 h-dvh animate-fade-in bg-scrim backdrop-blur-[2px] " + (overLayers ? "z-(--z-toast)" : "z-(--z-overlay)")}
        style={{ top: keyboard.pageBottom }}
      />
    ) : null;
  const keyboardHeight = keyboard?.height ?? 0;
  useEffect(() => {
    if (!keyboardHeight) return;
    const timer = window.setTimeout(() => {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && active.matches(TEXT_ENTRY_SELECTOR) && active.closest("[role=dialog]")) active.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [keyboardHeight]);
  useEffect(() => {
    lockBodyScroll();
    const id = Symbol("modal");
    openModals.push(id);
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && openModals[openModals.length - 1] === id) onCloseRef.current();
    }
    function handleTab(event: KeyboardEvent) {
      if (event.key !== "Tab" || openModals[openModals.length - 1] !== id) return;
      const root = overlayElRef.current;
      if (!root) return;
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) => element.getClientRects().length > 0);
      if (items.length === 0) {
        event.preventDefault();
        (root.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
        return;
      }
      const target = tabTarget(items.length, items.indexOf(document.activeElement as HTMLElement), event.shiftKey);
      if (target >= 0) {
        event.preventDefault();
        items[target].focus();
      }
    }
    document.addEventListener("keydown", handleEscape);
    document.addEventListener("keydown", handleTab);
    return () => {
      document.removeEventListener("keydown", handleEscape);
      document.removeEventListener("keydown", handleTab);
      const index = openModals.indexOf(id);
      if (index >= 0) openModals.splice(index, 1);
      unlockBodyScroll();
    };
  }, []);

  // Layout: a vertical flex column where the panel row uses auto margins
  // (never `items-center`/`items-end`, which clip the top of a panel taller
  // than the viewport so it can't be scrolled into view).
  //   - mobile (<sm): the panel docks to the bottom edge as a sheet —
  //     full width, square bottom corners, slides up.
  //   - sm and up:   a centered dialog that fades + scales in.
  // Every panel in the app is `w-full max-w-* rounded-lg border ... shadow-lg`,
  // so the sheet treatment is applied with direct-child (`*:`) variants here
  // instead of editing each modal.
  if (variant !== "dialog") {
    const isSide = variant === "side";
    return (
      <Portal>
        <div
          ref={overlayRef}
          className={
            "fixed inset-0 flex animate-fade-in bg-scrim " +
            "backdrop-blur-[2px] " +
            (overLayers ? "z-(--z-toast) " : "z-(--z-overlay) ") +
            (isSide ? "justify-end" : "flex-col justify-end")
          }
          style={overlayStyle}
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy}
          onClick={onClose}
        >
          <div
            ref={sheetRef}
            className={isSide ? "flex h-full animate-panel-in" : "relative flex w-full justify-center animate-sheet-up *:!max-h-[min(var(--sheet-snap,75dvh),var(--sheet-max-h,100dvh))] " + floatWrap + floatCard}
            onClick={(event) => event.stopPropagation()}
          >
            {!isSide && <SheetGrabber always />}
            {children}
          </div>
        </div>
        {underlay}
      </Portal>
    );
  }

  if (centered) {
    return (
      <Portal>
        <div
          ref={overlayRef}
          className={"fixed inset-0 flex flex-col overflow-y-auto bg-scrim p-4 animate-fade-in backdrop-blur-[2px] " + (overLayers ? "z-(--z-toast)" : "z-(--z-overlay)")}
          style={overlayStyle}
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy}
          onClick={onClose}
        >
          <div ref={sheetRef} className={"relative my-auto flex w-full justify-center animate-pop-in *:shadow-pop"} onClick={(event) => event.stopPropagation()}>
            {children}
          </div>
        </div>
        {underlay}
      </Portal>
    );
  }

  return (
    <Portal>
      <div
        ref={overlayRef}
        className={"fixed inset-0 flex flex-col overflow-y-auto bg-scrim animate-fade-in sm:p-4 backdrop-blur-[2px] " + (overLayers ? "z-(--z-toast)" : "z-(--z-overlay)")}
        style={overlayStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={onClose}
      >
        <div
          ref={sheetRef}
          className={
            "relative mt-auto flex w-full justify-center animate-sheet-up sm:mb-auto sm:animate-pop-in " + floatWrap + " " +
            "*:shadow-pop max-sm:*:max-w-none " + floatCard +
            // Alttan açılan kart en çok ekranın %75'i (alttan %5 boşlukla: üstte %20, docs/history/242-*, 380-*). Başlık/düğme satırı sabit, ortası kayar:
            // kartın kendisi `flex flex-col` + kaydırılan gövde (`SheetFrame`) olmalı.
            "max-sm:*:!max-h-[min(var(--sheet-snap,75dvh),var(--sheet-max-h,100dvh))] " +
            // Klavye açıkken alt güvenli alan yoktur: kartın altı klavyeye yapışır (altta bulanık/boş şerit kalmaz). Kart yüzerken alt güvenli alanı boşluk karşılar.
            (keyboard ? "max-sm:*:pb-2" : "max-sm:*:pb-5")
          }
        >
          <SheetGrabber always={false} />
          {children}
        </div>
      </div>
      {underlay}
    </Portal>
  );
}
