"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GraduationCap } from "@/components/icons/graduation-cap";
import { AlertCircle } from "@/components/icons/alert-circle";
import { Chip } from "@/components/ui/chip";
import { SheetChips, SheetSection } from "@/features/content/list-toolbar";
import { EmptyState } from "@/components/ui/empty-state";
import { PromptCardSkeletonGrid } from "@/components/ui/prompt-card-skeleton";
import { CONTENT_GRID_ITEM_CLASS, ContentGrid } from "@/features/content/content-card";
import { LoadMore } from "@/features/feed/load-more";
import { useTranslation } from "@/lib/i18n/language-provider";
import { SKILL_COMPAT_IDS, SKILL_COMPAT_LABEL, skillCategoryIds, skillCategoryName, skillLabelText } from "@/lib/skills/categories";
import { fetchSkillFeedPage, type SkillMatchSource, type SkillSort } from "@/lib/supabase/skill-discovery";
import type { SearchCursor } from "@/lib/supabase/search";
import type { TranslationKey } from "@/lib/i18n/translations";
import type { Skill, SkillCategory, SkillCompat } from "@/types";
import { SkillCard } from "./skill-card";
import { useSkillCategories } from "./use-skill-categories";
import type { InlineSearch } from "@/features/search/search-view";

const SORTS: { key: SkillSort; labelKey: TranslationKey }[] = [
  { key: "recommended", labelKey: "skill.discover.sortRecommended" },
  { key: "new", labelKey: "skill.discover.sortNew" },
  { key: "popular", labelKey: "skill.discover.sortPopular" },
  { key: "most_used", labelKey: "skill.discover.sortMostUsed" },
];

const MATCH_LABEL: Record<SkillMatchSource, TranslationKey> = {
  title: "skill.discover.matchTitle",
  summary: "skill.discover.matchSummary",
  tag: "skill.discover.matchTag",
  tool: "skill.discover.matchTool",
  instructions: "skill.discover.matchInstructions",
};

/**
 * Keşfet → Skill'lerin süzgeç durumu (uzmanlık alanı, uyumlu araç, paketli mi, sıralama). Durum `DiscoverFeed`'te tutulur: bölüm menüsünün satırındaki
 * Filtre düğmesi (öteki bölümlerle aynı) bu durumu açar; liste (`SkillDiscoverSection`) onu okur (docs/history/498-*).
 */
export interface SkillDiscoverFilters {
  sort: SkillSort;
  setSort: (sort: SkillSort) => void;
  category: SkillCategory | null;
  setCategory: (category: SkillCategory | null) => void;
  compat: SkillCompat[];
  toggleCompat: (id: SkillCompat) => void;
  hasPackage: boolean;
  setHasPackage: (value: boolean) => void;
  activeCount: number;
  clear: () => void;
}

export function useSkillDiscoverFilters(): SkillDiscoverFilters {
  const [sort, setSort] = useState<SkillSort>("recommended");
  const [category, setCategory] = useState<SkillCategory | null>(null);
  const [compat, setCompat] = useState<SkillCompat[]>([]);
  const [hasPackage, setHasPackage] = useState(false);
  const activeCount = (category ? 1 : 0) + compat.length + (hasPackage ? 1 : 0) + (sort !== "recommended" ? 1 : 0);
  return {
    sort,
    setSort,
    category,
    setCategory,
    compat,
    toggleCompat: (id) => setCompat((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
    hasPackage,
    setHasPackage,
    activeCount,
    clear: () => {
      setCategory(null);
      setCompat([]);
      setHasPackage(false);
      setSort("recommended");
    },
  };
}

/** Filtre penceresinin Skill bölümleri (uzmanlık alanı · uyumlu araç · sıralama); pencere açılınca kurulur, uzmanlık alanı tablosu o zaman okunur. */
export function SkillFilterSections({ filters }: { filters: SkillDiscoverFilters }) {
  const { t, language } = useTranslation();
  const categoryRows = useSkillCategories();
  const { category, setCategory, compat, toggleCompat, hasPackage, setHasPackage, sort, setSort } = filters;
  return (
    <>
      <SheetSection title={t("skill.discover.filtersAria")}>
        <SheetChips>
          <Chip selected={category === null} onClick={() => setCategory(null)} data-skill-category="all">
            {t("common.all")}
          </Chip>
          {skillCategoryIds(categoryRows).map((id) => (
            <Chip key={id} selected={category === id} onClick={() => setCategory(category === id ? null : id)} data-skill-category={id}>
              {skillCategoryName(id, language, t, categoryRows)}
            </Chip>
          ))}
        </SheetChips>
      </SheetSection>
      <SheetSection title={t("skill.discover.toolsAria")}>
        <SheetChips>
          {SKILL_COMPAT_IDS.map((id) => (
            <Chip key={id} selected={compat.includes(id)} onClick={() => toggleCompat(id)} data-skill-compat={id}>
              {skillLabelText(SKILL_COMPAT_LABEL[id], t)}
            </Chip>
          ))}
          <Chip selected={hasPackage} onClick={() => setHasPackage(!hasPackage)} data-skill-has-package="">
            {t("skill.discover.hasPackage")}
          </Chip>
        </SheetChips>
      </SheetSection>
      <SheetSection title={t("skill.discover.sortAria")}>
        <SheetChips>
          {SORTS.map((item) => (
            <Chip key={item.key} selected={sort === item.key} onClick={() => setSort(item.key)} data-skill-sort={item.key}>
              {t(item.labelKey)}
            </Chip>
          ))}
        </SheetChips>
      </SheetSection>
    </>
  );
}

/**
 * Keşfet → Skill'ler (docs/history/392-*): sunucu sorgusu `skill_feed_page` (keyset). Süzgeçler ve sıralama veritabanında uygulanır; metin araması varsa
 * her kartın altında eşleşmenin nerede bulunduğu yazar. Arama kutusu SAYFANIN kutusudur (docs/history/498-*: Keşfet'in üstündeki kutu açık bölümü arar,
 * Skill bölümünde ikinci bir kutu YOKTUR; kutudaki @kişi ve #etiket çipleri de listeye uygulanır, docs/history/501-*); Filtre düğmesi bölüm menüsünün satırındadır.
 * Bu, Skill'lerin TEK liste yüzeyidir (docs/history/419-*): eski `/skills` adresi buraya yönlenir, Ana Sayfa'da Skill çipi yoktur.
 */
export function SkillDiscoverSection({ search, filters }: { search: InlineSearch; filters: SkillDiscoverFilters }) {
  const { t } = useTranslation();
  // Metin 300 ms bekletilir; @kişi / #etiket çipleri bilinçli bir seçimdir, hemen uygulanır (docs/history/501-*: sunucu `p_author_ids` / `p_tag_slugs`).
  // Boşalan kutu beklemeden uygulanır: `@kişi` çipe dönüşünce temizlenen metin 300 ms daha sorguda kalıp çiple BİRLİKTE sunucuya gitmesin.
  const rawQuery = search.query.trim();
  const [debouncedQuery, setDebouncedQuery] = useState(rawQuery);
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(rawQuery), 300);
    return () => clearTimeout(id);
  }, [rawQuery]);
  const query = rawQuery === "" ? "" : debouncedQuery;
  const authorKey = search.authorIds.join(",");
  const tagKey = search.tagSlugs.join(",");
  const { sort, category, compat, hasPackage } = filters;

  const [skills, setSkills] = useState<Skill[]>([]);
  const [matches, setMatches] = useState<Map<string, SkillMatchSource>>(new Map());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const cursorRef = useRef<SearchCursor | null>(null);
  const busyRef = useRef(false);

  const compatKey = compat.join(",");
  const params = useCallback(
    () => ({ query, sort, category, compat, hasPackage: hasPackage ? true : undefined, authorIds: authorKey ? authorKey.split(",") : undefined, tagSlugs: tagKey ? tagKey.split(",") : undefined }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- compat / authors / tags are keyed by their joined values
    [query, sort, category, compatKey, hasPackage, authorKey, tagKey],
  );

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new filter starts a new load
    setLoading(true);
    setFailed(false);
    fetchSkillFeedPage(params())
      .then((page) => {
        if (cancelled) return;
        setSkills(page.items);
        setMatches(page.matchSources);
        cursorRef.current = page.nextCursor;
        setHasMore(page.nextCursor !== null);
        setLoading(false);
      })
      .catch((err) => {
        console.error("SkillDiscoverSection", err);
        if (cancelled) return;
        setSkills([]);
        setFailed(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params, retry]);

  const loadMore = useCallback(async () => {
    if (busyRef.current || !cursorRef.current) return;
    busyRef.current = true;
    setLoadingMore(true);
    setFailed(false);
    try {
      const page = await fetchSkillFeedPage(params(), undefined, cursorRef.current);
      setSkills((prev) => {
        const seen = new Set(prev.map((skill) => skill.id));
        return [...prev, ...page.items.filter((skill) => !seen.has(skill.id))];
      });
      setMatches((prev) => new Map([...prev, ...page.matchSources]));
      cursorRef.current = page.nextCursor;
      setHasMore(page.nextCursor !== null);
    } catch (err) {
      console.error("SkillDiscoverSection more", err);
      setFailed(true);
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  }, [params]);

  return (
    <div className="space-y-4" data-skill-discover="">
      {loading ? (
        <PromptCardSkeletonGrid count={6} />
      ) : failed && skills.length === 0 ? (
        <EmptyState scene="fishing" icon={AlertCircle} title={t("feed.loadFailed")} action={{ label: t("common.retry"), onClick: () => setRetry((n) => n + 1) }} />
      ) : skills.length === 0 ? (
        <EmptyState icon={GraduationCap} scene="search" title={t("skill.discover.noMatchTitle")} description={t("skill.discover.noMatchBody")} />
      ) : (
        <>
          <ContentGrid>
            {skills.map((skill) => {
              const source = matches.get(skill.id);
              return (
                <div key={skill.id} className={CONTENT_GRID_ITEM_CLASS}>
                  <SkillCard skill={skill} />
                  {source && (
                    <p className="mt-1.5 px-1 text-caption text-text-muted" data-skill-match={source}>
                      {t(MATCH_LABEL[source])}
                    </p>
                  )}
                </div>
              );
            })}
          </ContentGrid>
          <LoadMore failed={failed} hasMore={hasMore} loadingMore={loadingMore} onLoadMore={() => void loadMore()} />
        </>
      )}
    </div>
  );
}
