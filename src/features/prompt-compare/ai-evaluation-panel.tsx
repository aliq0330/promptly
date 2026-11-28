"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Loader2 } from "@/components/icons/loader-2";
import { Sparkles } from "@/components/icons/sparkles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InlineAlert } from "@/components/ui/inline-alert";
import { generateOne } from "@/lib/ai-generate/providers";
import { AiError } from "@/lib/ai-generate/types";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { AiResultError } from "@/lib/prompt-compare/ai-shared";
import { buildEvaluationPrompt, EVAL_CRITERIA, evaluationCacheKey, parseEvaluation, type AiEvaluation } from "@/lib/prompt-compare/ai-eval";
import { createResultCache } from "@/lib/prompt-compare/result-cache";
import { formatRelativeTime } from "@/lib/utils";
import { AI_ERROR_KEY, AiSetupPanel } from "./ai-setup-panel";
import type { AiSetup } from "./use-ai-setup";
import type { ReadySide } from "./use-compare-sides";

interface StoredEvaluation {
  evaluation: AiEvaluation;
  at: number;
  provider: string;
  model: string;
}

let cacheSingleton: ReturnType<typeof createResultCache<StoredEvaluation>> | null = null;
/** Tarayıcıdaki analiz önbelleği (yalnız model çıktısı; anahtar asla yazılmaz). Sunucuda/depolama kapalıyken bellekte çalışır. */
function evaluationCache() {
  if (!cacheSingleton) {
    let storage: Storage | null = null;
    try {
      storage = typeof window === "undefined" ? null : window.localStorage;
    } catch {
      storage = null;
    }
    cacheSingleton = createResultCache<StoredEvaluation>(storage);
  }
  return cacheSingleton;
}

/** Önbellekteki analiz (kayıtlı karşılaştırmaya eklemek için); yoksa null. Önbellek anahtarıyla birlikte döner. */
export function readCachedEvaluation(textA: string, textB: string, language: "tr" | "en", provider: string, model: string): { key: string; stored: StoredEvaluation } | null {
  const key = evaluationCacheKey({ textA, textB, language, provider, model });
  const stored = evaluationCache().get(key);
  return stored ? { key, stored } : null;
}

type RunState = { status: "idle" } | { status: "running" } | { status: "error"; message: string };

function Bar({ percent, tone }: { percent: number; tone: "a" | "b" }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-soft" aria-hidden="true">
      <div className={tone === "a" ? "h-full rounded-full bg-text-secondary" : "h-full rounded-full bg-primary"} style={{ width: `${percent}%` }} />
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="rounded-md border border-border-soft p-3">
      <p className="mb-1.5 text-label font-semibold text-text">{title}</p>
      <ul className="list-disc space-y-1 pl-5 text-small text-text-secondary">
        {items.map((item, index) => (
          <li key={index} className="break-words">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * AI değerlendirmesi: iki promptu sekiz ölçütte puanlatır ve nedenini açıklatır. AI çağrısı kullanıcının KENDİ anahtarıyla tarayıcıdan yapılır
 * (Promptly sunucusu yok). Aynı iki metin + dil + sağlayıcı/model için sonuç tarayıcıda önbelleğe alınır: tekrar çalıştırılmaz, "Yeniden analiz et" ister.
 * Skor yoksa gösterilmez; geçersiz/eksik yanıt reddedilir ("Analiz tamamlanamadı").
 */
export function AiEvaluationPanel({ a, b, setup }: { a: ReadySide | null; b: ReadySide | null; setup: AiSetup }) {
  const { t, language } = useTranslation();
  const lang = language === "en" ? "en" : "tr";
  const [fresh, setFresh] = useState<{ key: string; stored: StoredEvaluation } | null>(null);
  const [state, setState] = useState<RunState>({ status: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  const key = useMemo(
    () => (a && b ? evaluationCacheKey({ textA: a.content.text, textB: b.content.text, language: lang, provider: setup.provider, model: setup.model }) : null),
    [a, b, lang, setup.provider, setup.model],
  );
  const shown = useMemo<{ stored: StoredEvaluation; cached: boolean } | null>(() => {
    if (!key) return null;
    if (fresh && fresh.key === key) return { stored: fresh.stored, cached: false };
    const hit = evaluationCache().get(key);
    return hit ? { stored: hit, cached: true } : null;
  }, [key, fresh]);

  const run = useCallback(async () => {
    if (!a || !b || !key || !setup.ready) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ status: "running" });
    try {
      const prompt = buildEvaluationPrompt({
        a: { title: a.content.title, text: a.content.text },
        b: { title: b.content.title, text: b.content.text },
        contentType: a.prompt.contentType,
        language: lang,
      });
      const output = await generateOne(setup.provider, "text", setup.model, prompt, setup.apiKey.trim(), controller.signal);
      const evaluation = parseEvaluation(output.text ?? "");
      const stored: StoredEvaluation = { evaluation, at: Date.now(), provider: setup.provider, model: setup.model };
      evaluationCache().set(key, stored);
      setFresh({ key, stored });
      setState({ status: "idle" });
    } catch (error) {
      if ((error as { name?: string }).name === "AbortError") return setState({ status: "idle" });
      if (error instanceof AiResultError) return setState({ status: "error", message: t("cmp.ai.badFormat") });
      if (error instanceof AiError) return setState({ status: "error", message: `${t("cmp.ai.failed")} ${t(AI_ERROR_KEY[error.kind])}` });
      console.error("AiEvaluationPanel", error);
      setState({ status: "error", message: t("cmp.ai.failed") });
    }
  }, [a, b, key, lang, setup.apiKey, setup.model, setup.provider, setup.ready, t]);

  const cancel = () => abortRef.current?.abort();
  const running = state.status === "running";
  const evaluation = shown?.stored.evaluation ?? null;
  const winnerKey: TranslationKey | null = evaluation ? (`cmp.ai.winner.${evaluation.winner}` as TranslationKey) : null;
  const whyTitle = evaluation?.winner === "tie" ? t("cmp.ai.why") : t("cmp.ai.why");

  return (
    <Card padding="md" className="space-y-4" aria-busy={running} data-compare-section="ai">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-h3 font-bold text-text">{t("cmp.ai.title")}</h2>
        <Badge variant="accent" title={t("cmp.badge.aiHint")} data-ai-badge="">
          <Sparkles size={12} aria-hidden="true" />
          {t("cmp.badge.ai")}
        </Badge>
      </div>
      <p className="text-small text-text-muted">{t("cmp.ai.intro")}</p>
      <p className="text-caption text-text-muted">{t("cmp.ai.scoreHow")}</p>

      {!a || !b ? (
        <InlineAlert tone="info">{t("cmp.ai.needBoth")}</InlineAlert>
      ) : (
        <>
          <AiSetupPanel setup={setup} idPrefix="eval" />
          <div className="flex flex-wrap items-center gap-2">
            {running ? (
              <>
                <Button type="button" disabled data-ai-run="">
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  {t("cmp.ai.analyzing")}
                </Button>
                <Button type="button" variant="ghost" onClick={cancel}>
                  {t("cmp.ai.cancel")}
                </Button>
              </>
            ) : (
              <Button type="button" onClick={() => void run()} disabled={!setup.ready} data-ai-run="">
                <Sparkles size={16} aria-hidden="true" />
                {evaluation ? t("cmp.ai.rerun") : t("cmp.ai.run")}
              </Button>
            )}
            {!setup.ready && <span className="text-caption text-text-muted">{t("cmp.ai.needKey")}</span>}
          </div>
          <div role="status" aria-live="polite" className="space-y-2">
            {running && <p className="text-small text-text-secondary">{t("cmp.ai.analyzing")}</p>}
            {state.status === "error" && (
              <div className="space-y-2" data-ai-error="">
                <InlineAlert>{state.message}</InlineAlert>
                <Button type="button" variant="outline" size="sm" onClick={() => void run()} disabled={!setup.ready}>
                  {t("cmp.retry")}
                </Button>
              </div>
            )}
          </div>
        </>
      )}

      {evaluation && shown && (
        <div className="space-y-4" data-ai-result="">
          <p className="text-caption text-text-muted">
            {t("cmp.ai.model", { provider: t(`generate.provider.${shown.stored.provider}` as TranslationKey), model: shown.stored.model })}
            {shown.cached && ` · ${t("cmp.ai.cached", { when: formatRelativeTime(new Date(shown.stored.at).toISOString(), language) })}`}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-md border border-border-soft p-3" data-ai-total="a">
              <p className="text-caption font-semibold text-text-muted">{t("cmp.slot.a")}</p>
              <p className="text-h1 font-bold text-text">
                {evaluation.totalA}
                <span className="text-small font-medium text-text-muted"> /100</span>
              </p>
            </div>
            <div className="rounded-md border border-primary p-3" data-ai-total="b">
              <p className="text-caption font-semibold text-text-muted">{t("cmp.slot.b")}</p>
              <p className="text-h1 font-bold text-primary-text">
                {evaluation.totalB}
                <span className="text-small font-medium text-text-muted"> /100</span>
              </p>
            </div>
          </div>
          {winnerKey && (
            <p>
              <Badge variant={evaluation.winner === "tie" ? "neutral" : "success"} data-ai-winner={evaluation.winner}>
                {t(winnerKey)}
              </Badge>
            </p>
          )}

          <ul className="space-y-3" aria-label={t("cmp.ai.criteriaAria")}>
            {EVAL_CRITERIA.map((criterion) => {
              const score = evaluation.scores[criterion];
              return (
                <li key={criterion} data-ai-criterion={criterion}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-small">
                    <span className="font-semibold text-text">{t(`cmp.ai.criterion.${criterion}` as TranslationKey)}</span>
                    <span className="text-text-secondary">
                      <b>{score.a}</b> → <b>{score.b}</b>
                    </span>
                  </div>
                  <div className="space-y-1">
                    <Bar percent={score.a} tone="a" />
                    <Bar percent={score.b} tone="b" />
                  </div>
                  {score.note && <p className="mt-1 break-words text-caption text-text-muted">{score.note}</p>}
                </li>
              );
            })}
          </ul>

          <div className="grid gap-3 md:grid-cols-2">
            <List title={t("cmp.ai.strongerA")} items={evaluation.strongerA} />
            <List title={t("cmp.ai.strongerB")} items={evaluation.strongerB} />
            <List title={whyTitle} items={evaluation.whyWinner} />
            <List title={t("cmp.ai.improvements")} items={evaluation.improvements} />
            <List title={t("cmp.ai.weaknessesA")} items={evaluation.weaknessesA} />
            <List title={t("cmp.ai.weaknessesB")} items={evaluation.weaknessesB} />
          </div>
          {evaluation.overall && (
            <div className="rounded-md bg-surface-soft p-3">
              <p className="mb-1 text-label font-semibold text-text">{t("cmp.ai.overall")}</p>
              <p className="break-words text-small text-text-secondary">{evaluation.overall}</p>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
