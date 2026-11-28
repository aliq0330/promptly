"use client";

import { readTray, stagePrompt, writeTray, type StageResult } from "@/lib/prompt-compare/tray";

/**
 * "Karşılaştırmaya ekle" (docs/history/490-*): promptun kimliğini bekleme kutusuna koyar ve ne olduğunu söyler (`first` → ikinci prompt beklenir,
 * `ready` → karşılaştırma açılabilir, `same` → zaten kutuda). Yalnız kimlik tutulur (tarayıcıda, 24 saat); depolama yoksa karşılaştırma
 * yine de adresle açılır.
 */
export function stageForCompare(promptId: string): StageResult {
  const storage = typeof window === "undefined" ? null : window.localStorage;
  const result = stagePrompt(readTray(storage, Date.now()), promptId, Date.now());
  // Hazır olunca kutu boşaltılır: karşılaştırma adresi ikisini zaten taşır.
  writeTray(storage, result.kind === "ready" ? null : result.state);
  return result;
}
