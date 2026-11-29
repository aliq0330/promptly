"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight } from "@/components/icons/arrow-left-right";
import { Loader2 } from "@/components/icons/loader-2";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Input } from "@/components/ui/field";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { useAuth } from "@/features/auth/auth-provider";
import { useAuthPrompt } from "@/features/auth/auth-prompt-provider";
import { SpaceDialog } from "@/features/spaces/space-modals";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { rememberRecent } from "@/lib/prompt-compare/recent";
import { readTray, writeTray } from "@/lib/prompt-compare/tray";
import { COMPARE_TABS, MAX_SLOTS, type CompareTab, type SlotRef } from "@/lib/prompt-compare/url-state";
import { friendlyServerMessage } from "@/lib/supabase/server-errors";
import { saveComparison, type SavedComparison } from "@/lib/supabase/prompt-comparisons";
import type { Prompt } from "@/types";
import { AiEvaluationPanel, readCachedEvaluation } from "./ai-evaluation-panel";
import { DnaPanel, FindingsPanel, MetricsPanel, StructurePanel } from "./analysis-panels";
import { useComparisonData } from "./comparison-data";
import { DiffView } from "./diff-view";
import { OutputCompare } from "./output-compare";
import { PromptSelectorDialog } from "./prompt-selector-dialog";
import { RequestCompareContext } from "./request-context";
import { PromptSideCard, type SlotName } from "./prompt-side-card";
import { SavedComparisonsDialog } from "./saved-comparisons-dialog";
import { SmartMergePanel } from "./smart-merge-panel";
import { useAiSetup } from "./use-ai-setup";
import { useCompareSides, type ReadySide } from "./use-compare-sides";
import { useCompareState } from "./use-compare-state";
import { VersionTimeline } from "./version-timeline";

type AnalysisTab = "findings" | "structure" | "dna" | "metrics";
const ANALYSIS_TABS: { key: AnalysisTab; label: TranslationKey }[] = [
  { key: "findings", label: "cmp.analysis.findings" },
  { key: "structure", label: "cmp.analysis.structure" },
  { key: "dna", label: "cmp.analysis.dna" },
  { key: "metrics", label: "cmp.analysis.metrics" },
];

const TAB_LABEL: Record<CompareTab, TranslationKey> = {
  difference: "cmp.tab.difference",
  versions: "cmp.tab.versions",
  outputs: "cmp.tab.outputs",
  dna: "cmp.tab.dna",
};

const isReady = (side: { status: string }): side is ReadySide => side.status === "ready";

/**
 * Prompt Compare sayfası (docs/history/491-*): sekmeler (Karşılaştır · Sürüm Kıyasla · Çıktı Karşılaştır · DNA Analizi), A/B prompt kartları, metin farkı,
 * alt analiz sekmeleri, AI değerlendirme ve Smart Merge. Durum adreste yaşar (`use-compare-state`); veri mevcut prompt/sürüm/DNA/sonuç okumalarından gelir.
 * Deterministik hesap ("Hesaplanan") ile yapay zekâ üretimi ("Yapay zekâ üretimi") ayrı bölümlerde ve ayrı rozetlerle gösterilir.
 */
export function PromptCompareView() {
  const { t, language } = useTranslation();
  const { user } = useAuth();
  const { requireAuth } = useAuthPrompt();
  const userId = user?.id ?? null;
  const { state, update } = useCompareState();
  const { states, retry } = useCompareSides(state.slots, userId);
  const [stateA, stateB] = states;
  const sideA = isReady(stateA) ? stateA : null;
  const sideB = isReady(stateB) ? stateB : null;
  const { data, pending } = useComparisonData(sideA, sideB);
  const setup = useAiSetup();
  const [picker, setPicker] = useState<SlotName | null>(null);
  const [analysisTab, setAnalysisTab] = useState<AnalysisTab>("findings");
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const slotIndex = (slot: SlotName) => (slot === "a" ? 0 : 1);
  const empty = !state.slots.some(Boolean);

  // "Karşılaştırmaya ekle" ile bekleyen prompt (yalnız bir tane varsa) boş sayfada A olarak gelir; kutu bir kez tüketilir.
  const trayHandled = useRef(false);
  useEffect(() => {
    if (trayHandled.current) return;
    trayHandled.current = true;
    const storage = window.localStorage;
    const tray = readTray(storage, Date.now());
    if (!tray) return;
    writeTray(storage, null);
    if (!state.slots.some(Boolean)) {
      update({ slots: [{ promptId: tray.ids[0], version: null }, tray.ids[1] ? { promptId: tray.ids[1], version: null } : null].slice(0, MAX_SLOTS) });
    }
    // Yalnız ilk açılışta çalışır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Yüklenen promptlar "son kullanılan" listesine girer (yalnız kimlik).
  const readyIds = [sideA?.prompt.id, sideB?.prompt.id].filter(Boolean).join(",");
  useEffect(() => {
    if (!readyIds) return;
    rememberRecent(window.localStorage, readyIds.split(","));
  }, [readyIds]);

  // Sürüm sekmesinde iki yuva aynı prompt + aynı sürümse (yeni seçim): A = bir önceki sürüm, B = güncel.
  useEffect(() => {
    if (state.tab !== "versions" || !sideA || !sideB) return;
    if (sideA.ref.promptId !== sideB.ref.promptId || sideA.ref.version !== sideB.ref.version) return;
    const previous = sideA.versionOptions[1];
    if (!previous || previous.version === null) return;
    update({ slots: [{ promptId: sideA.ref.promptId, version: previous.version }, { promptId: sideB.ref.promptId, version: null }] });
  }, [state.tab, sideA, sideB, update]);

  const setSlot = useCallback(
    (index: number, ref: SlotRef | null) => {
      const slots = [...state.slots];
      slots[index] = ref;
      update({ slots });
    },
    [state.slots, update],
  );

  function onPick(prompt: Prompt) {
    if (!picker) return;
    const index = slotIndex(picker);
    if (state.tab === "versions") {
      // Sürüm sekmesinde iki yuva da aynı promptun sürümleridir.
      update({ slots: [{ promptId: prompt.id, version: null }, { promptId: prompt.id, version: null }] });
    } else {
      setSlot(index, { promptId: prompt.id, version: null });
    }
    setPicker(null);
  }

  function switchTab(tab: CompareTab) {
    if (tab === state.tab) return;
    const [a] = state.slots;
    // Sürüm sekmesine geçerken B, A ile aynı prompt olur (ikisi de aynı promptun sürümü).
    const slots: (SlotRef | null)[] = tab === "versions" && a ? [a, { promptId: a.promptId, version: null }] : state.slots;
    update({ tab, slots }, "push");
  }

  function swap() {
    update({ slots: [state.slots[1], state.slots[0]] });
  }

  const defaultTitle = useMemo(() => {
    const names = [sideA?.content.title, sideB?.content.title].filter(Boolean) as string[];
    return names.join(" ↔ ").slice(0, 120);
  }, [sideA, sideB]);

  function openSave() {
    if (!requireAuth("create")) return;
    setSaveName(defaultTitle);
    setSaveError(null);
    setSaveOpen(true);
  }

  async function save() {
    const items = state.slots.filter((slot): slot is SlotRef => Boolean(slot)).map((slot) => ({ promptId: slot.promptId, versionNumber: slot.version }));
    if (items.length === 0) return setSaveError(t("cmp.saveNeedsTwo"));
    setSaving(true);
    setSaveError(null);
    const cached = sideA && sideB ? readCachedEvaluation(sideA.content.text, sideB.content.text, language === "en" ? "en" : "tr", setup.provider, setup.model) : null;
    const input = { title: saveName, kind: state.tab, items, analysis: cached?.stored ?? null, analysisKey: cached?.key ?? null };
    try {
      let id: string;
      try {
        id = await saveComparison({ ...input, id: state.comparisonId });
      } catch (error) {
        // Adresteki kayıt kimliği başkasına ait ya da silinmiş: yeni karşılaştırma olarak kaydedilir.
        if (state.comparisonId && (error as Error).message === "comparison_not_found") id = await saveComparison({ ...input, id: null });
        else throw error;
      }
      update({ comparisonId: id });
      setSaveOpen(false);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } catch (error) {
      console.error("PromptCompareView save", error);
      setSaveError(friendlyServerMessage((error as Error).message) ?? t("cmp.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  function openSaved(item: SavedComparison) {
    setSessionsOpen(false);
    update({ tab: item.kind, comparisonId: item.id, slots: [item.items[0] ? { promptId: item.items[0].promptId, version: item.items[0].versionNumber } : null, item.items[1] ? { promptId: item.items[1].promptId, version: item.items[1].versionNumber } : null] }, "push");
  }

  const labelA = t("cmp.slot.a");
  const labelB = t("cmp.slot.b");
  const sameTwice = sideA && sideB && sideA.ref.promptId === sideB.ref.promptId && sideA.ref.version === sideB.ref.version && state.tab !== "versions";
  const versionsSide = state.tab === "versions" ? (sideA ?? sideB) : null;

  const slotCards = (
    <div className="grid gap-4 md:grid-cols-2" data-compare-slots="">
      <PromptSideCard
        slot="a"
        state={stateA}
        onPick={() => setPicker("a")}
        onRemove={state.slots[0] ? () => setSlot(0, null) : undefined}
        onRetry={retry}
        onVersionChange={(version) => state.slots[0] && setSlot(0, { promptId: state.slots[0].promptId, version })}
        showVersionPicker={state.tab !== "versions"}
        emptyHint={t("cmp.slot.waitingFirst")}
      />
      <PromptSideCard
        slot="b"
        state={stateB}
        onPick={() => setPicker("b")}
        onRemove={state.slots[1] ? () => setSlot(1, null) : undefined}
        onRetry={retry}
        onVersionChange={(version) => state.slots[1] && setSlot(1, { promptId: state.slots[1].promptId, version })}
        showVersionPicker={state.tab !== "versions"}
      />
    </div>
  );

  const analysisSkeleton = (
    <div className="space-y-2" role="status">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-24 w-full" />
      <span className="sr-only">{t("cmp.analysis.calculating")}</span>
    </div>
  );

  const analysis = (
    <Card className="overflow-hidden" data-compare-section="analysis">
      <div className="px-4 pt-2">
        <Tabs variant="underline" ariaLabel={t("cmp.analysis.aria")} active={analysisTab} onChange={setAnalysisTab} items={ANALYSIS_TABS.map((item) => ({ key: item.key, label: t(item.label), attrs: { "data-analysis-tab": item.key } }))} />
      </div>
      <div className="px-4 pb-4" aria-busy={pending}>
        {!data || pending ? (
          analysisSkeleton
        ) : analysisTab === "findings" ? (
          <FindingsPanel findings={data.findings} identical={data.diff.identical} />
        ) : analysisTab === "structure" ? (
          <StructurePanel rows={data.structure} sectionsA={data.sectionsA} sectionsB={data.sectionsB} variablesA={data.variablesA} variablesB={data.variablesB} />
        ) : analysisTab === "dna" ? (
          <DnaPanel axes={data.axes} />
        ) : (
          <MetricsPanel rows={data.metrics} overlap={data.overlap} />
        )}
      </div>
    </Card>
  );

  const bothNeeded = (
    <Card padding="md" className="text-small text-text-muted" data-compare-waiting="">
      {state.slots.some(Boolean) ? t("cmp.slot.waiting") : t("cmp.empty.body")}
    </Card>
  );

  return (
    <PageContainer className="space-y-5">
      <PageHeader
        title={t("cmp.title")}
        description={t("cmp.subtitle")}
        actions={
          <>
            {user && (
              <Button type="button" variant="outline" onClick={() => setSessionsOpen(true)} data-compare-sessions-open="">
                {t("cmp.sessions.open")}
              </Button>
            )}
            <Button type="button" onClick={openSave} disabled={empty} data-compare-save="">
              {t("cmp.save")}
            </Button>
          </>
        }
      />
      <div role="status" aria-live="polite" className="empty:hidden">
        {savedNotice && <InlineAlert tone="success">{t("cmp.saved")}</InlineAlert>}
      </div>

      {state.requestId && <RequestCompareContext requestId={state.requestId} sides={[sideA, sideB]} />}

      <Tabs variant="underline" ariaLabel={t("cmp.tabsAria")} active={state.tab} onChange={switchTab} items={COMPARE_TABS.map((tab) => ({ key: tab, label: t(TAB_LABEL[tab]), attrs: { "data-compare-tab": tab } }))} />

      {empty ? (
        <EmptyState
          icon={ArrowLeftRight}
          title={t(state.tab === "versions" ? "cmp.pick" : "cmp.empty.title")}
          description={t(state.tab === "versions" ? "cmp.empty.versionsBody" : "cmp.empty.body")}
          action={{ label: t("cmp.add"), onClick: () => setPicker("a") }}
          className="py-10"
        />
      ) : (
        <>
          {state.tab === "versions" ? (
            <div className="space-y-4">
              {versionsSide ? (
                <>
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-label font-semibold text-text">{versionsSide.content.title}</p>
                    <Button type="button" size="sm" variant="outline" onClick={() => setPicker("a")}>
                      <ArrowLeftRight size={16} aria-hidden="true" />
                      {t("cmp.change")}
                    </Button>
                  </div>
                  <VersionTimeline
                    options={versionsSide.versionOptions}
                    a={state.slots[0]?.version ?? null}
                    b={state.slots[1]?.version ?? null}
                    authorName={versionsSide.prompt.author.username}
                    onSelect={(slot, version) => state.slots[slotIndex(slot)] && setSlot(slotIndex(slot), { promptId: (state.slots[slotIndex(slot)] as SlotRef).promptId, version })}
                  />
                  {slotCards}
                </>
              ) : (
                slotCards
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-caption font-semibold text-text-muted">
                  {labelA} · {labelB}
                </p>
                <Button type="button" size="sm" variant="ghost" onClick={swap} disabled={!state.slots[0] && !state.slots[1]} aria-label={t("cmp.swap")} data-compare-swap="">
                  <ArrowLeftRight size={16} aria-hidden="true" />
                  <span className="hidden sm:inline">{t("cmp.swap")}</span>
                </Button>
              </div>
              {slotCards}
            </>
          )}

          {sameTwice && <InlineAlert tone="info">{t("cmp.sameTwice")}</InlineAlert>}

          {state.tab === "outputs" ? (
            <OutputCompare a={sideA} b={sideB} />
          ) : !sideA || !sideB ? (
            stateA.status === "loading" || stateB.status === "loading" ? (
              <div className="flex items-center gap-2 text-small text-text-muted" role="status">
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                {t("cmp.loading")}
              </div>
            ) : stateA.status === "error" || stateB.status === "error" ? (
              <InlineAlert>{t("cmp.comparisonFailed")}</InlineAlert>
            ) : (
              bothNeeded
            )
          ) : state.tab === "dna" ? (
            <div className="space-y-4">
              <Card padding="md">{!data || pending ? analysisSkeleton : <DnaPanel axes={data.axes} />}</Card>
              <Card padding="md">
                {!data || pending ? analysisSkeleton : <StructurePanel rows={data.structure} sectionsA={data.sectionsA} sectionsB={data.sectionsB} variablesA={data.variablesA} variablesB={data.variablesB} showValues />}
              </Card>
            </div>
          ) : (
            <>
              <DiffView diff={data?.diff ?? null} pending={pending} mode={state.mode} onModeChange={(mode) => update({ mode })} labelA={labelA} labelB={labelB} />
              {analysis}
              <AiEvaluationPanel a={sideA} b={sideB} setup={setup} />
              {state.tab === "difference" && <SmartMergePanel a={sideA} b={sideB} setup={setup} />}
            </>
          )}
        </>
      )}

      {picker && (
        <PromptSelectorDialog
          slotLabel={picker === "a" ? labelA : labelB}
          onClose={() => setPicker(null)}
          onPick={onPick}
          excludeIds={state.tab === "versions" ? [] : state.slots.flatMap((slot, index) => (slot && index !== slotIndex(picker) ? [slot.promptId] : []))}
        />
      )}
      {sessionsOpen && <SavedComparisonsDialog onClose={() => setSessionsOpen(false)} onOpen={openSaved} />}
      {saveOpen && (
        <SpaceDialog
          title={t("cmp.save")}
          onClose={() => setSaveOpen(false)}
          busy={saving}
          overLayers
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          footer={
            <div className="flex w-full justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSaveOpen(false)} disabled={saving}>
                {t("cmp.sessions.close")}
              </Button>
              <Button type="submit" disabled={saving} data-compare-save-confirm="">
                {saving ? t("cmp.saving") : t("cmp.save")}
              </Button>
            </div>
          }
        >
          <div className="space-y-2">
            <label htmlFor="compare-save-name" className="block text-label font-medium text-text">
              {t("cmp.sessions.name")}
            </label>
            <Input id="compare-save-name" value={saveName} maxLength={120} onChange={(event) => setSaveName(event.target.value)} />
            {saveError && <InlineAlert>{saveError}</InlineAlert>}
          </div>
        </SpaceDialog>
      )}
    </PageContainer>
  );
}
