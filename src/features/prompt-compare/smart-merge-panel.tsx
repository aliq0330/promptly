"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Copy } from "@/components/icons/copy";
import { Loader2 } from "@/components/icons/loader-2";
import { Sparkles } from "@/components/icons/sparkles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { InlineAlert } from "@/components/ui/inline-alert";
import { generateOne } from "@/lib/ai-generate/providers";
import { AiError } from "@/lib/ai-generate/types";
import { stashHandoff } from "@/lib/generate-handoff";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { AiResultError } from "@/lib/prompt-compare/ai-shared";
import { buildMergePrompt, DEFAULT_MERGE_OPTIONS, missingVariables, parseMergeResult, type MergeOptions, type MergePreference, type MergeResult } from "@/lib/prompt-compare/smart-merge";
import { PromptTextWithVariables } from "./prompt-text";
import { AI_ERROR_KEY, AiSetupPanel } from "./ai-setup-panel";
import type { AiSetup } from "./use-ai-setup";
import type { ReadySide } from "./use-compare-sides";

type Run = { status: "idle" } | { status: "running" } | { status: "error"; message: string };

const KEEP: { key: keyof Omit<MergeOptions, "preference">; label: TranslationKey }[] = [
  { key: "keepVariables", label: "cmp.merge.keepVariables" },
  { key: "keepStructure", label: "cmp.merge.keepStructure" },
  { key: "keepStyle", label: "cmp.merge.keepStyle" },
  { key: "keepTechnical", label: "cmp.merge.keepTechnical" },
];

/**
 * Smart Merge: iki promptun güçlü bölümlerinden YENİ bir prompt üretir (kullanıcının kendi AI anahtarıyla, tarayıcıdan). Kaynak promptlara hiçbir yazma
 * yapılmaz — sonuç yalnız bir metindir; "Düzenleyicide aç" onu oluşturma ekranına (yeni prompt) taşır, kullanıcı orada kaydeder/yayınlar.
 */
export function SmartMergePanel({ a, b, setup }: { a: ReadySide | null; b: ReadySide | null; setup: AiSetup }) {
  const { t, language } = useTranslation();
  const router = useRouter();
  const [options, setOptions] = useState<MergeOptions>(DEFAULT_MERGE_OPTIONS);
  const [run, setRun] = useState<Run>({ status: "idle" });
  const [result, setResult] = useState<{ merge: MergeResult; missing: string[] } | null>(null);
  const [copied, setCopied] = useState(false);
  const [handoffError, setHandoffError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const running = run.status === "running";

  async function merge() {
    if (!a || !b || !setup.ready) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRun({ status: "running" });
    setHandoffError(false);
    try {
      const prompt = buildMergePrompt({
        a: { title: a.content.title, text: a.content.text },
        b: { title: b.content.title, text: b.content.text },
        contentType: a.prompt.contentType,
        language: language === "en" ? "en" : "tr",
        options,
      });
      const output = await generateOne(setup.provider, "text", setup.model, prompt, setup.apiKey.trim(), controller.signal);
      const merged = parseMergeResult(output.text ?? "");
      setResult({ merge: merged, missing: options.keepVariables ? missingVariables(merged.promptText, [a.content.text, b.content.text]) : [] });
      setRun({ status: "idle" });
    } catch (error) {
      if ((error as { name?: string }).name === "AbortError") return setRun({ status: "idle" });
      if (error instanceof AiResultError) return setRun({ status: "error", message: t("cmp.ai.badFormat") });
      if (error instanceof AiError) return setRun({ status: "error", message: `${t("cmp.merge.failed")} ${t(AI_ERROR_KEY[error.kind])}` });
      console.error("SmartMergePanel", error);
      setRun({ status: "error", message: t("cmp.merge.failed") });
    }
  }

  function openInEditor() {
    if (!a || !b || !result) return;
    const type = a.prompt.contentType;
    const ok = stashHandoff({
      contentType: type,
      promptText: result.merge.promptText,
      toolId: "",
      tools: a.prompt.tools,
      title: `${a.content.title} + ${b.content.title}`.slice(0, 120),
    });
    if (!ok) return setHandoffError(true);
    router.push("/create?mode=prompt&fromGenerate=1");
  }

  async function copyText() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.merge.promptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Pano kapalı: kullanıcı metni önizlemeden seçip kopyalayabilir.
    }
  }

  const preferenceOptions: { key: MergePreference; label: string }[] = [
    { key: "a", label: t("cmp.merge.prefA") },
    { key: "balanced", label: t("cmp.merge.prefBalanced") },
    { key: "b", label: t("cmp.merge.prefB") },
  ];

  return (
    <Card padding="md" className="space-y-4" aria-busy={running} data-compare-section="merge">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-h3 font-bold text-text">{t("cmp.merge.title")}</h2>
        <Badge variant="accent" title={t("cmp.badge.aiHint")}>
          <Sparkles size={12} aria-hidden="true" />
          {t("cmp.badge.ai")}
        </Badge>
      </div>
      <p className="text-small text-text-muted">{t("cmp.merge.desc")}</p>

      {!a || !b ? (
        <InlineAlert tone="info">{t("cmp.merge.needBoth")}</InlineAlert>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <div className="space-y-4">
              <div>
                <p id="merge-pref-label" className="mb-1.5 text-label font-medium text-text">
                  {t("cmp.merge.preference")}
                </p>
                <ChoiceGroup variant="segmented" labelledBy="merge-pref-label" value={options.preference} onChange={(preference) => setOptions((o) => ({ ...o, preference }))} options={preferenceOptions} />
              </div>
              <fieldset>
                <legend className="mb-1.5 text-label font-medium text-text">{t("cmp.merge.keep")}</legend>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                  {KEEP.map((item) => (
                    <label key={item.key} className="flex min-h-9 cursor-pointer items-center gap-2 text-small text-text-secondary">
                      <input type="checkbox" checked={options[item.key]} onChange={(event) => setOptions((o) => ({ ...o, [item.key]: event.target.checked }))} data-merge-keep={item.key} />
                      {t(item.label)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <AiSetupPanel setup={setup} idPrefix="merge" />
              <div className="flex flex-wrap items-center gap-2">
                {running ? (
                  <>
                    <Button type="button" disabled data-merge-run="">
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      {t("cmp.merge.running")}
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => abortRef.current?.abort()}>
                      {t("cmp.ai.cancel")}
                    </Button>
                  </>
                ) : (
                  <Button type="button" onClick={() => void merge()} disabled={!setup.ready} data-merge-run="">
                    <Sparkles size={16} aria-hidden="true" />
                    {result ? t("cmp.merge.regenerate") : t("cmp.merge.run")}
                  </Button>
                )}
              </div>
              <p className="text-caption text-text-muted">{t("cmp.merge.sourcesUntouched")}</p>
            </div>

            <div className="min-w-0 space-y-3" role="status" aria-live="polite">
              {run.status === "error" && (
                <div className="space-y-2" data-merge-error="">
                  <InlineAlert>{run.message}</InlineAlert>
                  <Button type="button" variant="outline" size="sm" onClick={() => void merge()} disabled={!setup.ready}>
                    {t("cmp.retry")}
                  </Button>
                </div>
              )}
              {running && <p className="text-small text-text-secondary">{t("cmp.merge.running")}</p>}
              {result && !running && (
                <div className="space-y-3" data-merge-result="">
                  <p className="text-caption font-semibold text-text-muted">{t("cmp.merge.preview")}</p>
                  <div className="max-h-80 overflow-auto rounded-md bg-surface-soft p-3" tabIndex={0} role="region" aria-label={t("cmp.merge.preview")}>
                    <PromptTextWithVariables text={result.merge.promptText} />
                  </div>
                  {result.missing.length > 0 && <InlineAlert tone="warning">{t("cmp.merge.missing", { names: result.missing.map((name) => `{${name}}`).join(", ") })}</InlineAlert>}
                  {result.merge.notes.length > 0 && (
                    <div className="rounded-md border border-border-soft p-3">
                      <p className="mb-1 text-label font-semibold text-text">{t("cmp.merge.notes")}</p>
                      <ul className="list-disc space-y-1 pl-5 text-small text-text-secondary">
                        {result.merge.notes.map((note, index) => (
                          <li key={index} className="break-words">
                            {note}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {handoffError && <InlineAlert>{t("cmp.merge.failed")}</InlineAlert>}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" onClick={openInEditor} data-merge-open-editor="">
                      {t("cmp.merge.openEditor")}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => void copyText()}>
                      <Copy size={16} aria-hidden="true" />
                      {copied ? t("cmp.merge.copied") : t("cmp.merge.copy")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
