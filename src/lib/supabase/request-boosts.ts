import { supabase } from "./client";
import type { BoostEntry, BoostMap } from "@/lib/request-responses";

/**
 * İstek yanıtlarında "Üste çıkar" veri katmanı (docs/history/497-*): iki RPC. Sayılar SUNUCUDA hesaplanır (`request_response_boost_state`; oy tablosu
 * istemciye kapalıdır, kim oy verdi asla dönmez). Oyu yazan tek yol `set_response_boost` (yazar/istek sahibi veremez, engel yok, istek başına 3 hak,
 * saatte 60 oy). Bilinen sunucu kodları `server-errors.ts` ile çevrilmiş mesajla gelir.
 */

const toCount = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0);

/** Bir isteğin yanıtları için oy durumu. Ağ/sunucu hatasında `null` (arayüz sayıyı hiç göstermez — 0 yazan sahte sayı yalan olur). */
export async function fetchRequestBoosts(requestId: string): Promise<Map<string, BoostEntry> | null> {
  try {
    const { data, error } = await supabase.rpc("request_response_boost_state", { p_request_id: requestId });
    if (error) {
      console.error("fetchRequestBoosts", error);
      return null;
    }
    const map = new Map<string, BoostEntry>();
    for (const row of (Array.isArray(data) ? data : []) as Array<Record<string, unknown>>) {
      if (typeof row.prompt_id !== "string") continue;
      map.set(row.prompt_id, { count: toCount(row.boost_count), mine: row.my_boost === true });
    }
    return map;
  } catch (error) {
    console.error("fetchRequestBoosts", error);
    return null;
  }
}

/** Oyu ver / geri al. Dönüş: o yanıtın kesin durumu. Hata `Error` olarak fırlar (mesaj kullanıcıya gösterilebilir). */
export async function setResponseBoost(promptId: string, on: boolean): Promise<BoostEntry> {
  const { data, error } = await supabase.rpc("set_response_boost", { p_prompt_id: promptId, p_on: on });
  if (error) throw new Error(error.message);
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
  return { count: toCount(row?.boost_count), mine: row?.my_boost === true };
}

export type { BoostMap };
