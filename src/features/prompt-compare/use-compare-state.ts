"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { COMPARE_PATH, parseCompareParams, serializeCompareState, type CompareUrlState } from "@/lib/prompt-compare/url-state";

/**
 * Prompt Compare durumu adreste yaşar (sekme, seçili prompt/sürümler, diff görünümü): bağlantı paylaşılabilir, geri tuşu çalışır.
 * Her değişiklik `router.replace` ile adrese yazılır (geçmişe her tıklamada giriş eklenmez); sekme değişimi `push` ile gelir ki "geri" sekmeye dönsün.
 */
export function useCompareState() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const state = useMemo(() => parseCompareParams((name) => searchParams.get(name)), [searchParams]);

  const update = useCallback(
    (patch: Partial<CompareUrlState>, mode: "push" | "replace" = "replace") => {
      const next: CompareUrlState = { ...state, ...patch };
      const query = serializeCompareState(next);
      const target = query ? `${pathname || COMPARE_PATH}?${query}` : pathname || COMPARE_PATH;
      if (mode === "push") router.push(target, { scroll: false });
      else router.replace(target, { scroll: false });
    },
    [pathname, router, state],
  );

  return { state, update };
}
