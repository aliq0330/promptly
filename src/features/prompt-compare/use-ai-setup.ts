"use client";

import { useCallback, useEffect, useState } from "react";
import { clearKey, loadKey, saveKey } from "@/lib/ai-generate/key-store";
import { fallbackModels, listModels } from "@/lib/ai-generate/providers";
import { AI_PROVIDERS, type AiModel, type AiProvider } from "@/lib/ai-generate/types";

const PROVIDER_STORAGE = "promptly-compare-ai-provider";

/** Çok kısa bir değer geçerli bir anahtar olamaz; sağlayıcının model listesi ancak makul uzunlukta anahtarla istenir (Studio ile aynı eşik). */
const MIN_KEY_LENGTH = 20;

export interface AiSetup {
  provider: AiProvider;
  setProvider: (provider: AiProvider) => void;
  model: string;
  setModel: (model: string) => void;
  models: AiModel[];
  modelsLoading: boolean;
  apiKey: string;
  setApiKey: (key: string) => void;
  remember: boolean;
  setRemember: (remember: boolean) => void;
  clear: () => void;
  /** Anahtar + model hazır: AI çağrısı yapılabilir. */
  ready: boolean;
}

/**
 * Prompt Compare'in AI ayarı: sağlayıcı, model ve KULLANICININ KENDİ anahtarı. Anahtar `lib/ai-generate/key-store` ile yalnız bu tarayıcıda tutulur
 * (varsayılan bellek; "hatırla" ile localStorage) — Promptly'ye ve Supabase'e ASLA gitmez. Studio ile aynı depoyu kullanır: orada girilen anahtar burada da geçerlidir.
 */
export function useAiSetup(): AiSetup {
  const [provider, setProviderState] = useState<AiProvider>("gemini");
  const [model, setModel] = useState("");
  const [models, setModels] = useState<AiModel[]>(() => fallbackModels("gemini", "text"));
  const [modelsLoading, setModelsLoading] = useState(false);
  const [apiKey, setApiKeyState] = useState("");
  const [remember, setRememberState] = useState(false);

  // Son kullanılan sağlayıcı (yalnız ad; anahtar değil).
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(PROVIDER_STORAGE);
      if (stored && (AI_PROVIDERS as readonly string[]).includes(stored)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the last provider from this browser
        setProviderState(stored as AiProvider);
      }
    } catch {
      // Depolama kapalı: varsayılan sağlayıcıyla devam.
    }
  }, []);

  // Anahtar sağlayıcıyı izler: bu tarayıcının o sağlayıcı için bildiği anahtar yüklenir.
  useEffect(() => {
    const stored = loadKey(provider);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync from browser storage when the provider changes
    setApiKeyState(stored.key);
    setRememberState(stored.remembered);
  }, [provider]);

  // Model listesi: önce yerleşik varsayılanlar, anahtar varken sağlayıcının kendi listesi.
  useEffect(() => {
    const defaults = fallbackModels(provider, "text");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the list when the provider changes
    setModels(defaults);
    setModel((current) => (defaults.some((item) => item.id === current) ? current : (defaults[0]?.id ?? "")));
    const key = apiKey.trim();
    if (key.length < MIN_KEY_LENGTH) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setModelsLoading(true);
      listModels(provider, "text", key, controller.signal)
        .then((list) => {
          if (list.length === 0) return;
          setModels(list);
          setModel((current) => (list.some((item) => item.id === current) ? current : (list.find((item) => defaults.some((d) => d.id === item.id))?.id ?? list[0].id)));
        })
        .catch(() => undefined)
        .finally(() => !controller.signal.aborted && setModelsLoading(false));
    }, 600);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      setModelsLoading(false);
    };
  }, [provider, apiKey]);

  const setProvider = useCallback((next: AiProvider) => {
    setProviderState(next);
    try {
      window.localStorage.setItem(PROVIDER_STORAGE, next);
    } catch {
      // Yalnız tercih; yazılamazsa oturum boyunca bellekte kalır.
    }
  }, []);

  const setApiKey = useCallback(
    (key: string) => {
      setApiKeyState(key);
      saveKey(provider, key, remember);
    },
    [provider, remember],
  );

  const setRemember = useCallback(
    (value: boolean) => {
      setRememberState(value);
      saveKey(provider, apiKey, value);
    },
    [provider, apiKey],
  );

  const clear = useCallback(() => {
    clearKey(provider);
    setApiKeyState("");
    setRememberState(false);
  }, [provider]);

  return { provider, setProvider, model, setModel, models, modelsLoading, apiKey, setApiKey, remember, setRemember, clear, ready: apiKey.trim().length >= 8 && model !== "" };
}
