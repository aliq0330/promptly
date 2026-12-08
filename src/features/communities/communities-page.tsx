"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LoadMoreButton } from "@/features/feed/load-more";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid } from "@/components/icons/layout-grid";
import { Loader2 } from "@/components/icons/loader-2";
import { Search } from "@/components/icons/search";
import { ShieldCheck } from "@/components/icons/shield-check";
import { CommunityGlyph } from "@/components/icons/community-glyph";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { CONTROL_ICON_BUTTON } from "@/features/content/section-menu";
import { HUB_GRID_CLASS, HUB_PAGE_CLASS, HubBand, HubControls, HubCreateButton, HubFilterChip } from "@/features/hub/hub-kit";
import { useAuth } from "@/features/auth/auth-provider";
import { useAuthPrompt } from "@/features/auth/auth-prompt-provider";
import { useRealMessages } from "@/features/messages/real-messages-provider";
import { useAsyncAction } from "@/features/groups/use-async-action";
import { useToast } from "@/features/groups/use-toast";
import { CommunityCard } from "./community-card";
import { HomeInviteNotice } from "./home-shelf";
import type { JoinState } from "./community-join-button";
import { CreateCommunityModal } from "./create-community-modal";
import { useCreateEntry, useOpenCreateFromQuery } from "@/features/content/create-page-shell";
import { HomeDiscoverTab } from "./home-discover-tab";
import { HomeInvitesTab } from "./home-invites-tab";
import { HomePostsTab } from "./home-posts-tab";
import { applyJoinState, ErrorBox, LoadingRows, type ListState } from "./home-shared";
import { useManagedCommunities } from "./use-managed-communities";
import { fetchMyInvitations, toGroupError, type GroupInvitation } from "@/lib/supabase/chat-groups";
import {
  discoverCommunities,
  fetchMyUnseenCounts,
  listMyCommunities,
  searchCommunities,
  type CommunitySort,
  type CommunitySummary,
  type MyCommunityScope,
} from "@/lib/supabase/communities";
import { communityHref } from "@/lib/communities";
import { DOMAIN_IDS, DOMAIN_LABEL_KEYS, type DomainId } from "@/lib/domains";
import { homeHref, isInvitesSection, resolveHomeView, type HomeTab, type InvitesSection } from "@/lib/community-home";
import { useTranslation } from "@/lib/i18n/language-provider";
import { InlineAlert } from "@/components/ui/inline-alert";
import { ScrollRow } from "@/components/ui/scroll-row";

const SORTS: CommunitySort[] = ["popular", "newest", "active"];


/**
 * `/communities`: Topluluklar ana sayfası (docs/history/185-*). Sekmeler:
 *   Gönderiler (varsayılan) — üye olduğum herkese açık + kapalı toplulukların gönderileri
 *   Keşfet                  — "Sana uygun topluluklar" şeridi + "Tüm topluluklar" düğmesi + görmediğin gönderilerin ilgi sıralı akışı
 *   Yönettiklerim           — yalnız yönettiği topluluğu olana
 *   Davet ve başvurular     — davetler · başvurularım · (yöneticiye) gelen başvurular
 * "Üyesi olduklarım" artık sekme değil, Gönderiler'deki "Topluluklarım" bağlantısının listesidir (`?tab=mine` çalışır). Tüm topluluklar: `/communities/all`.
 * Tamamen kapalı topluluklar hiçbir listede/aramada/öneride/akışta görünmez; onlara yalnız davet ya da davet bağlantısıyla ulaşılır.
 * Oturum açmamış ziyaretçi yalnız Keşfet'in herkese açık topluluk listesini + aramayı görür; katıl/istek/oluştur giriş diyaloğunu açar.
 * Eski `/groups` adresi buraya yönlenir.
 * Düzen (docs/history/212-*, Albüm A + D): görünür başlık yok (h1 ekran okuyucuda) — üstte arama + "+" tek satırda (Mesajlar üst menüde); altında
 * "Topluluklarım" rafı (kare kapaklar, "N yeni" rozeti), Ana Sayfa/Keşfet'teki bölüm balonları (`SectionNav`, davet sayacı balonda),
 * Gönderiler'de bekleyen davet tek satırlık bir kart.
 */
export function CommunitiesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { requireAuth } = useAuthPrompt();
  const { refresh } = useRealMessages();
  const { node: toastNode, show } = useToast();
  const { ready: managedReady, managed } = useManagedCommunities(user?.id ?? null);
  const [createOpen, setCreateOpen] = useState(false);
  const openCreate = useCreateEntry("/communities/new", () => setCreateOpen(true));
  useOpenCreateFromQuery(() => setCreateOpen(true));
  const [invitations, setInvitations] = useState<GroupInvitation[] | null>(null);
  const [inviteReload, setInviteReload] = useState(0);
  const [query, setQuery] = useState("");
  const inviteCount = invitations?.length ?? null;

  const sectionParam = searchParams.get("section");
  const { view, section: defaultSection } = resolveHomeView(searchParams.get("tab"), { signedIn: Boolean(user), managesAny: managed.length > 0 });
  const section: InvitesSection = isInvitesSection(sectionParam) ? sectionParam : defaultSection;
  const incomingTotal = managed.reduce((sum, c) => sum + c.pendingRequestCount, 0);
  const actionCount = (inviteCount ?? 0) + incomingTotal;

  const tabKeys: HomeTab[] = ["mine", "posts", "discover", ...(managedReady && managed.length > 0 ? (["managed"] as const) : []), "invites"];
  const tabLabel: Record<HomeTab, string> = {
    mine: t("communities.home.myCommunities"),
    posts: t("communities.tab.posts"),
    discover: t("communities.tab.discover"),
    managed: t("communities.tab.managed"),
    invites: t("communities.tab.invitesAndRequests"),
  };
  const tabs: TabItem<HomeTab>[] = tabKeys.map((key) => ({
    key,
    label: tabLabel[key],
    count: key === "invites" && actionCount > 0 ? actionCount : undefined,
  }));
  const activeTab: HomeTab = view;

  const goTab = (next: HomeTab) => router.replace(homeHref(next));
  const goSection = (next: InvitesSection) => router.replace(homeHref("invites", next));

  // Balon sayacı + davet kartı: bana gelen davetler (sekme açık olmasa da); bekleyen başvurularım "Başvurularım" bölümündedir.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchMyInvitations(user.id)
      .then((list) => {
        if (!cancelled) setInvitations(list);
      })
      .catch((err) => console.error("community badges", err));
    return () => {
      cancelled = true;
    };
  }, [user, inviteReload]);

  // Davetler bölümünde bir davet yanıtlanınca sayı değişir: liste (kart + sayaç) yeniden okunur.
  const inviteLength = useRef<number | null>(null);
  useEffect(() => {
    inviteLength.current = invitations?.length ?? null;
  }, [invitations]);
  const onInviteCount = useCallback((count: number) => {
    if (inviteLength.current !== null && inviteLength.current !== count) setInviteReload((k) => k + 1);
  }, []);

  // Kontrol satırındaki arama yazdıkça listeyi süzer; Enter tüm topluluklarda arar (eski davranış).
  const searchAll = () => {
    const q = query.trim();
    router.push(q ? `/communities/all?q=${encodeURIComponent(q)}` : "/communities/all");
  };

  const inviteStrip = user && (view === "mine" || view === "posts") && invitations && invitations.length > 0 ? <HomeInviteNotice invitations={invitations} /> : null;

  const allLink = (
    <Link href="/communities/all" aria-label={t("communities.all.button")} title={t("communities.all.button")} className={CONTROL_ICON_BUTTON} data-testid="communities-all-link">
      <LayoutGrid size={24} aria-hidden />
    </Link>
  );
  // Listeyi kendisi tutan sekmeler (Topluluklarım · Yönettiklerim) kontrol satırını kendi sayısıyla çizer; öteki sekmelerde yalnız arama + tüm topluluklar bağlantısı.
  const ownsList = Boolean(user) && (view === "mine" || view === "managed");
  const plainControls = Boolean(user) && !ownsList && (
    <HubControls query={query} onQuery={setQuery} label={t("communities.all.searchPlaceholder")} onSubmit={searchAll}>
      {allLink}
    </HubControls>
  );

  return (
    <div className={HUB_PAGE_CLASS}>
      {/* Hub düzeni (Stil 2, docs/history/474-*): üç alanda aynı bant + sekmeler + kontrol satırı + kart ızgarası. */}
      <HubBand
        title={t("communities.page.title")}
        description={t("hub.communities.intro")}
        action={<HubCreateButton label={t("communities.page.create")} onClick={() => requireAuth("create") && openCreate()} attr={{ "data-create-community": true }} />}
      />

      {user && <Tabs variant="hub" items={tabs} active={activeTab} onChange={goTab} ariaLabel={t("communities.page.tabsAria")} />}

      {plainControls}
      {!ownsList && inviteStrip && <div className="mb-4">{inviteStrip}</div>}

      {authLoading ? (
        <LoadingRows />
      ) : !user ? (
        <DiscoverView onToast={show} onGoInvites={() => goTab("invites")} />
      ) : view === "mine" || view === "managed" ? (
        <MyCommunitiesView
          scope={view === "mine" ? "member" : "managed"}
          onToast={show}
          query={query}
          onQuery={setQuery}
          onSearchAll={searchAll}
          allLink={allLink}
          strip={inviteStrip}
        />
      ) : view === "posts" ? (
        <HomePostsTab onToast={show} />
      ) : view === "discover" ? (
        <HomeDiscoverTab onToast={show} onGoInvites={() => goTab("invites")} />
      ) : (
        <HomeInvitesTab
          userId={user.id}
          section={section}
          onSection={goSection}
          managed={managed}
          onInviteCount={onInviteCount}
          onToast={show}
        />
      )}

      {createOpen && (
        <CreateCommunityModal
          onClose={() => setCreateOpen(false)}
          onCreated={(groupId) => {
            setCreateOpen(false);
            void refresh();
            router.push(communityHref(groupId));
          }}
        />
      )}
      {toastNode}
    </div>
  );
}

/** Ziyaretçi için Keşfet (ve `/communities/all`): herkese açık topluluklar + arama; öneri ve akış kişiseldir, oturum ister. */
export function DiscoverView({
  onToast,
  onGoInvites,
  hideSearch,
}: {
  onToast: (message: string) => void;
  onGoInvites: () => void;
  /** Embedded in Keşfet (docs/history/221-*): the page's own search box drives the typed search, so this list shows no second one. */
  hideSearch?: boolean;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [sort, setSort] = useState<CommunitySort>("popular");
  const [category, setCategory] = useState<DomainId | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<ListState | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const searching = debounced.length > 0;

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const key = `${debounced}|${searching ? "" : sort}|${category ?? ""}|${reloadKey}`;
  const fetchPage = useCallback(
    (offset: number) => (searching ? searchCommunities({ query: debounced, category, offset }) : discoverCommunities({ query: "", sort, category, offset })),
    [searching, debounced, sort, category],
  );

  useEffect(() => {
    let cancelled = false;
    fetchPage(0)
      .then((page) => {
        if (!cancelled) setState({ key, items: page.communities, hasMore: page.hasMore, error: null });
      })
      .catch((err) => {
        console.error("communities list", err);
        if (!cancelled) setState({ key, items: [], hasMore: false, error: toGroupError(err instanceof Error ? err : null).message });
      });
    return () => {
      cancelled = true;
    };
  }, [fetchPage, key]);

  const current = state && state.key === key ? state : null;

  async function loadMore() {
    if (!current || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchPage(current.items.length);
      setState({ key, items: [...current.items, ...page.communities], hasMore: page.hasMore, error: null });
    } catch (err) {
      console.error("communities list (more)", err);
      onToast(toGroupError(err instanceof Error ? err : null).message);
    } finally {
      setLoadingMore(false);
    }
  }

  function changeStatus(id: string, next: JoinState) {
    setState((prev) => (prev ? { ...prev, items: prev.items.map((c) => (c.id === id ? applyJoinState(c, next) : c)) } : prev));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {!hideSearch && (
          <label className="relative block flex-1">
            <span className="sr-only">{t("communities.search.placeholder")}</span>
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={100}
              placeholder={t("communities.search.placeholder")}
              className="h-10 w-full rounded-sm border border-border-soft bg-background pl-9 pr-3 text-small text-text shadow-xs transition-colors duration-200 ease-soft placeholder:text-text-muted hover:border-border-strong focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </label>
        )}
        {!searching && (
          <Tabs
            variant="segmented"
            ariaLabel={t("groups.page.sortAria")}
            active={sort}
            onChange={setSort}
            items={SORTS.map((value) => ({ key: value, label: t(`groups.page.sort.${value}`) }))}
          />
        )}
      </div>

      <ScrollRow axis="x" className="flex gap-1.5 pb-1 md:flex-wrap md:overflow-visible" role="group" aria-label={t("communities.filter.categoryAria")}>
        {[null, ...DOMAIN_IDS].map((value) => (
          <button
            key={value ?? "all"}
            type="button"
            onClick={() => setCategory(value)}
            aria-pressed={category === value}
            className={
              "shrink-0 rounded-sm border px-3 py-1.5 text-caption font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus " +
              (category === value ? "border-primary/50 bg-primary-soft text-primary-text" : "border-border-soft bg-surface text-text-secondary hover:border-border-strong")
            }
          >
            {value ? t(DOMAIN_LABEL_KEYS[value]) : t("communities.filter.all")}
          </button>
        ))}
      </ScrollRow>

      {searching && <h2 className="text-label font-semibold text-text">{t("communities.search.resultsTitle")}</h2>}

      {!current ? (
        <LoadingRows />
      ) : current.error ? (
        <ErrorBox message={t("communities.page.loadError")} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : current.items.length === 0 ? (
        <EmptyState
          icon={LayoutGrid}
          scene={searching || category ? "search" : "community"}
          title={searching || category ? t("groups.page.noResults") : t("communities.discover.empty")}
          description={searching || category ? t("groups.page.noResultsHelp") : t("communities.discover.emptyHelp")}
        />
      ) : (
        <>
          <ul className={HUB_GRID_CLASS}>
            {current.items.map((community) => (
              <CommunityCard
                key={community.id}
                community={community}
                onStatusChange={(next) => changeStatus(community.id, next)}
                onToast={onToast}
                onInvited={onGoInvites}
              />
            ))}
          </ul>
          {current.hasMore && (
            <LoadMoreButton size="sm" wrapperClassName="flex justify-center" onLoadMore={() => void loadMore?.()} loading={loadingMore} />
          )}
        </>
      )}
    </div>
  );
}


/** Üyesi olduklarım · Yönettiklerim: `list_my_communities` (yalnız kendi üyeliğim). */
function MyCommunitiesView({
  scope,
  onToast,
  query,
  onQuery,
  onSearchAll,
  allLink,
  strip,
}: {
  scope: MyCommunityScope;
  onToast: (message: string) => void;
  query: string;
  onQuery: (value: string) => void;
  onSearchAll: () => void;
  allLink: React.ReactNode;
  /** Bekleyen davet şeridi: kontrol satırının hemen altında. */
  strip: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { conversations, restoreConversation, refresh } = useRealMessages();
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<ListState | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [onlyNew, setOnlyNew] = useState(false);
  const [unseen, setUnseen] = useState<Map<string, number>>(() => new Map());
  const action = useAsyncAction();

  // "N yeni" rozeti (docs/history/212-*): görmediğim gönderi sayısı; okunamazsa yalnız rozetler gizlenir.
  useEffect(() => {
    let cancelled = false;
    fetchMyUnseenCounts()
      .then((counts) => !cancelled && setUnseen(counts))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const key = `${scope}|${reloadKey}`;
  useEffect(() => {
    let cancelled = false;
    listMyCommunities(scope, 0)
      .then((page) => {
        if (!cancelled) setState({ key, items: page.communities, hasMore: page.hasMore, error: null, nextOffset: page.nextOffset });
      })
      .catch((err) => {
        console.error("listMyCommunities", err);
        if (!cancelled) setState({ key, items: [], hasMore: false, error: toGroupError(err instanceof Error ? err : null).message });
      });
    return () => {
      cancelled = true;
    };
  }, [scope, key]);

  const current = state && state.key === key ? state : null;

  async function loadMore() {
    if (!current || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listMyCommunities(scope, current.nextOffset ?? current.items.length);
      setState({ key, items: [...current.items, ...page.communities], hasMore: page.hasMore, error: null, nextOffset: page.nextOffset });
    } catch (err) {
      onToast(toGroupError(err instanceof Error ? err : null).message);
    } finally {
      setLoadingMore(false);
    }
  }

  // Düğmeden ayrılınca kart listeden kalkar; başka durum değişimi (ör. yeniden katılma) bu listede olmaz.
  function changeStatus(id: string, next: JoinState) {
    setState((prev) => (prev ? { ...prev, items: next === "member" ? prev.items : prev.items.filter((c) => c.id !== id) } : prev));
    void refresh();
  }

  // Mesajlar listesinde gizlenmiş / arşivlenmiş topluluk sohbeti: üyelik sürer, yalnız kişisel liste durumu temizlenir.
  async function restoreChat(id: string) {
    setBusyId(id);
    const ok = await action.run(async () => {
      await restoreConversation(id);
      return true;
    });
    setBusyId(null);
    if (ok) onToast(t("groups.mine.restoredToast"));
  }

  const emptyKey = scope === "member" ? "mine" : "managed";
  // Yeni gönderisi olan topluluk önce, sonra en son etkinlik (Topluluklarım'ın eski rafıyla aynı sıra); Yönettiklerim sunucu sırasında kalır.
  const sortedItems =
    scope === "member" && current
      ? [...current.items].sort((a, b) => (unseen.get(b.id) ?? 0) - (unseen.get(a.id) ?? 0) || (Date.parse(b.lastActivityAt ?? b.createdAt) || 0) - (Date.parse(a.lastActivityAt ?? a.createdAt) || 0))
      : (current?.items ?? []);

  const needle = query.trim().toLocaleLowerCase();
  const isNewCommunity = (c: CommunitySummary) => (unseen.get(c.id) ?? 0) > 0 || c.unreadCount > 0 || c.pendingRequestCount > 0;
  const visibleItems = sortedItems.filter((c) => (!needle || `${c.name} ${c.description ?? ""}`.toLocaleLowerCase().includes(needle)) && (!onlyNew || isNewCommunity(c)));
  const controls = (
    <HubControls
      count={current ? t("hub.count.communities", { count: `${visibleItems.length}${current.hasMore ? "+" : ""}` }) : undefined}
      query={query}
      onQuery={onQuery}
      label={t("communities.all.searchPlaceholder")}
      onSubmit={onSearchAll}
    >
      <HubFilterChip selected={onlyNew} onClick={() => setOnlyNew((value) => !value)} data-hub-only-new="">
        {t("hub.filter.onlyNew")}
      </HubFilterChip>
      {allLink}
    </HubControls>
  );
  const head = (
    <>
      {controls}
      {strip && <div className="mb-4">{strip}</div>}
    </>
  );

  if (!current) return <>{head}<LoadingRows /></>;
  if (current.error) return <>{head}<ErrorBox message={t("communities.page.loadError")} onRetry={() => setReloadKey((k) => k + 1)} /></>;
  if (current.items.length === 0) {
    return (
      <>
        {head}
        <EmptyState
          icon={scope === "managed" ? ShieldCheck : CommunityGlyph}
          scene="community"
          title={t(`communities.empty.${emptyKey}` as "communities.empty.mine")}
          description={t(`communities.empty.${emptyKey}Help` as "communities.empty.mineHelp")}
          action={scope === "member" ? { label: t("communities.tab.discover"), href: homeHref("discover") } : undefined}
        />
      </>
    );
  }

  return (
    <div className="space-y-3">
      {head}
      {action.error && (
        <InlineAlert>
          {action.error}
        </InlineAlert>
      )}
      {visibleItems.length === 0 ? (
        <EmptyState icon={Search} scene="search" title={t("groups.page.noResults")} description={t("groups.page.noResultsHelp")} compact />
      ) : (
        <ul className={HUB_GRID_CLASS}>
          {visibleItems.map((community) => {
            const conversation = conversations.find((c) => c.id === community.id);
            const hiddenInInbox = Boolean(conversation && (conversation.deletedAt || conversation.archivedAt));
            return (
              <CommunityCard
                key={community.id}
                community={community}
                onStatusChange={(next) => changeStatus(community.id, next)}
                onToast={onToast}
                footerNote={hiddenInInbox ? t("communities.card.hiddenInInbox") : undefined}
                unseen={unseen.get(community.id) ?? 0}
              />
            );
          })}
        </ul>
      )}
      {current.items.some((c) => conversations.find((x) => x.id === c.id && (x.deletedAt || x.archivedAt))) && (
        <ul className="space-y-1 rounded-lg card-flat px-4 py-3">
          {current.items
            .filter((c) => conversations.find((x) => x.id === c.id && (x.deletedAt || x.archivedAt)))
            .map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 text-small text-text-secondary">
                <span className="min-w-0 truncate">{c.name}</span>
                <Button type="button" size="sm" variant="secondary" onClick={() => void restoreChat(c.id)} disabled={action.busy}>
                  {busyId === c.id && action.busy ? <Loader2 size={16} className="animate-spin" /> : null}
                  {t("communities.card.restoreChat")}
                </Button>
              </li>
            ))}
        </ul>
      )}
      {current.hasMore && (
        <LoadMoreButton size="sm" wrapperClassName="flex justify-center" onLoadMore={() => void loadMore?.()} loading={loadingMore} />
      )}
    </div>
  );
}
