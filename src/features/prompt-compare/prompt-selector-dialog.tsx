"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "@/components/icons/loader-2";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Tabs } from "@/components/ui/tabs";
import { useAuth } from "@/features/auth/auth-provider";
import { usePagedList } from "@/features/content/use-paged-list";
import { ContentRowSmall } from "@/features/content/content-row";
import { PagedListState } from "@/features/feed/paged-list-state";
import { SpaceDialog } from "@/features/spaces/space-modals";
import { useTranslation } from "@/lib/i18n/language-provider";
import { readRecent } from "@/lib/prompt-compare/recent";
import { comparePromptAccess } from "@/lib/prompt-compare/access";
import { fetchAuthorPromptsPage, fetchPromptsByIds, searchPromptsPage } from "@/lib/supabase/prompts";
import type { Prompt } from "@/types";

type Tab = "mine" | "public" | "recent";

function PromptRow({ prompt, onPick, selected, mineLabel }: { prompt: Prompt; onPick: (prompt: Prompt) => void; selected: boolean; mineLabel: string | null }) {
  const { t } = useTranslation();
  return (
    <ContentRowSmall
      type="prompt"
      image={prompt.media[0]?.url ?? null}
      title={prompt.title}
      meta={[`@${prompt.author.username}`, mineLabel].filter(Boolean).join(" · ")}
      disabled={selected}
      onSelect={() => onPick(prompt)}
      trailing={selected ? <span className="text-caption font-semibold text-text-muted">{t("cmp.select.selected")}</span> : undefined}
      attrs={{ "data-compare-option": prompt.id }}
    />
  );
}

/**
 * Prompt seçme penceresi: Benim (kendi promptlarım, özel olanlar dahil) · Herkese açık (arama) · Son kullanılan. Tek seçim; seçilen prompt
 * karşılaştırma yuvasına konur. Listeler mevcut yazar/arama sorgularından gelir (yeni sorgu yok); erişilemeyen prompt zaten listelenmez, ayrıca
 * `comparePromptAccess` ile elenir. `excludeIds` = karşı yuvada zaten seçili olanlar ("Seçili").
 */
export function PromptSelectorDialog({
  slotLabel,
  onClose,
  onPick,
  excludeIds = [],
  initialTab,
}: {
  slotLabel: string;
  onClose: () => void;
  onPick: (prompt: Prompt) => void;
  excludeIds?: string[];
  initialTab?: Tab;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [tab, setTab] = useState<Tab>(initialTab ?? (userId ? "mine" : "public"));
  const [text, setText] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);

  const mine = usePagedList<Prompt>(`mine|${userId}|${debounced}`, tab === "mine" && Boolean(userId), (offset) =>
    fetchAuthorPromptsPage({ authorId: userId ?? "", search: debounced, visibility: "all" }, offset),
  );

  const [pub, setPub] = useState<{ key: string; items: Prompt[]; failed: boolean } | null>(null);
  const publicKey = `public|${debounced}`;
  useEffect(() => {
    if (tab !== "public") return;
    let cancelled = false;
    searchPromptsPage(debounced, {}, 30, null)
      .then((page) => !cancelled && setPub({ key: publicKey, items: page.items, failed: false }))
      .catch((error) => {
        console.error("PromptSelectorDialog public", error);
        if (!cancelled) setPub({ key: publicKey, items: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [tab, debounced, publicKey]);

  const [recent, setRecent] = useState<{ items: Prompt[]; failed: boolean } | null>(null);
  const recentStarted = useRef(false);
  useEffect(() => {
    if (tab !== "recent" || recentStarted.current) return;
    recentStarted.current = true;
    const ids = readRecent(typeof window === "undefined" ? null : window.localStorage);
    fetchPromptsByIds(ids)
      .then((items) => {
        const order = new Map(ids.map((id, index) => [id, index]));
        setRecent({ items: items.sort((x, y) => (order.get(x.id) ?? 0) - (order.get(y.id) ?? 0)), failed: false });
      })
      .catch((error) => {
        console.error("PromptSelectorDialog recent", error);
        setRecent({ items: [], failed: true });
      });
  }, [tab]);

  const allowed = (prompt: Prompt) =>
    comparePromptAccess(
      { authorId: prompt.author.id, status: prompt.status, visibility: prompt.visibility, deletedAt: prompt.deletedAt, communityId: prompt.communityId, teamFileId: prompt.teamFileId },
      userId,
    ).ok;

  const renderRows = (items: Prompt[]) => {
    const rows = items.filter(allowed);
    if (rows.length === 0) return <p className="py-6 text-center text-small text-text-muted">{t(tab === "recent" ? "cmp.select.noneRecent" : "cmp.select.none")}</p>;
    return (
      <ul className="space-y-1.5" data-compare-options="">
        {rows.map((prompt) => (
          <li key={prompt.id}>
            <PromptRow prompt={prompt} onPick={onPick} selected={excludeIds.includes(prompt.id)} mineLabel={prompt.author.id === userId && prompt.visibility === "private" ? t("cmp.select.private") : null} />
          </li>
        ))}
      </ul>
    );
  };

  const loadingBox = (
    <div className="flex justify-center py-8" role="status">
      <Loader2 size={20} className="animate-spin text-text-muted" aria-hidden="true" />
      <span className="sr-only">{t("cmp.loading")}</span>
    </div>
  );

  return (
    <SpaceDialog title={t("cmp.select.titleSlot", { slot: slotLabel })} onClose={onClose} wide overLayers formTestId="compare-selector" footer={<Button type="button" variant="outline" onClick={onClose}>{t("cmp.select.close")}</Button>}>
      <div className="space-y-3" data-compare-selector="">
        <Tabs
          variant="segmented"
          ariaLabel={t("cmp.select.tabsAria")}
          active={tab}
          onChange={setTab}
          items={[
            { key: "mine", label: t("cmp.select.tab.mine") },
            { key: "public", label: t("cmp.select.tab.public") },
            { key: "recent", label: t("cmp.select.tab.recent") },
          ]}
        />
        {tab !== "recent" && <SearchField value={text} onChange={setText} placeholder={t("cmp.select.search")} aria-label={t("cmp.select.search")} clearLabel={t("cmp.select.close")} />}
        {tab === "mine" &&
          (!userId ? (
            <p className="py-6 text-center text-small text-text-muted">{t("cmp.select.signIn")}</p>
          ) : (
            <PagedListState list={mine} skeleton={loadingBox}>
              {renderRows(mine.items)}
            </PagedListState>
          ))}
        {tab === "public" &&
          (!pub || pub.key !== publicKey ? (
            loadingBox
          ) : pub.failed ? (
            <p className="py-6 text-center text-small text-danger" role="alert">
              {t("cmp.select.failed")}
            </p>
          ) : (
            renderRows(pub.items)
          ))}
        {tab === "recent" && (!recent ? loadingBox : recent.failed ? <p className="py-6 text-center text-small text-danger" role="alert">{t("cmp.select.failed")}</p> : renderRows(recent.items))}
      </div>
    </SpaceDialog>
  );
}
