"use client";

import { PAGE_GUTTER_CLASS, PAGE_PADDING_Y_CLASS, PAGE_WIDTH_CLASS } from "@/components/ui/page-header";
import { LineArtScene } from "@/components/line-art/line-art-scene";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LoadMoreButton } from "@/features/feed/load-more";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { ListControlRow } from "@/features/content/list-control-row";
import type { IconComponent } from "@/components/icons/icon";
import { Hash } from "@/components/icons/hash";
import { LayoutGrid } from "@/components/icons/layout-grid";
import { PromptGlyph } from "@/components/icons/prompt-glyph";
import { CommunityGlyph } from "@/components/icons/community-glyph";
import { UsersRound } from "@/components/icons/users-round";
import { Bot } from "@/components/icons/bot";
import { PromptGrid } from "@/features/prompts/prompt-grid";
import { RequestList } from "@/features/requests/request-list";
import { TaxonomyDeepRows } from "@/features/content/taxonomy-filter";
import { AdvancedSearchBox } from "./advanced-search-box";
import { tokenChip } from "./search-chip-meta";
import { SearchFilterSections, type SearchSort } from "./search-filter-sections";
import { findTool } from "@/lib/ai-tool-catalog";
import { toggleToken, tokenKey, tokensToQuery, type ContentKind, type SearchToken } from "./search-tokens";
import { searchPromptsPage } from "@/lib/supabase/prompts";
import { searchProfiles } from "@/lib/supabase/profiles";
import { searchRequestsPage } from "@/lib/supabase/requests";
import { SearchQuotes } from "@/features/quotes/search-quotes";
import { SearchSkills } from "@/features/skills/search-skills";
import { SKILLS_MENU_ENABLED } from "@/lib/skills/flag";
import { searchWorkflowsPage } from "@/lib/supabase/workflows";
import { WorkflowCard } from "@/features/workflows/workflow-card";
import { searchPresetsPage } from "@/lib/supabase/presets";
import { PresetCard } from "@/features/presets/preset-card";
import { searchTags } from "@/lib/supabase/tags";
import { TagRows } from "@/features/tags/tags-section";
import { ToolsSection } from "@/features/tools/tools-section";
import { useTranslation } from "@/lib/i18n/language-provider";
import { findCategory, findSubcategory, isContentTypeId, type TaxonomyFilterValue } from "@/lib/content-taxonomy";
import type { ContentSearchFilters } from "@/lib/supabase/taxonomy-query";
import type { PostSearchKind, SearchCursor } from "@/lib/supabase/search";
import { categoryHref, cn, formatCount, profileHref, tagHref, toolHref } from "@/lib/utils";
import { Eyebrow } from "@/features/content/detail-parts";
import type { Prompt, PromptRequest, Preset, Tag, UserProfile, Workflow } from "@/types";
import { CONTENT_GRID_ITEM_CLASS, ContentGrid, ContentRowsScope } from "@/features/content/content-card";
import { CommunityCard } from "@/features/communities/community-card";
import { HUB_GRID_CLASS } from "@/features/hub/hub-kit";
import { applyJoinState, ErrorBox } from "@/features/communities/home-shared";
import { useToast } from "@/features/groups/use-toast";
import { searchCommunities, type CommunitySummary } from "@/lib/supabase/communities";
import type { TranslationKey } from "@/lib/i18n/translations";

const DEBOUNCE_MS = 300;
const NO_RESULTS = Promise.resolve({ items: [], nextCursor: null });
type Sort = SearchSort;

/**
 * Result tabs (docs/history/205-*): Tümü = every group (people/tags/communities only for a plain-text search, as before);
 * Gönderiler = the four content kinds; Kişiler / Topluluklar search by the typed text alone — the chips filter posts only.
 * The tab is kept in the address (`?tab=`), "Tümü" leaves it out.
 */
type SearchTab = "all" | "posts" | "people" | "communities" | "tags" | "tools";
const SEARCH_TABS: { key: SearchTab; labelKey: TranslationKey }[] = [
  { key: "all", labelKey: "common.all" },
  { key: "posts", labelKey: "notifications.categoryPosts" },
  { key: "people", labelKey: "search.tabPeople" },
  { key: "communities", labelKey: "nav.communities" },
];
const SEARCH_TAB_ICON: Record<SearchTab, IconComponent> = { all: LayoutGrid, posts: PromptGlyph, people: UsersRound, communities: CommunityGlyph, tags: Hash, tools: Bot };
const isSearchTab = (value: string | null): value is SearchTab => SEARCH_TABS.some((tab) => tab.key === value);

/**
 * What a scoped search looks in (Keşfet, docs/history/221-*): the section chosen there decides it — one kind of post, people, communities,
 * tags or AI tools. Unscoped (`undefined`) is the whole-site search (Tümü), exactly as before. A scoped search shows no tab row.
 * `label` is the section's name, for the box's placeholder ("Promptlar içinde ara").
 */
export type SearchScope =
  | { kind: "content"; content: ContentKind; label: string }
  | { kind: "people" | "communities" | "tags" | "tools"; label: string }
  // docs/history/498-*: the section draws its OWN results (Keşfet → Skill'ler: server list with filters + match labels). The box only reports what was typed
  // (text + the @person / #tag chips, docs/history/501-*) through `onSearchChange` (pass a stable function) and never swaps `idle` for results — so the
  // section has no second search box of its own.
  | { kind: "inline"; label: string; onSearchChange: (search: InlineSearch) => void };
/** What an inline scope hears from the box: the typed text and the people / tags picked as chips (media / tool chips do not apply to such a section). */
export interface InlineSearch {
  query: string;
  authorIds: string[];
  tagSlugs: string[];
}
const scopeTab = (scope: SearchScope): SearchTab => (scope.kind === "content" ? "posts" : scope.kind === "inline" ? "all" : scope.kind);
/** How many people / communities "Tümü" previews before its "Tümünü gör". */
const ALL_TAB_PREVIEW = 4;

/**
 * The chip search + its results. On Explore it is embedded: `idle` is what
 * shows while there is no query (the normal Explore content); once chips or
 * text exist, results replace it.
 */
export function SearchView({ idle, scope }: { idle?: ReactNode; scope?: SearchScope } = {}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [tokens, setTokens] = useState<SearchToken[]>([]);
  const [text, setText] = useState("");
  const [sort, setSort] = useState<Sort>("relevant");
  // Category/subcategory only make sense under a single media type chip.
  const [subFilter, setSubFilter] = useState<{ category: string | null; subcategory: string | null }>({ category: null, subcategory: null });
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [requests, setRequests] = useState<PromptRequest[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [communities, setCommunities] = useState<{ items: CommunitySummary[]; hasMore: boolean; failed: boolean }>({ items: [], hasMore: false, failed: false });
  const [loadingMoreCommunities, setLoadingMoreCommunities] = useState(false);
  const [pickedTab, setTabState] = useState<SearchTab>("all");
  const tab: SearchTab = scope ? scopeTab(scope) : pickedTab;
  // Alıntılar (docs/history/217-*): metin aramasında ayrı bir grup; bulunan sayı "sonuç yok" metnini etkiler.
  const [quoteHits, setQuoteHits] = useState(0);
  const [skillHits, setSkillHits] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const { node: toastNode, show: showToast } = useToast();
  const [isSearching, setIsSearching] = useState(false);
  // Per-kind keyset cursor of the NEXT page (null = that group has no more results).
  const [cursors, setCursors] = useState<Record<PostSearchKind, SearchCursor | null>>({ prompt: null, request: null, workflow: null, preset: null });
  const [loadingMoreKind, setLoadingMoreKind] = useState<PostSearchKind | null>(null);
  // The query + filters the CURRENT results were fetched with, so "load more" continues that exact search.
  const searchedWith = useRef<{ query: string; filters: ContentSearchFilters } | null>(null);
  const normalized = text.trim();
  const hasTokens = tokens.length > 0;
  const inline = scope?.kind === "inline";
  const inlineReport = scope?.kind === "inline" ? scope.onSearchChange : null;
  // An inline scope never searches here: the section below the box reads the text and draws its own list.
  const active = !inline && (hasTokens || Boolean(normalized));

  const { filters: tokenFilters, kinds: tokenKinds } = useMemo(() => tokensToQuery(tokens), [tokens]);
  const inlineAuthors = (tokenFilters.authorIds ?? []).join(",");
  const inlineTags = (tokenFilters.tagSlugs ?? []).join(",");
  useEffect(() => {
    inlineReport?.({ query: normalized, authorIds: inlineAuthors ? inlineAuthors.split(",") : [], tagSlugs: inlineTags ? inlineTags.split(",") : [] });
  }, [inlineReport, normalized, inlineAuthors, inlineTags]);
  // A scope decides the kinds itself (a people / communities / tags / tools scope searches no posts at all).
  const kinds: ContentKind[] = scope ? (scope.kind === "content" ? [scope.content] : []) : tokenKinds;
  const skillFilters = useMemo<ContentSearchFilters>(() => ({ ...tokenFilters, sort }), [tokenFilters, sort]);
  const scopeKey = scope ? (scope.kind === "content" ? `content:${scope.content}` : scope.kind) : "";
  const singleMedia = tokenFilters.contentTypes?.length === 1 ? tokenFilters.contentTypes[0] : null;
  const category = singleMedia ? subFilter.category : null;
  const subcategory = singleMedia ? subFilter.subcategory : null;
  const filterKey = JSON.stringify([tokenFilters, kinds, category, subcategory, sort, scopeKey]);

  // Prefill from `?q=` (the Explore page's search box hands off here).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("q");
    const type = params.get("type");
    // Old category / tool links (`?type=&category=&subcategory=`, `?tool=<id>`, shared before docs/history/211-*) open the
    // topic's own page instead of a search.
    const legacyCategory = isContentTypeId(type) ? findCategory(type, params.get("category")) : null;
    if (isContentTypeId(type) && legacyCategory) {
      router.replace(categoryHref(type, legacyCategory.id, findSubcategory(type, legacyCategory.id, params.get("subcategory"))?.id));
      return;
    }
    const toolId = params.get("tool");
    if (toolId && findTool(toolId)) {
      router.replace(toolHref(toolId));
      return;
    }
    /* eslint-disable react-hooks/set-state-in-effect -- one-time read of the URL on mount */
    if (initial) setText(initial);
    // A bare `?type=` (no category) still starts a search with that media chip.
    if (isContentTypeId(type)) setTokens([{ kind: "media", type }]);
    const initialTab = params.get("tab");
    if (isSearchTab(initialTab)) setTabState(initialTab);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [router]);

  useEffect(() => {
    if (!active) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears results when the query is emptied
      setPrompts([]);
      setUsers([]);
      setTags([]);
      setRequests([]);
      setWorkflows([]);
      setPresets([]);
      setCommunities({ items: [], hasMore: false, failed: false });
      setCursors({ prompt: null, request: null, workflow: null, preset: null });
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    let cancelled = false;
    const timeout = setTimeout(async () => {
      const filters: ContentSearchFilters = {
        ...tokenFilters,
        taxonomy: singleMedia ? { contentType: singleMedia, category, subcategory } : undefined,
        sort,
      };
      // Plain text only (no chips): tags are results too. People and communities follow the typed text whenever there is
      // some (their own tabs); "Tümü" still shows them only for a plain-text search.
      const textOnly = !hasTokens;
      // Only what the scope looks in is fetched (unscoped: everything, as before).
      const wantsPeople = !scope || scope.kind === "people";
      const wantsCommunities = !scope || scope.kind === "communities";
      const [foundPrompts, foundWorkflows, foundPresets, foundRequests, foundUsers, foundTags, foundCommunities] = await Promise.all([
        kinds.includes("prompt") ? searchPromptsPage(normalized, filters) : NO_RESULTS,
        kinds.includes("workflow") ? searchWorkflowsPage(normalized, filters) : NO_RESULTS,
        kinds.includes("preset") ? searchPresetsPage(normalized, filters) : NO_RESULTS,
        kinds.includes("request") ? searchRequestsPage(normalized, filters) : NO_RESULTS,
        normalized && wantsPeople ? searchProfiles(normalized) : [],
        scope ? (scope.kind === "tags" ? searchTags(normalized, 40) : []) : textOnly ? searchTags(normalized, 6) : [],
        normalized && wantsCommunities
          ? searchCommunities({ query: normalized, category: null, offset: 0 }).then(
              (page) => ({ items: page.communities, hasMore: page.hasMore, failed: false }),
              (err) => {
                console.error("searchCommunities", err);
                return { items: [], hasMore: false, failed: true };
              },
            )
          : { items: [], hasMore: false, failed: false },
      ]);
      if (cancelled) return;
      searchedWith.current = { query: normalized, filters };
      setPrompts(foundPrompts.items);
      setWorkflows(foundWorkflows.items);
      setPresets(foundPresets.items);
      setRequests(foundRequests.items);
      setCursors({ prompt: foundPrompts.nextCursor, workflow: foundWorkflows.nextCursor, preset: foundPresets.nextCursor, request: foundRequests.nextCursor });
      setUsers(foundUsers);
      setTags(foundTags);
      setCommunities(foundCommunities);
      setIsSearching(false);
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterKey captures every filter input
  }, [normalized, filterKey, active, retryKey]);

  function setTab(next: SearchTab) {
    setTabState(next);
    try {
      const url = new URL(window.location.href);
      if (next === "all") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState(window.history.state, "", url);
    } catch {
      // The address is only a convenience; the tab works without it.
    }
  }

  async function loadMoreCommunities() {
    const last = searchedWith.current;
    if (!last?.query || loadingMoreCommunities) return;
    setLoadingMoreCommunities(true);
    try {
      const page = await searchCommunities({ query: last.query, category: null, offset: communities.items.length });
      setCommunities((prev) => {
        const seen = new Set(prev.items.map((item) => item.id));
        return { items: [...prev.items, ...page.communities.filter((item) => !seen.has(item.id))], hasMore: page.hasMore, failed: false };
      });
    } catch (err) {
      console.error("searchCommunities (more)", err);
      showToast(t("communities.page.loadError"));
    } finally {
      setLoadingMoreCommunities(false);
    }
  }

  /** Appends the next keyset page of ONE result group, continuing the exact search that produced it. */
  async function loadMore(kind: PostSearchKind) {
    const last = searchedWith.current;
    const cursor = cursors[kind];
    if (!last || !cursor || loadingMoreKind) return;
    setLoadingMoreKind(kind);
    try {
      const append = <T extends { id: string }>(prev: T[], items: T[]) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...items.filter((item) => !seen.has(item.id))];
      };
      if (kind === "prompt") {
        const page = await searchPromptsPage(last.query, last.filters, undefined, cursor);
        setPrompts((prev) => append(prev, page.items));
        setCursors((prev) => ({ ...prev, prompt: page.nextCursor }));
      } else if (kind === "workflow") {
        const page = await searchWorkflowsPage(last.query, last.filters, undefined, cursor);
        setWorkflows((prev) => append(prev, page.items));
        setCursors((prev) => ({ ...prev, workflow: page.nextCursor }));
      } else if (kind === "preset") {
        const page = await searchPresetsPage(last.query, last.filters, undefined, cursor);
        setPresets((prev) => append(prev, page.items));
        setCursors((prev) => ({ ...prev, preset: page.nextCursor }));
      } else {
        const page = await searchRequestsPage(last.query, last.filters, undefined, cursor);
        setRequests((prev) => append(prev, page.items));
        setCursors((prev) => ({ ...prev, request: page.nextCursor }));
      }
    } finally {
      setLoadingMoreKind(null);
    }
  }

  const loadMoreButton = (kind: PostSearchKind) =>
    cursors[kind] && (
      <LoadMoreButton wrapperClassName="flex justify-center pt-1" onLoadMore={() => void loadMore(kind)} loading={loadingMoreKind === kind} disabled={loadingMoreKind !== null} />
    );

  const textOnly = !hasTokens;
  // Skill grubu: düz metin aramasında (eskisi gibi) ya da "Skill" türü çipi seçiliyse (çip yalnız Skill'i arar; yazar/etiket çipleri sunucuda uygulanır).
  const skillChip = kinds.includes("skill");
  const showSkills = !scope && SKILLS_MENU_ENABLED && (skillChip ? normalized.length >= 2 || hasTokens : textOnly && normalized.length >= 2);
  const quoteTotal = (!scope && textOnly && normalized.length >= 2 ? quoteHits : 0) + (showSkills ? skillHits : 0);
  const noPosts = prompts.length === 0 && workflows.length === 0 && presets.length === 0 && requests.length === 0 && quoteTotal === 0;
  const nothingFound = noPosts && (!textOnly || (users.length === 0 && tags.length === 0 && communities.items.length === 0));
  const taxonomy: TaxonomyFilterValue = { contentType: singleMedia, category, subcategory };
  const showPosts = !inline && (tab === "all" || tab === "posts");
  // The control row: result-type menu (unscoped, once there is a query) + Filtre (post results). Embedded in Keşfet it waits for a query.
  const showTabMenu = active && !scope;
  const showControls = (active || !idle) && (showTabMenu || showPosts);

  const peopleList = (people: UserProfile[]) => (
    <div className="overflow-hidden rounded-lg card-flat shadow-card">
      {people.map((user) => (
        <Link
          key={user.id}
          href={profileHref(user)}
          className="group flex items-center gap-3 border-b border-border-soft px-4 py-3 transition-colors duration-200 ease-soft last:border-0 hover:bg-surface-soft"
        >
          <Avatar src={user.avatarUrl} alt={user.displayName} size={40} />
          <div className="min-w-0">
            <p className="truncate text-small font-semibold text-text transition-colors group-hover:text-primary-text">{user.displayName}</p>
            <p className="truncate text-caption text-text-muted">
              @{user.username} · {formatCount(user.followerCount)} {t("profile.followersSuffix")}
            </p>
          </div>
        </Link>
      ))}
    </div>
  );

  const communityList = (items: CommunitySummary[]) => (
    <ul className={HUB_GRID_CLASS} data-search-communities>
      {items.map((community) => (
        <CommunityCard
          key={community.id}
          community={community}
          onStatusChange={(next) =>
            setCommunities((prev) => ({ ...prev, items: prev.items.map((c) => (c.id === community.id ? applyJoinState(c, next) : c)) }))
          }
          onToast={showToast}
        />
      ))}
    </ul>
  );

  /** "Tümü" previews a group; the rest lives in its own tab. */
  const viewAllButton = (target: SearchTab) => (
    <div className="flex justify-center pt-1">
      <Button variant="outline" size="sm" onClick={() => setTab(target)}>
        {t("common.viewAll")}
      </Button>
    </div>
  );

  return (
    <div className={idle ? "space-y-4" : cn("mx-auto w-full space-y-6", PAGE_WIDTH_CLASS.wide, PAGE_GUTTER_CLASS, PAGE_PADDING_Y_CLASS)}>
      <div className="space-y-3">
        <AdvancedSearchBox
          tokens={tokens}
          onTokensChange={setTokens}
          text={text}
          onTextChange={setText}
          autoFocus={!idle}
          placeholder={scope ? t("discover.searchIn", { scope: scope.label }) : undefined}
          // docs/history/421-*: the full-screen search layer has the SAME Filtre (groups as tabs / a left rail) — only for post results.
          filters={
            showPosts
              ? {
                  hideKinds: scope?.kind === "content",
                  count: tokens.length + (category ? 1 : 0) + (subcategory ? 1 : 0),
                  onClear: () => {
                    setTokens([]);
                    setSubFilter({ category: null, subcategory: null });
                  },
                  render: (section) => (
                    <SearchFilterSections
                      tokens={tokens}
                      onTokensChange={setTokens}
                      hideKinds={scope?.kind === "content"}
                      sort={sort}
                      onSortChange={setSort}
                      section={section}
                    />
                  ),
                }
              : undefined
          }
        />
        {singleMedia && (
          // Biçim lives in the chip strip / Filtre sheet; under ONE format the category (and subcategory) rows narrow it further.
          <TaxonomyDeepRows value={taxonomy} onChange={(next) => setSubFilter({ category: next.category, subcategory: next.subcategory })} />
        )}
        {showControls && (
          // docs/history/269-*: ONE control row (the shared sade row) — result-type menu · Filtre (chips + sort live in its sheet).
          <ListControlRow
            menu={
              showTabMenu
                ? {
                    // docs/history/236-*: sonuç türleri (Tümü · Gönderiler · Kişiler · Topluluklar) tek menüde (4+ bölüm kuralı).
                    items: SEARCH_TABS.map((item) => ({ key: item.key, label: t(item.labelKey), icon: SEARCH_TAB_ICON[item.key] })),
                    active: tab,
                    onChange: setTab,
                    ariaLabel: t("search.tabsAria"),
                    title: t("search.tabsAria"),
                  }
                : undefined
            }
            filter={
              showPosts
                ? {
                    sheetSections: (
                      <SearchFilterSections
                        tokens={tokens}
                        onTokensChange={setTokens}
                        hideKinds={scope?.kind === "content"}
                        sort={sort}
                        onSortChange={setSort}
                      />
                    ),
                    activeCount: tokens.length + (category ? 1 : 0) + (subcategory ? 1 : 0),
                    onClear: () => {
                      setTokens([]);
                      setSubFilter({ category: null, subcategory: null });
                    },
                  }
                : undefined
            }
          />
        )}
      </div>

      {!active ? (
        idle ?? <p className="py-10 text-center text-small text-text-muted">
          {t("search.startTyping")}
        </p>
      ) : isSearching ? (
        <p className="py-10 text-center text-small text-text-muted">{t("search.searching")}</p>
      ) : (
        tab === "tools" ? (
          !normalized ? (
            <p className="py-6 text-center text-small text-text-muted">{t("search.startTyping")}</p>
          ) : (
            <ToolsSection query={normalized} />
          )
        ) : tab === "tags" ? (
          !normalized ? (
            <p className="py-6 text-center text-small text-text-muted">{t("search.startTyping")}</p>
          ) : (
            <TagRows tags={tags} emptyMessage={t("common.noResults")} />
          )
        ) : tab === "people" || tab === "communities" ? (
          !normalized ? (
            <p className="py-6 text-center text-small text-text-muted">{t("search.textOnlyHint")}</p>
          ) : tab === "people" ? (
            users.length > 0 ? (
              <section className="space-y-3">
                <ResultsHeading count={users.length}>{t("search.usersHeading")}</ResultsHeading>
                {peopleList(users)}
              </section>
            ) : (
              <p className="py-6 text-center text-small text-text-muted">{t("common.noResults")}</p>
            )
          ) : communities.failed ? (
            <ErrorBox message={t("communities.page.loadError")} onRetry={() => setRetryKey((key) => key + 1)} />
          ) : communities.items.length > 0 ? (
            <section className="space-y-3">
              <ResultsHeading count={communities.items.length}>{t("nav.communities")}</ResultsHeading>
              {communityList(communities.items)}
              {communities.hasMore && (
                <LoadMoreButton wrapperClassName="flex justify-center pt-1" onLoadMore={() => void loadMoreCommunities()} loading={loadingMoreCommunities} />
              )}
            </section>
          ) : (
            <p className="py-6 text-center text-small text-text-muted">{t("common.noResults")}</p>
          )
        ) : (
          <ContentRowsScope highlight={normalized.split(/\s+/).filter((word) => word.length >= 2)}>
          <div className="space-y-8">
            {tab === "all" && textOnly && tags.length > 0 && (
              <section className="space-y-3">
                <ResultsHeading count={tags.length}>{t("nav.tags")}</ResultsHeading>
                <div className="flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <Link key={tag.slug} href={tagHref(tag)}>
                      <Badge variant="default" className="hover:bg-accent-surface/70">
                        # {tag.label}
                      </Badge>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {tab === "all" && textOnly && users.length > 0 && (
              <section className="space-y-3">
                <ResultsHeading count={users.length}>{t("search.usersHeading")}</ResultsHeading>
                {peopleList(users.slice(0, ALL_TAB_PREVIEW))}
                {users.length > ALL_TAB_PREVIEW && viewAllButton("people")}
              </section>
            )}

            {tab === "all" && textOnly && communities.items.length > 0 && (
              <section className="space-y-3">
                <ResultsHeading count={communities.items.length}>{t("nav.communities")}</ResultsHeading>
                {communityList(communities.items.slice(0, ALL_TAB_PREVIEW))}
                {(communities.items.length > ALL_TAB_PREVIEW || communities.hasMore) && viewAllButton("communities")}
              </section>
            )}

            {workflows.length > 0 && (
              <section className="space-y-3">
                <ResultsHeading count={workflows.length}>{t("nav.workflows")}</ResultsHeading>
                <ContentGrid>
                  {workflows.map((workflow) => (
                    <div key={workflow.id} className={CONTENT_GRID_ITEM_CLASS}>
                      <WorkflowCard workflow={workflow} />
                    </div>
                  ))}
                </ContentGrid>
                {loadMoreButton("workflow")}
              </section>
            )}

            {presets.length > 0 && (
              <section className="space-y-3">
                <ResultsHeading count={presets.length}>{t("nav.presets")}</ResultsHeading>
                <ContentGrid>
                  {presets.map((preset) => (
                    <div key={preset.id} className={CONTENT_GRID_ITEM_CLASS}>
                      <PresetCard preset={preset} />
                    </div>
                  ))}
                </ContentGrid>
                {loadMoreButton("preset")}
              </section>
            )}

            {requests.length > 0 && (
              <section className="space-y-3">
                <ResultsHeading count={requests.length}>{t("search.requestsHeading")}</ResultsHeading>
                <RequestList requests={requests} />
                {loadMoreButton("request")}
              </section>
            )}

            {prompts.length > 0 && (
              <section className="space-y-3">
                <ResultsHeading count={prompts.length}>{t("feed.filterPrompts")}</ResultsHeading>
                <PromptGrid prompts={prompts} />
                {loadMoreButton("prompt")}
              </section>
            )}
            {!scope && textOnly && normalized.length >= 2 && <SearchQuotes query={normalized} onCount={setQuoteHits} />}
            {showSkills && <SearchSkills query={normalized} filters={skillFilters} onCount={setSkillHits} />}
            {(tab === "posts" ? noPosts : nothingFound) && (
              <div className="space-y-3 py-6 text-center">
                <LineArtScene kind="search" className="mx-auto w-full max-w-[16rem] rounded-xl border border-border-soft" />
                <p className="text-small text-text-muted">{hasTokens ? t("search.noMatchingFilters") : t("common.noResults")}</p>
                {hasTokens && (
                  // docs/history/269-*: a dead end names its way out — one tap drops the chip that may have emptied the list.
                  <div className="mx-auto flex max-w-sm flex-col gap-2" data-search-remove-filters>
                    <p className="text-caption text-text-muted">{t("search.tryRemoving")}</p>
                    {tokens.slice(0, 4).map((token) => {
                      const { icon: Icon, label } = tokenChip(token, t);
                      return (
                        <button
                          key={tokenKey(token)}
                          type="button"
                          onClick={() => setTokens(toggleToken(tokens, token))}
                          className="flex min-h-11 items-center gap-2 rounded-sm card-flat px-4 text-left text-label text-text hover:border-primary"
                        >
                          <Icon size={16} className="shrink-0 text-primary-text" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{t("search.removeNamed", { label })}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
          </ContentRowsScope>
        )
      )}
      {toastNode}
    </div>
  );
}

/** A results group heading: the editorial eyebrow plus the group's count. */
function ResultsHeading({ children, count }: { children: ReactNode; count: number }) {
  return (
    <Eyebrow as="h2" className="px-1">
      {children}
      <span className="rounded-xs bg-surface-soft px-1.5 py-0.5 tabular-nums text-text-muted">{count}</span>
    </Eyebrow>
  );
}
