"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useAuth } from "@/features/auth/auth-provider";
import { fetchMyUnseenCounts } from "@/lib/supabase/communities";
import { fetchMyInvitations } from "@/lib/supabase/chat-groups";
import { fetchMyCollectionInvitations } from "@/lib/supabase/collection-members";
import { fetchSavedItemsPage, type CollectionEntry } from "@/lib/supabase/collections";
import { fetchInsightsGlance } from "@/lib/supabase/insights";
import { fetchLeadPalettes, fetchMySpaceInvitations, listSpaces } from "@/lib/supabase/spaces";
import { listMyInvitations } from "@/lib/supabase/teams";
import { fetchProjectTodos } from "@/lib/supabase/team-projects";

/**
 * «Sen» menüsündeki kutuların ve dikkat şeridinin sayıları/küçük görselleri (docs/history/528-*). Hepsi mevcut okumalardır (yeni SQL yok);
 * menü ilk açıldığında bir kez, sonra en çok 2 dakikada bir tazelenir. Her parça AYRI hata verir: biri yüklenemezse yalnız o kutu süssüz çizilir
 * (rozet "0" diye yalan söylemek yerine yok sayılır → `null`). Modül tekili: kimlik değişince sayfa baştan yüklenir (CLAUDE.md §8.10).
 */
export interface MenuOverview {
  /** Topluluklarda görmediğim gönderi toplamı; `null` = okunamadı. */
  communityNew: number | null;
  /** Benden onay bekleyen proje öğesi toplamı; `null` = okunamadı. */
  teamApprovals: number | null;
  /** Bekleyen davet: topluluk + ekip + koleksiyon + Space; `null` = hiçbiri okunamadı. */
  invites: number | null;
  /** Davetin türü başına sayı (dikkat şeridi ilk dolu türün sayfasına gider). */
  inviteCounts: { community: number; team: number; collection: number; space: number };
  /** Kaydedilenlerin son üçünün küçük resmi (yoksa tür simgesi çizilir). */
  savedThumbs: (string | null)[];
  /** En son açılan Space'lerin palet renkleri (en çok 4 renk). */
  spaceColors: string[];
  /** Son 7 günde prompt kopyalanma toplamı + günlük çizgi; `null` = okunamadı (ya da prompt yok). */
  insights: { copies: number; series: number[] } | null;
  loaded: boolean;
}

const EMPTY: MenuOverview = { communityNew: null, teamApprovals: null, invites: null, inviteCounts: { community: 0, team: 0, collection: 0, space: 0 }, savedThumbs: [], spaceColors: [], insights: null, loaded: false };
const REFRESH_MS = 2 * 60 * 1000;

let current: MenuOverview = EMPTY;
let loadedAt = 0;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(patch: Partial<MenuOverview>) {
  current = { ...current, ...patch };
  for (const fn of listeners) fn();
}

/** Kaydedilen girdinin küçük resmi: ilk medya, yoksa kapak. */
export function entryThumb(entry: CollectionEntry): string | null {
  const data = entry.data as { media?: { url?: string | null }[]; coverUrl?: string | null };
  return data.media?.[0]?.url ?? data.coverUrl ?? null;
}

/** Her parça kendi sonucunu yayınlar; biri çökerse ötekiler etkilenmez. */
async function load(userId: string): Promise<void> {
  const safe = <T,>(promise: Promise<T>): Promise<T | undefined> => promise.catch(() => undefined);
  await Promise.all([
    safe(fetchMyUnseenCounts()).then((map) => {
      // Hata sessiz boş harita döner (rozet süs); boş = 0 yeni sayılır, yanlış değildir.
      if (map) publish({ communityNew: [...map.values()].reduce((a, b) => a + b, 0) });
    }),
    safe(fetchProjectTodos()).then((todos) => {
      if (todos) publish({ teamApprovals: todos.filter((todo) => todo.kind === "review").reduce((a, todo) => a + todo.n, 0) });
    }),
    Promise.all([safe(fetchMyInvitations(userId)), safe(listMyInvitations()), safe(fetchMyCollectionInvitations()), safe(fetchMySpaceInvitations())]).then((parts) => {
      const [community, team, collection, space] = parts.map((list) => list?.length ?? 0);
      if (parts.some((list) => list !== undefined)) publish({ invites: community + team + collection + space, inviteCounts: { community, team, collection, space } });
    }),
    safe(fetchSavedItemsPage(userId, 0, 3)).then((page) => {
      if (page) publish({ savedThumbs: page.items.map(entryThumb) });
    }),
    safe(
      (async () => {
        const spaces = await listSpaces({ filter: "all", sort: "opened", limit: 4 });
        const palettes = await fetchLeadPalettes(spaces.map((s) => s.id));
        const colors: string[] = [];
        for (const space of spaces) for (const color of palettes.get(space.id) ?? []) if (!colors.includes(color) && colors.length < 4) colors.push(color);
        return colors;
      })(),
    ).then((colors) => {
      if (colors) publish({ spaceColors: colors });
    }),
    safe(fetchInsightsGlance(7)).then((glance) => {
      if (glance) publish({ insights: glance });
    }),
  ]);
}

/** Önbellek tazeyse bir şey yapmaz; `force` ile her zaman yeniden okur. */
export function ensureMenuOverview(userId: string, force = false): Promise<void> {
  if (!force && Date.now() - loadedAt < REFRESH_MS) return loading ?? Promise.resolve();
  if (!loading) {
    loadedAt = Date.now();
    loading = load(userId)
      .catch((err) => console.error("menu overview", err))
      .finally(() => {
        loading = null;
        publish({ loaded: true });
      });
  }
  return loading;
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** `enabled` (menü açık) olunca yükler. */
export function useMenuOverview(enabled: boolean): MenuOverview {
  const { user } = useAuth();
  const overview = useSyncExternalStore(subscribe, () => current, () => EMPTY);
  const userId = user?.id ?? null;
  useEffect(() => {
    if (enabled && userId) void ensureMenuOverview(userId);
  }, [enabled, userId]);
  return overview;
}

/** Dikkat şeridinin gideceği sayfa: ilk dolu davet türü, yoksa onay bekleyen ekip. */
export function attentionHref(overview: Pick<MenuOverview, "inviteCounts" | "teamApprovals">): string {
  const { community, team, collection, space } = overview.inviteCounts;
  if (community > 0) return "/communities?tab=invites";
  if (team > 0) return "/teams";
  if (collection > 0) return "/saved?invites=1";
  if (space > 0) return "/spaces";
  return "/teams";
}
