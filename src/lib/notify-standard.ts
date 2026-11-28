/**
 * Bildirim standardı (docs/history/485-*): Topluluk ve Ekip aynı kademeleri, aynı seçenekleri ve aynı sözcükleri kullanır.
 *   Merkez        Tümü · (Yalnız önemli) · Sessiz
 *   Sohbet düzeyi Tüm mesajlar · Bahsetmeler · Sessiz   (+ "Varsayılan": üst kademenin / kanalın kendi ayarını izle)
 * Bu dosya saf eşlemelerdir (ağ yok); arayüz `features/notify/` ve ayar sayfaları bunları okur.
 */

export type NotifyChatLevel = "all" | "mentions" | "none";
export type NotifyPick = "default" | NotifyChatLevel;

/** Seçenek sırası her yerde aynıdır. */
export const NOTIFY_PICK_ORDER: readonly NotifyPick[] = ["default", "all", "mentions", "none"];

/**
 * Ekip kanalında sunucu `notifyLevel` olarak ETKİN düzeyi döner (kendi seçimin yoksa kanalın varsayılanı). Etkin düzey varsayılana eşitse
 * "Varsayılan" seçili gösterilir: sonuç aynıdır, varsayılan değişirse kanal onu izler.
 */
export function channelPick(effective: NotifyChatLevel, channelDefault: NotifyChatLevel): NotifyPick {
  return effective === channelDefault ? "default" : effective;
}

/** Seçimin sunucuya yazılan değeri: "Varsayılan" kendi seçimini siler (null). */
export function pickToServer(pick: NotifyPick): NotifyChatLevel | null {
  return pick === "default" ? null : pick;
}

/** "Varsayılan" seçiliyken kanalın fiilen aldığı düzey. */
export function pickLevel(pick: NotifyPick, channelDefault: NotifyChatLevel): NotifyChatLevel {
  return pick === "default" ? channelDefault : pick;
}

/** Topluluk odası bugün iki düzeyli: açık ya da sessiz (okunmamış sayısı ve bildirim). */
export function roomPick(muted: boolean): "all" | "none" {
  return muted ? "none" : "all";
}

/** Sessizlik kaynağı rozeti: kendi kademesinde yalnız "Sessiz", üst kademeden geliyorsa kaynağı söyler. */
export type NotifyMuteSource = "channel" | "project" | "team" | null | undefined;

export function muteSourceKey(source: NotifyMuteSource): "channel" | "project" | "team" | null {
  return source === "channel" || source === "project" || source === "team" ? source : null;
}

/**
 * Odada seçili seçenek (Faz 2, docs/history/486-*): v2 sunucu kendi seçimimi döner (`notifyLevel`, boş = Varsayılan).
 * Eski sunucuda (`effectiveLevel` yok) yalnız `muted` bilinir: sessizse "Sessiz", değilse "Varsayılan".
 */
export function roomPickOf(notifyLevel: NotifyChatLevel | null | undefined, effectiveKnown: boolean, muted: boolean): NotifyPick {
  if (notifyLevel) return notifyLevel;
  return !effectiveKnown && muted ? "none" : "default";
}

/** Kanalda seçili seçenek: v2 sunucuda kendi seçimim kesindir; eski sunucuda etkin düzeyden tahmin edilir (`channelPick`). */
export function channelPickOf(mine: NotifyChatLevel | null | undefined, effective: NotifyChatLevel, channelDefault: NotifyChatLevel): NotifyPick {
  if (mine === undefined) return channelPick(effective, channelDefault);
  return mine ?? "default";
}

/** "Varsayılan"ın fiilen izlediği düzey: kişinin "Tüm ekip sohbetleri" düzeyi, yoksa kanalın kendi varsayılanı. */
export function channelDefaultLevel(teamChatLevel: NotifyChatLevel | null | undefined, notifyDefault: NotifyChatLevel): NotifyChatLevel {
  return teamChatLevel ?? notifyDefault;
}

/** Süreli sessizlik seçenekleri (saat) — her kademede aynı; `lib/communities` `MUTE_DURATIONS_HOURS` ile aynı değerler. */
export const NOTIFY_MUTE_HOURS: readonly number[] = [1, 8, 24, 168];

/** Süre şimdi ileride mi (dolmuş süreli sessizlik yok sayılır). */
export function isMuteActive(until: string | null | undefined, now: number = Date.now()): boolean {
  if (!until) return false;
  const t = Date.parse(until);
  return Number.isFinite(t) && t > now;
}

/** Saat sayısından bitiş anı (ISO). */
export function muteUntilFromHours(hours: number, now: number = Date.now()): string {
  return new Date(now + hours * 3_600_000).toISOString();
}
