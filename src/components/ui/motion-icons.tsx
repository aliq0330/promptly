"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/*
 * Promptly'nin kendi hareketli ikonları (docs/history/335-*). Tepki emojileriyle aynı ilke: dış kütüphane yok, sayfa açılışında hiçbir şey
 * oynamaz — ikon yalnızca bir kullanıcı eylemi ya da durum değişimi `seq`'i artırınca bir kez oynar (svg `key` ile yeniden kurulur).
 * Animasyonlar `globals.css`'teki `.mi-*` kurallarıdır; hareketi azalt açıkken tüm süreler 0'a iner, ikon dinlenme karesinde kalır.
 * Şekiller sitenin ikon diliyle aynıdır (docs/history/377-*): Phosphor Bold (Phosphor Icons, MIT) — tek kalınlık, tek ton. Phosphor'un
 * 256'lık ızgarasındaki şekiller 24'lük `viewBox` içinde `<g transform="scale(.09375)">` ile çizilir; böylece `globals.css`'teki `.mi-*`
 * hareketleri (24 birimlik kaynak noktaları/öteleme) değişmeden çalışır. Çizgi parçalarında kalınlık 24/256 (= Phosphor Bold).
 */

/** Phosphor 256 ızgarası → 24 birimlik `viewBox`. */
const PH = "scale(0.09375)";
/** Phosphor Bold kontur kalınlığı (256 ızgarasında). */
const PH_STROKE = 24;

function Ph({ children, line = false }: { children: React.ReactNode; line?: boolean }) {
  return (
    <g transform={PH} {...(line ? { strokeWidth: PH_STROKE } : {})}>
      {children}
    </g>
  );
}

export interface MotionIconProps {
  size?: number;
  /** Yalnız çizgi ikonlarda (tik, ok, +, takip) kullanılır; dolgu ikonlar yok sayar. */
  strokeWidth?: number;
  className?: string;
  /** 0 / verilmedi = dinlenme; her artışta animasyon bir kez oynar. */
  seq?: number;
}

function Svg({
  size = 24,
  strokeWidth = 2.25,
  className,
  seq,
  kind,
  line = false,
  children,
}: MotionIconProps & { kind: string; line?: boolean; children: React.ReactNode }) {
  return (
    <svg
      key={seq ?? 0}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      {...(line
        ? { fill: "none", stroke: "currentColor", strokeWidth, strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
        : { fill: "currentColor" })}
      aria-hidden
      focusable="false"
      className={cn("mi", `mi-${kind}`, seq ? "mi-play" : undefined, className)}
    >
      {children}
    </svg>
  );
}

/** Çöp kutusu: üzerine gelince kapak hafifçe kalkar; `seq` artınca kapak açılır, içindekiler düşer, kapak kapanır (0,9 sn). */
export function TrashIcon(props: MotionIconProps) {
  return (
    <Svg {...props} kind="trash" line>
      <g className="mi-lid">
        <Ph line>
          <path d="M216,64H40" />
          <path d="M96,64V40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8V64" />
        </Ph>
      </g>
      <g className="mi-bin">
        <Ph line>
          <path d="M200,64V208a8,8,0,0,1-8,8H64a8,8,0,0,1-8-8V64" />
          <path className="mi-l1" d="M104,104v64" />
          <path className="mi-l2" d="M152,104v64" />
        </Ph>
      </g>
    </Svg>
  );
}

/** Tik: `drawn` olunca çizilerek gelir (kopyalandı, kaydedildi, takip ediliyor). */
export function CheckDrawIcon({ drawn = true, ...props }: MotionIconProps & { drawn?: boolean }) {
  return (
    <Svg {...props} kind="check" line>
      <path className={cn("mi-chk", drawn && "mi-chk-on")} pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  );
}

/** Yer imi gövdesi ve kıvılcımı: `BookmarkGlyph` (docs/history/532-*) ile AYNI çizim, 24'lük ızgarada. */
const BOOKMARK_BODY = "M7 4.5h10a1 1 0 0 1 1 1V20l-6-4.2L6 20V5.5a1 1 0 0 1 1-1z";
const BOOKMARK_SPARK = "M12 7.7l.85 1.75 1.75.85-1.75.85L12 12.9l-.85-1.75-1.75-.85 1.75-.85z";

/** Yer imi: `filled` olunca alttan yukarı dolar; `popSeq` artınca (yalnız kaydedilirken) sıçrar ve beş kıvılcım çıkar. */
export function BookmarkIcon({ filled, popSeq = 0, size = 24, className }: Omit<MotionIconProps, "seq"> & { filled: boolean; popSeq?: number }) {
  const sparks = [-70, -35, 0, 35, 70];
  return (
    // Kök <span> DEĞİL <i>: kartlardaki `CARD_SAVE_CLASS = "[&>span]:hidden"` düğmenin doğrudan <span> çocuklarını (sayıyı) gizler; kök <span> olursa ikonun kendisi de gizlenirdi.
    <i key={popSeq} data-filled={filled} className={cn("mi-bm relative inline-block shrink-0 not-italic", popSeq > 0 && filled && "mi-bm-pop", className)} style={{ width: size, height: size }}>
      {/* `m-auto`: kutuya dolgu verilirse (Odak rayı `box-content p-1.5`) ikon dolgulu kutunun sol-üstüne yapışmasın, ortada kalsın. */}
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" className="absolute inset-0 m-auto">
        <path d={BOOKMARK_BODY} />
        <path d={BOOKMARK_SPARK} fill="var(--icon-accent, currentColor)" stroke="var(--icon-accent, currentColor)" strokeWidth={1} />
      </svg>
      {/* Dolu hâl (kaydedildi): gövde alttan yukarı dolar, kıvılcım zemin renginde kalır. */}
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" className="mi-bm-fill absolute inset-0 m-auto">
        <path d={BOOKMARK_BODY} />
        <path d={BOOKMARK_SPARK} fill="var(--color-background)" stroke="var(--color-background)" strokeWidth={1} />
      </svg>
      {popSeq > 0 && filled && (
        <span aria-hidden className="mi-sparks">
          {sparks.map((angle) => (
            <i key={angle} style={{ ["--a" as string]: `${angle}deg` }} />
          ))}
        </span>
      )}
    </i>
  );
}

/** Raptiye (Sabitle): sabitlenmemişken yatık ve çizgi; kullanıcı SABİTLEYİNCE yukarıdan düşüp oturur, altında bir halka yayılır (liste açılışında oynamaz). */
export function PinIcon({ pinned, size = 24, className }: Omit<MotionIconProps, "seq"> & { pinned: boolean }) {
  const [previous, setPrevious] = useState(pinned);
  const [dropped, setDropped] = useState(false);
  if (pinned !== previous) {
    setPrevious(pinned);
    setDropped(pinned);
  }
  return (
    <i data-pinned={pinned} data-drop={dropped && pinned} className={cn("mi-pin relative inline-flex shrink-0 items-center justify-center not-italic", className)} style={{ width: size, height: size }}>
      {/* Phosphor raptiyesi zaten çapraz durur; sabitlenince Fill gövdesine geçer. */}
      <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden focusable="false" className="mi mi-pin-svg">
        {pinned ? (
          <path d="m235.33 104l-53.47 53.65c4.56 12.67 6.45 33.89-13.19 60A15.93 15.93 0 0 1 157 224h-1.13a16 16 0 0 1-11.32-4.69L96.29 171l-42.63 42.66a8 8 0 0 1-11.32-11.32L85 159.71l-48.3-48.3A16 16 0 0 1 38 87.63c25.42-20.51 49.75-16.48 60.4-13.14L152 20.7a16 16 0 0 1 22.63 0l60.69 60.68a16 16 0 0 1 .01 22.62" />
        ) : (
          <path d="m238.15 78.54l-60.69-60.68a20 20 0 0 0-28.3 0L97.2 70c-12.43-3.33-36.68-5.72-61.74 14.5a20 20 0 0 0-1.6 29.73l45.46 45.47l-39.8 39.8a12 12 0 0 0 17 17l39.8-39.81l45.47 45.46a20 20 0 0 0 14.12 5.85c.46 0 .93 0 1.4-.05a20 20 0 0 0 14.56-7.95c4.69-6.23 11-16.13 14.44-28s3.45-22.88.16-33.4l51.7-51.87a20 20 0 0 0-.02-28.19m-74.26 68.79a12 12 0 0 0-2.23 13.84c3.43 6.86 6.9 21-6.28 40.65L54.08 100.53c21.09-14.59 39.53-6.64 41-6a11.67 11.67 0 0 0 13.81-2.29l54.43-54.61l55 55Z" />
        )}
      </svg>
    </i>
  );
}

/** Zil: `seq` artınca (yeni bildirim) bir kez sallanır; çan dili ters yöne gecikmeyle oynar. */
export function BellIcon(props: MotionIconProps) {
  // Zil = `BellGlyph` ile AYNI çizim (docs/history/532-*): gövde sallanır, turuncu çan dili ayrı gecikmeyle.
  return (
    <Svg {...props} kind="bell" line>
      <g className="mi-bb">
        <path d="M12 3.4V5M6 16v-5a6 6 0 0 1 12 0v5l1.8 2H4.2z" />
      </g>
      <g className="mi-clap">
        <circle cx="12" cy="21" r="1.5" fill="var(--icon-accent, currentColor)" stroke="none" />
      </g>
    </Svg>
  );
}

/** Kâğıt uçak: `seq` artınca köşeye uçar, öbür köşeden geri gelir. */
export function SendIcon(props: MotionIconProps) {
  return (
    <Svg {...props} kind="send">
      <Ph>
        <path d="M230.14 25.86a20 20 0 0 0-19.57-5.11l-.22.07L18.44 79a20 20 0 0 0-3.06 37.25L99 157l40.71 83.65a19.81 19.81 0 0 0 18 11.38c.57 0 1.15 0 1.73-.07a19.82 19.82 0 0 0 17.56-14.4l58.18-191.91a1.4 1.4 0 0 0 .07-.22a20 20 0 0 0-5.11-19.57m-73.23 195.21l-34.37-70.64l46-45.95a12 12 0 0 0-17-17l-46 46l-70.61-34.39L210 46Z" />
      </Ph>
    </Svg>
  );
}

/** Yukarı ok (mesaj gönder): `seq` artınca (gönderim bitti) ok aşağıdan yeniden girer. */
export function SendArrowIcon(props: MotionIconProps) {
  return (
    <Svg {...props} kind="sendup" line>
      <path d="M12 19V5" />
      <path d="M5 12l7-7 7 7" />
    </Svg>
  );
}

/** Kişi+ ↔ tik: `done` olunca kişi küçülüp çıkar, tik çizilir (Takip Et). */
export function FollowIcon({ done, size = 16, strokeWidth = 2.25, className }: Omit<MotionIconProps, "seq"> & { done: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" className={cn("mi mi-follow", className)} data-done={done}>
      <g className="mi-person">
        <circle cx="9.5" cy="8" r="3.5" />
        <path d="M3 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6" />
        <path d="M19 8v6M16 11h6" />
      </g>
      <path className="mi-chk mi-follow-chk" pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/* ------------------------------------------------------------------ alt menü ikonları */

/** Ana Sayfa (`HomeGlyph`): çatı yukarıdan oturur, turuncu kapı alttan açılır. */
export function HomeIcon(props: MotionIconProps) {
  return (
    <Svg {...props} kind="home" line>
      <g className="mi-roof">
        <path d="M3.5 11.2 12 3.8l8.5 7.4" />
      </g>
      <path d="M5.6 9.6V18a2 2 0 0 0 2 2h8.8a2 2 0 0 0 2-2V9.6" />
      <g className="mi-door">
        <rect x="9.6" y="13.2" width="4.8" height="6.8" rx="2.4" fill="var(--icon-accent, currentColor)" stroke="none" />
      </g>
    </Svg>
  );
}

/** Keşfet (`CompassGlyph`): turuncu pusula iğnesi bir tur dönüp yerine yerleşir. */
export function CompassIcon(props: MotionIconProps) {
  return (
    <Svg {...props} kind="compass" line>
      <circle cx="12" cy="12" r="9" />
      <g className="mi-needle">
        <path d="M15.7 8.3 13.4 13.4 8.3 15.7 10.6 10.6z" fill="var(--icon-accent, currentColor)" stroke="var(--icon-accent, currentColor)" strokeWidth={1.4} />
      </g>
    </Svg>
  );
}

/** Topluluklar: iki kişi birbirine doğru eğilir. */
export function CommunityIcon(props: MotionIconProps) {
  // Topluluk = Users (üç kişi), filtrelerdeki/aramadaki topluluk ikonuyla AYNI şekil (docs/history/345-*, 377-*): Phosphor `users-three`.
  return (
    <Svg {...props} kind="community">
      <g className="mi-pb">
        <Ph>
          <path d="M247.21 153.59a12 12 0 0 1-16.81-2.39c-8.33-11.09-19.85-19.59-29.33-21.64a12 12 0 0 1-1.82-22.91a20 20 0 1 0-24.78-28.3a12 12 0 1 1-21-11.6a44 44 0 1 1 73.28 48.35a92.2 92.2 0 0 1 22.85 21.69a12 12 0 0 1-2.39 16.8m-192.28-24c-9.48 2.05-21 10.55-29.33 21.65a12 12 0 0 1-19.19-14.45a92.4 92.4 0 0 1 22.85-21.69a44 44 0 1 1 73.28-48.35a12 12 0 1 1-21 11.6a20 20 0 1 0-24.78 28.3a12 12 0 0 1-1.82 22.91Z" />
        </Ph>
      </g>
      <g className="mi-pa">
        <Ph>
          <path d="M164.38 181.1a52 52 0 1 0-72.76 0a75.9 75.9 0 0 0-30 28.89a12 12 0 0 0 20.78 12a53 53 0 0 1 91.22 0a12 12 0 1 0 20.78-12a75.9 75.9 0 0 0-30.02-28.89M100 144a28 28 0 1 1 28 28a28 28 0 0 1-28-28" />
        </Ph>
      </g>
    </Svg>
  );
}

/** Mesajlar (`MessagesGlyph`): balon yerine sıçrar, üç turuncu nokta sırayla zıplar. */
export function MessagesIcon(props: MotionIconProps) {
  return (
    <Svg {...props} kind="messages" line>
      <g className="mi-mb">
        <path d="M4 6.8A2.8 2.8 0 0 1 6.8 4h10.4A2.8 2.8 0 0 1 20 6.8v6.4a2.8 2.8 0 0 1-2.8 2.8H11l-4.2 3.6V16A2.8 2.8 0 0 1 4 13.2z" />
      </g>
      <circle className="mi-md mi-md1" cx="8.4" cy="10" r="1.35" fill="var(--icon-accent, currentColor)" stroke="none" />
      <circle className="mi-md mi-md2" cx="12" cy="10" r="1.35" fill="var(--icon-accent, currentColor)" stroke="none" />
      <circle className="mi-md mi-md3" cx="15.6" cy="10" r="1.35" fill="var(--icon-accent, currentColor)" stroke="none" />
    </Svg>
  );
}

/** Odak: vizör köşeleri odaklanır (dışarıdan içeri oturur), ortadaki turuncu nokta yaylanarak belirir. */
export function FocusIcon(props: MotionIconProps) {
  // Odak = `FocusGlyph` (docs/history/532-*) ile AYNI çizim: köşe işaretleri + imza noktası; 24'lük ızgarada doğrudan çizilir.
  return (
    <Svg {...props} kind="focus" line>
      <g className="mi-ftop">
        <path d="M5 8V6.4A2.4 2.4 0 0 1 7.4 4H9M15 4h1.6A2.4 2.4 0 0 1 19 6.4V8M19 16v1.6a2.4 2.4 0 0 1-2.4 2.4H15M9 20H7.4A2.4 2.4 0 0 1 5 17.6V16" />
      </g>
      <g className="mi-fmid">
        <rect x="9.2" y="8.4" width="5.6" height="7.2" rx="2.2" fill="var(--icon-accent, currentColor)" stroke="none" />
      </g>
    </Svg>
  );
}

/** Oluştur "+": `open` olunca 135° dönüp ✕ olur. */
export function PlusIcon({ open = false, size = 24, strokeWidth = 2.25, className }: Omit<MotionIconProps, "seq"> & { open?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" data-open={open} className={cn("mi mi-plus", className)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
