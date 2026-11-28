"use client";

import { useState } from "react";
import { Eye } from "@/components/icons/eye";
import { EyeOff } from "@/components/icons/eye-off";
import { fieldInputClassName, fieldLabelClassName, Select } from "@/components/ui/field";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { AI_PROVIDERS, AiError, type AiProvider } from "@/lib/ai-generate/types";
import type { AiSetup } from "./use-ai-setup";

/** Sağlayıcı hatası → okunur cümle (Studio ile aynı metinler). */
export const AI_ERROR_KEY: Record<AiError["kind"], TranslationKey> = {
  invalid_key: "generate.errInvalidKey",
  quota: "generate.errQuota",
  network: "generate.errNetwork",
  blocked: "generate.errBlocked",
  model: "generate.errModel",
  empty: "generate.errEmpty",
  unknown: "generate.errUnknown",
};

/**
 * Sağlayıcı + model + kullanıcının kendi API anahtarı (Studio'nun alanlarıyla aynı metinler/depo). Anahtar yalnız bu tarayıcıda kalır;
 * değiştirilebilmesi için hazırken kapalı bir bölümdür, hazır değilken açıktır.
 */
export function AiSetupPanel({ setup, idPrefix }: { setup: AiSetup; idPrefix: string }) {
  const { t } = useTranslation();
  const [showKey, setShowKey] = useState(false);
  const [open, setOpen] = useState(!setup.ready);
  const expanded = open || !setup.ready;
  return (
    <div className="rounded-md border border-border-soft p-3" data-ai-setup="">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={expanded}
        aria-controls={`${idPrefix}-setup`}
        disabled={!setup.ready}
        className="flex w-full items-center justify-between gap-2 text-left text-label font-semibold text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default"
      >
        <span>{setup.ready ? t("cmp.ai.setupChange") : t("cmp.ai.needKey")}</span>
        {setup.ready && (
          <span className="text-caption font-normal text-text-muted">
            {t("generate.provider." + setup.provider as TranslationKey)} · {setup.model}
          </span>
        )}
      </button>
      {expanded && (
        <div id={`${idPrefix}-setup`} className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={`${idPrefix}-provider`} className={fieldLabelClassName}>
                {t("generate.provider")}
              </label>
              <Select id={`${idPrefix}-provider`} dense value={setup.provider} onChange={(event) => setup.setProvider(event.target.value as AiProvider)}>
                {AI_PROVIDERS.map((provider) => (
                  <option key={provider} value={provider}>
                    {t(`generate.provider.${provider}` as TranslationKey)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-model`} className={fieldLabelClassName}>
                {t("generate.model")}
              </label>
              <Select id={`${idPrefix}-model`} dense value={setup.model} onChange={(event) => setup.setModel(event.target.value)}>
                {setup.models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.label}
                  </option>
                ))}
              </Select>
              {setup.modelsLoading && <p className="mt-1 text-caption text-text-muted">{t("generate.modelsLoading")}</p>}
            </div>
            <div>
              <label htmlFor={`${idPrefix}-key`} className={fieldLabelClassName}>
                {t("generate.apiKey")}
              </label>
              <div className="relative">
                <input
                  id={`${idPrefix}-key`}
                  type={showKey ? "text" : "password"}
                  value={setup.apiKey}
                  onChange={(event) => setup.setApiKey(event.target.value)}
                  placeholder={t("generate.apiKeyPlaceholder")}
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  data-ai-key=""
                  className={`${fieldInputClassName} h-9 pr-10 font-mono`}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((value) => !value)}
                  aria-label={showKey ? t("generate.hideKey") : t("generate.showKey")}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {showKey ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>
          <p className="text-caption text-text-muted">{t("generate.apiKeyPrivacy")}</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-small text-text-secondary">
              <input type="checkbox" checked={setup.remember} onChange={(event) => setup.setRemember(event.target.checked)} />
              {t("generate.remember")}
            </label>
            {setup.apiKey && (
              <button type="button" onClick={setup.clear} className="min-h-9 text-small font-medium text-danger hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                {t("generate.clearKey")}
              </button>
            )}
          </div>
          {setup.remember && <p className="text-caption text-warning">{t("generate.rememberWarning")}</p>}
        </div>
      )}
    </div>
  );
}
