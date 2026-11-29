"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp } from "@/components/icons/arrow-up";
import { CircleCheck } from "@/components/icons/circle-check";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { ConfirmDialog } from "@/features/groups/confirm-dialog";
import { useTranslation } from "@/lib/i18n/language-provider";
import { announceNotice } from "@/lib/app-notice";
import { compareHref } from "@/lib/prompt-compare/url-state";
import {
  MAX_BOOSTS_PER_REQUEST,
  MAX_COMPARE_RESPONSES,
  boostsUsed,
  canBoost,
  pruneCompare,
  sortResponses,
  toggleCompare,
  type ResponseSort,
} from "@/lib/request-responses";
import { cn } from "@/lib/utils";
import type { Prompt, PromptRequest } from "@/types";
import { CompareTray } from "./compare-tray";
import { ResponsePickerDialog } from "./response-picker-dialog";
import { ResponseRow } from "./response-row";
import { SelectedResponseCard } from "./selected-response-card";
import { useResponseBoosts } from "./use-response-boosts";

const compareKey = (requestId: string) => `promptly-response-compare:${requestId}`;

/** Karşılaştırma seçimi bu isteğe özeldir ve yalnız sekme açıkken yaşar (`sessionStorage`; kimlik dışında hiçbir şey saklanmaz). */
function useCompareSelection(requestId: string, validIds: ReadonlySet<string>) {
  const [ids, setIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(compareKey(requestId));
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- tek seferlik depolama okuması (sayfa açılışı)
      setIds(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string").slice(0, MAX_COMPARE_RESPONSES) : []);
    } catch {
      setIds([]);
    }
    setLoaded(true);
  }, [requestId]);
  useEffect(() => {
    if (!loaded) return;
    try {
      window.sessionStorage.setItem(compareKey(requestId), JSON.stringify(ids));
    } catch {
      // Depolama kapalı: seçim yalnız bu görünümde yaşar.
    }
  }, [ids, loaded, requestId]);
  // Silinen/gizlenen yanıtlar çubukta hayalet kalmasın (liste yüklenince).
  const visible = useMemo(() => (validIds.size === 0 ? ids : pruneCompare(ids, validIds)), [ids, validIds]);
  return { ids: visible, setIds, clear: () => setIds([]) };
}

/**
 * İstek sayfasının "Yaratıcı yanıtlar" bölümü (docs/history/497-*): seçilen yanıt kartı, sıralama (Topluluk · En yeni · En çok kopyalanan),
 * "Üste çıkar" oyları, her satırda "Karşılaştırmaya ekle" + alt çubuk (karşılaştırma `/prompts/compare`'da yapılır) ve istek sahibi için
 * "Bunu seç" akışı (onay penceresi + herkese açık not). Seçimi kaydeden `onSelect` üst bileşenden gelir (veri katmanı değişmedi).
 */
export function ResponseList({
  request,
  answers,
  isOwner,
  flashedResponseId,
  registerRef,
  onSelect,
}: {
  request: PromptRequest;
  answers: Prompt[];
  isOwner: boolean;
  flashedResponseId: string | null;
  registerRef: (promptId: string, element: HTMLElement | null) => void;
  onSelect: (promptId: string | null, note: string | null) => Promise<void>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const selectedId = request.selectedResponsePromptId ?? null;
  const selected = selectedId ? (answers.find((a) => a.id === selectedId) ?? null) : null;
  const { boosts, rankBoosts, busyId, error: boostError, toggle, refreshRank, clearError } = useResponseBoosts(request.id, answers.length > 0);
  const boostsAvailable = boosts !== null;
  const [sortChoice, setSortChoice] = useState<ResponseSort>("community");
  const sort: ResponseSort = boostsAvailable || sortChoice !== "community" ? sortChoice : "newest";
  const validIds = useMemo(() => new Set(answers.map((a) => a.id)), [answers]);
  const compare = useCompareSelection(request.id, validIds);
  const [picker, setPicker] = useState<{ promptId: string; mode: "pick" | "change" | "note" } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const ordered = useMemo(() => sortResponses(answers, rankBoosts, sort, selectedId), [answers, rankBoosts, sort, selectedId]);
  const rows = ordered.filter((a) => a.id !== selected?.id);
  const compareSet = useMemo(() => new Set(compare.ids), [compare.ids]);
  const comparePrompts = compare.ids.map((id) => answers.find((a) => a.id === id)).filter((p): p is Prompt => Boolean(p));

  const onToggleCompare = useCallback(
    (promptId: string) => {
      const next = toggleCompare(compare.ids, promptId);
      if (next.full) {
        announceNotice(t("rr.compare.full", { max: String(MAX_COMPARE_RESPONSES) }));
        return;
      }
      compare.setIds(next.ids);
    },
    [compare, t],
  );

  function openCompare() {
    const [a, b] = comparePrompts;
    if (!a || !b) return;
    const tab = request.contentType && request.contentType !== "text" ? "outputs" : "difference";
    router.push(compareHref({ tab, slots: [{ promptId: a.id, version: null }, { promptId: b.id, version: null }], requestId: request.id }));
  }

  const pickTarget = picker ? (answers.find((a) => a.id === picker.promptId) ?? null) : null;

  async function confirmPick(note: string | null) {
    if (!picker) return;
    await onSelect(picker.promptId, note);
    setPicker(null);
  }

  async function confirmRemove() {
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      await onSelect(null, null);
      setRemoving(false);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : t("common.errorGeneric"));
    } finally {
      setRemoveBusy(false);
    }
  }

  const rowProps = (prompt: Prompt) => ({
    prompt,
    isOwner,
    hasSelection: Boolean(selectedId),
    boostsAvailable,
    boostEntry: boosts?.get(prompt.id),
    boostAllowed: boosts ? canBoost(boosts, prompt.id) : false,
    boostBusy: busyId !== null,
    onToggleBoost: () => void toggle(prompt.id),
    compareSelected: compareSet.has(prompt.id),
    onToggleCompare: () => onToggleCompare(prompt.id),
    onPick: () => setPicker({ promptId: prompt.id, mode: selectedId ? "change" : "pick" }),
    flashed: flashedResponseId === prompt.id,
  });

  return (
    <div className="space-y-4" data-response-list="">
      {isOwner && (
        <Banner tone="info" className="min-h-0 flex-wrap gap-x-3 gap-y-2 py-3" data-pick-banner={selectedId ? "done" : "none"}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <CircleCheck size={16} aria-hidden />
          </span>
          <span className="min-w-0 flex-1 basis-48">
            <span className="block font-semibold text-text">{selectedId ? t("rr.selected.doneTitle") : t("rr.pick.bannerTitle")}</span>
            <span className="block text-label text-text-secondary">{selectedId ? t("rr.selected.doneBody") : t("rr.pick.bannerBody")}</span>
          </span>
          {selectedId ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setRemoving(true)} data-pick-remove="">
              {t("rr.selected.remove")}
            </Button>
          ) : (
            <span className="shrink-0 rounded-xs bg-background px-2 py-1 text-caption font-semibold text-text">{t("rr.pick.none")}</span>
          )}
        </Banner>
      )}

      {!isOwner && boostsAvailable && (
        <Banner tone="info" className="min-h-0 flex-wrap gap-x-3 gap-y-1 py-3" data-boost-info="">
          <ArrowUp size={16} aria-hidden className="shrink-0 text-text" />
          <span className="min-w-0 flex-1 basis-48 text-label text-text-secondary">{t("rr.boost.info")}</span>
          {boosts && (
            <span className="w-full text-label font-semibold text-text sm:w-auto sm:shrink-0" data-boost-rights="">
              {t("rr.boost.rights", { used: String(boostsUsed(boosts)), total: String(MAX_BOOSTS_PER_REQUEST) })}
            </span>
          )}
        </Banner>
      )}

      {boostError && (
        <p role="alert" className="text-small text-danger" data-boost-error="">
          {boostError}{" "}
          <button type="button" onClick={clearError} className="font-semibold underline">
            {t("common.close")}
          </button>
        </p>
      )}

      {answers.length > 1 && (
        <ChoiceGroup<ResponseSort>
          value={sort}
          onChange={(next) => {
            setSortChoice(next);
            refreshRank();
          }}
          ariaLabel={t("rr.sort.aria")}
          variant="segmented"
          options={[
            ...(boostsAvailable ? [{ key: "community" as const, label: t("rr.sort.community") }] : []),
            { key: "newest" as const, label: t("rr.sort.newest") },
            { key: "copied" as const, label: t("rr.sort.copied") },
          ]}
        />
      )}

      {selected && (
        <div ref={(el) => registerRef(selected.id, el)}>
        <SelectedResponseCard
          prompt={selected}
          note={request.selectionNote}
          isOwner={isOwner}
          boostEntry={boosts?.get(selected.id)}
          compareSelected={compareSet.has(selected.id)}
          onToggleCompare={() => onToggleCompare(selected.id)}
          onEditNote={() => setPicker({ promptId: selected.id, mode: "note" })}
          onRemove={() => setRemoving(true)}
          flashed={flashedResponseId === selected.id}
        />
        </div>
      )}

      {selected && rows.length > 0 && <h3 className="pt-2 font-display text-h3 font-bold text-text">{t("rr.others")}</h3>}

      <div className={cn(rows.length > 0 && "divide-y-0")}>
        {rows.map((prompt) => (
          <div key={prompt.id} ref={(el) => registerRef(prompt.id, el)}>
            <ResponseRow {...rowProps(prompt)} />
          </div>
        ))}
      </div>

      {comparePrompts.length > 0 && <CompareTray prompts={comparePrompts} onRemove={(id) => compare.setIds(compare.ids.filter((x) => x !== id))} onClear={compare.clear} onOpen={openCompare} />}

      {picker && pickTarget && (
        <ResponsePickerDialog
          prompt={pickTarget}
          mode={picker.mode}
          initialNote={picker.mode === "note" ? request.selectionNote : undefined}
          onConfirm={confirmPick}
          onCancel={() => setPicker(null)}
        />
      )}

      {removing && (
        <ConfirmDialog
          id="rr-remove-pick"
          title={t("rr.selected.removeTitle")}
          body={t("rr.selected.removeBody")}
          confirmLabel={t("rr.selected.remove")}
          danger
          busy={removeBusy}
          error={removeError}
          onConfirm={() => void confirmRemove()}
          onCancel={() => setRemoving(false)}
        />
      )}
    </div>
  );
}
