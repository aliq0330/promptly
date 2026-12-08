/**
 * Oluşturma formunda "Paylaş"/"Kaydet" beklerken gösterilen aşamalı kartın durumu (docs/history/539-*).
 * Yalnız gerçekten çalışan adımlar listelenir; yüzde uydurulmaz — ilerleme tamamlanan adım sayısındandır.
 * Adım yalnız ileri gider (gecikmeli/yinelenen çağrı geriye saramaz).
 */
export type ComposeBusyMode = "share" | "save";

export type ComposeBusyStep = {
  key: string;
  /** Çevrilmiş görünen metin (çağıran `t()` ile verir). */
  label: string;
  /** İsteğe bağlı sağ not ("2 görsel"). */
  detail?: string;
};

export type ComposeBusy = {
  mode: ComposeBusyMode;
  steps: ComposeBusyStep[];
  current: number;
};

export type ComposeBusyStepState = "done" | "now" | "todo";

export function startBusy(mode: ComposeBusyMode, steps: ComposeBusyStep[]): ComposeBusy {
  return { mode, steps, current: 0 };
}

/** `key` adımına geçer; bilinmeyen ya da geride kalan anahtarda durumu olduğu gibi döner. */
export function advanceBusy(state: ComposeBusy | null, key: string): ComposeBusy | null {
  if (!state) return state;
  const index = state.steps.findIndex((step) => step.key === key);
  if (index < 0 || index <= state.current) return state;
  return { ...state, current: index };
}

export function busyStepState(state: ComposeBusy, index: number): ComposeBusyStepState {
  if (index < state.current) return "done";
  if (index === state.current) return "now";
  return "todo";
}

/** 0–100: tamamlanan adımlar + şu anki adımın yarısı (en az %8 ki çubuk hemen görünsün). */
export function busyProgress(state: ComposeBusy): number {
  const total = Math.max(1, state.steps.length);
  return Math.min(100, Math.max(8, Math.round(((state.current + 0.5) / total) * 100)));
}
