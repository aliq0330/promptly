"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus } from "@/components/icons/plus";
import { Users } from "@/components/icons/users";
import { WifiOff } from "@/components/icons/wifi-off";
import { RefreshCw } from "@/components/icons/refresh-cw";
import { Avatar } from "@/components/ui/avatar";
import { ScrollRow } from "@/components/ui/scroll-row";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/features/auth/auth-provider";
import { useOwnProfile } from "@/features/auth/own-profile-provider";
import { fetchStoryTray } from "@/lib/supabase/stories";
import { readSnapshot, writeSnapshot } from "@/lib/feed-snapshot";

const STORY_SNAPSHOT_MAX_AGE_MS = 30 * 60 * 1000;
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import type { StoryTrayItem } from "@/types";
import { useStoryViewer, type ViewerGroup } from "./story-viewer-provider";

/**
 * Hikâye şeridi (docs/history/198-*). Ana Sayfa'da: kendi halkan + takip ettiklerin + üyesi olduğun toplulukların hikâyeleri;
 * topluluk sayfasında (`communityId`): yalnız o topluluğun hikâyeleri. Sıra sunucuda (görülmemişler önce). Görülmemiş halka sıcak
 * vurgu rengiyle, görülmüş halka sakin; topluluk hikâyesi olan kişide küçük topluluk rozeti. Halkaya dokununca görüntüleyici sayfa
 * değiştirmeden açılır (kaydırma konumu korunur) ve sıradaki kişilere kesintisiz geçer.
 */
export function StoryTray({ communityId, canAdd = true, className }: { communityId?: string; canAdd?: boolean; className?: string }) {
  const { user, loading: authLoading } = useAuth();
  const { profile } = useOwnProfile();
  const { t } = useTranslation();
  const { openStories, seenIds, changeVersion } = useStoryViewer();
  const [items, setItems] = useState<StoryTrayItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  // docs/history/466-*: şerit önce cihazdaki son kopyayla açılır (hikâye 24 saatlik olduğundan kopya en çok 30 dk geçerli); gerçeği gelince yerini alır.
  const [fromCache, setFromCache] = useState(false);
  const hasItemsRef = useRef(false);
  useEffect(() => {
    hasItemsRef.current = items !== null;
  }, [items]);
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  const [reloadSeq, setReloadSeq] = useState(0);

  const reload = useCallback(() => setReloadSeq((n) => n + 1), []);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    const cacheKey = `stories|${communityId ?? "home"}`;
    const saved = readSnapshot<StoryTrayItem[]>(user.id, cacheKey, { maxAgeMs: STORY_SNAPSHOT_MAX_AGE_MS });
    if (saved && !hasItemsRef.current) {
      setItems(saved.data);
      setFromCache(true);
    }
    fetchStoryTray(communityId)
      .then((result) => {
        if (!alive) return;
        setItems(result);
        setFailed(false);
        setFromCache(false);
        writeSnapshot(user.id, cacheKey, result);
      })
      .catch(() => {
        if (!alive) return;
        setFailed(true);
        setItems((prev) => prev ?? []);
      });
    return () => {
      alive = false;
    };
  }, [user, communityId, changeVersion, reloadSeq]);

  // Ağ geri gelince ve sekmeye uzun bir aradan sonra dönülünce tazele (zamanlayıcı yok).
  useEffect(() => {
    let hiddenAt = 0;
    const onOnline = () => {
      setOffline(false);
      reload();
    };
    const onOffline = () => setOffline(true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 60_000) reload();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reload]);

  if (authLoading || !user) return null;

  const createHref = communityId ? `/stories/create?community=${communityId}` : "/stories/create";
  const own = items?.find((item) => item.author.id === user.id) ?? null;
  const others = (items ?? []).filter((item) => item.author.id !== user.id);
  // Görüntüleyici bu sırayla ilerler: önce benim halkam (varsa), sonra diğerleri.
  const ordered = own ? [own, ...others] : others;
  const groups: ViewerGroup[] = ordered.map((item) => ({ key: item.author.id, authorId: item.author.id, storyIds: item.storyIds, mode: "active" }));
  const isUnseen = (item: StoryTrayItem) => item.unseenCount > 0 && item.storyIds.some((id) => !seenIds.has(id));

  // Kendi halkam: hikâyem varsa açar, artı rozeti yenisini başlatır (paylaşma hakkı yoksa yalnız açar). `label` = altındaki "Hikâyen" yazısı
  // (boş durum satırında başlık yanında durduğu için orada gösterilmez).
  const ownCell = (label: boolean) => (
    <div className="relative flex w-[68px] shrink-0 flex-col items-center gap-1.5 text-center">
      {own ? (
        <button type="button" onClick={() => openStories({ groups, startGroupIndex: 0 })} aria-label={t("stories.tray.openOwn")} className="group rounded-full">
          <Ring state="own">
            <Avatar src={profile?.avatarUrl ?? own.author.avatarUrl} alt={profile?.displayName ?? own.author.displayName} size={56} />
          </Ring>
        </button>
      ) : (
        <Link href={createHref} aria-label={t("stories.tray.addFirst")} className="group rounded-full">
          <Ring state="none">
            <Avatar src={profile?.avatarUrl ?? null} alt={profile?.displayName ?? user.email ?? ""} size={56} />
          </Ring>
        </Link>
      )}
      {canAdd && (
        <Link
          href={createHref}
          aria-label={t("stories.tray.add")}
          title={t("stories.tray.add")}
          className="absolute -right-1.5 top-10 flex h-9 w-9 items-center justify-center rounded-full"
        >
          {/* Görünen rozet 24px; dokunma alanı 36px. */}
          <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground">
            <Plus size={16} aria-hidden />
          </span>
        </Link>
      )}
      {label && <span className="w-full truncate text-caption text-text-secondary">{t("stories.tray.yours")}</span>}
    </div>
  );
  const canShowOwn = Boolean(own) || canAdd;
  // docs/history/499-*: Ana Sayfa'da takip edilenlerin hikâyesi yokken şerit tek satırdır — solda kendi halkan, yanında başlık + açıklama
  // (eskiden halkanın altında ayrı bir cümle satırıydı). Topluluk sayfasında şerit eskisi gibi kalır.
  const emptyRow = items !== null && others.length === 0 && !communityId && canShowOwn;
  const statusShown = offline || (failed && !fromCache);

  return (
    <nav aria-label={communityId ? t("stories.tray.communityLabel") : t("stories.tray.label")} data-story-tray className={cn("space-y-2", className)}>
      {emptyRow ? (
        <div data-story-empty-row className="flex items-center gap-3">
          {ownCell(false)}
          <div className="min-w-0">
            <p className="text-body font-semibold text-text">{own ? t("stories.tray.yours") : t("stories.tray.shareTitle")}</p>
            {!statusShown && <p className="mt-0.5 text-small text-text-muted">{t("stories.tray.empty")}</p>}
          </div>
        </div>
      ) : (
      <ScrollRow className="-mx-3 gap-4 px-3 sm:mx-0 sm:px-0">
        {canShowOwn && ownCell(true)}

        {items === null
          ? Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5" aria-hidden>
                <Skeleton className="h-[66px] w-[66px] rounded-full" />
                <Skeleton className="h-3 w-12 rounded-full" />
              </div>
            ))
          : others.map((item) => {
              const unseen = isUnseen(item);
              const index = groups.findIndex((g) => g.key === item.author.id);
              return (
                <button
                  key={item.author.id}
                  type="button"
                  data-story-ring={unseen ? "unseen" : "seen"}
                  onClick={() => openStories({ groups, startGroupIndex: index })}
                  aria-label={t(unseen ? "stories.tray.openUnseen" : "stories.tray.open", { name: item.author.displayName })}
                  className="group relative flex w-[68px] shrink-0 flex-col items-center gap-1.5 rounded-md text-center"
                >
                  <Ring state={unseen ? "unseen" : "seen"}>
                    <Avatar src={item.author.avatarUrl} alt={item.author.displayName} size={56} />
                  </Ring>
                  {item.communityStoryCount > 0 && !communityId && (
                    <span
                      className="absolute right-0.5 top-[46px] flex h-6 w-6 items-center justify-center rounded-full border-2 border-background bg-surface-elevated text-text-secondary"
                      title={t("stories.tray.communityBadge")}
                    >
                      <Users size={12} aria-hidden />
                    </span>
                  )}
                  <span className={cn("w-full truncate text-caption", unseen ? "font-semibold text-text" : "text-text-secondary")}>{item.author.displayName}</span>
                </button>
              );
            })}
      </ScrollRow>
      )}

      {offline ? (
        <p className="flex items-center gap-1.5 text-caption text-text-muted" role="status">
          <WifiOff size={12} aria-hidden /> {t("stories.tray.offline")}
        </p>
      ) : failed && !fromCache ? (
        <p className="flex items-center gap-2 text-caption text-text-muted" role="status">
          {t("stories.tray.failed")}
          <button type="button" onClick={reload} className="inline-flex min-h-9 items-center gap-1 rounded-sm px-2 font-semibold text-primary-text hover:bg-primary-soft">
            <RefreshCw size={12} aria-hidden /> {t("common.retry")}
          </button>
        </p>
      ) : items !== null && others.length === 0 && (communityId || !canShowOwn) ? (
        <p className="text-caption text-text-muted">{communityId ? t("stories.tray.communityEmpty") : t("stories.tray.empty")}</p>
      ) : null}
    </nav>
  );
}

/** Halka: görülmemiş = sıcak vurgu (kalın), görülmüş = sakin kenar, kendi = marka rengi, hikâyesi yok = kesikli. Durum renkle birlikte kalınlık/desenle de ayrışır. */
export function Ring({ state, size = "md", children }: { state: "unseen" | "seen" | "own" | "none"; size?: "md" | "lg"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "flex rounded-full p-[3px] transition-transform duration-200 ease-soft group-active:scale-95",
        size === "lg" && "p-1",
        state === "unseen" && "border-[3px] border-secondary",
        state === "seen" && "border-2 border-border",
        state === "own" && "border-[2.5px] border-primary/70",
        state === "none" && "border-[1.5px] border-dashed border-border-strong",
      )}
    >
      {children}
    </span>
  );
}
