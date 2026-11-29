"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/features/auth/auth-provider";
import { useAuthPrompt } from "@/features/auth/auth-prompt-provider";
import { fetchRequestBoosts, setResponseBoost } from "@/lib/supabase/request-boosts";
import { applyBoost, canBoost, reconcileBoost, type BoostMap } from "@/lib/request-responses";
import { friendlyServerMessage } from "@/lib/supabase/server-errors";

/**
 * Bir isteğin yanıtları için "Üste çıkar" durumu (docs/history/497-*). Sayılar sunucudan gelir; basınca iyimser güncellenir, sunucu kesin sayıyı
 * döndürünce üstüne yazılır, hata olursa geri alınır.
 *
 * `rankBoosts` SIRALAMAYI belirleyen anlık görüntüdür: yükleme ve sıralama değişimi anında alınır, her basışta değişmez — yoksa oy verince satır
 * parmağın altından kayar. Görünen sayılar (`boosts`) canlıdır; yeni sıra bir sonraki yüklemede ya da sıralama değişince oturur.
 * `boosts === null` = okuma yapılamadı (ağ/eski veritabanı): arayüz Üste çıkar'ı hiç göstermez.
 */
export function useResponseBoosts(requestId: string, enabled: boolean) {
  const { user } = useAuth();
  const { requireAuth } = useAuthPrompt();
  const [boosts, setBoosts] = useState<BoostMap | null>(null);
  const [rankBoosts, setRankBoosts] = useState<BoostMap>(new Map());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const boostsRef = useRef<BoostMap | null>(null);
  useEffect(() => {
    boostsRef.current = boosts;
  }, [boosts]);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetchRequestBoosts(requestId).then((map) => {
      if (cancelled) return;
      setBoosts(map);
      setRankBoosts(map ?? new Map());
    });
    return () => {
      cancelled = true;
    };
    // Oturum değişince `my_boost` değişir: yeniden oku.
  }, [requestId, enabled, userId]);

  /** Sıralama anlık görüntüsünü şimdiki sayılarla yeniler (kullanıcı sıralamayı değiştirince ya da "Sırayı güncelle" deyince). */
  const refreshRank = useCallback(() => {
    setRankBoosts(boostsRef.current ?? new Map());
  }, []);

  const toggle = useCallback(
    async (promptId: string) => {
      const current = boostsRef.current;
      if (!current || busyId) return;
      if (!requireAuth("generic")) return;
      const turnOn = current.get(promptId)?.mine !== true;
      if (turnOn && !canBoost(current, promptId)) return;
      setError(null);
      setBusyId(promptId);
      setBoosts(applyBoost(current, promptId, turnOn));
      try {
        const entry = await setResponseBoost(promptId, turnOn);
        setBoosts((latest) => reconcileBoost(latest ?? current, promptId, entry));
      } catch (err) {
        setBoosts(current);
        const message = err instanceof Error ? err.message : "";
        setError(friendlyServerMessage(message) ?? message);
      } finally {
        setBusyId(null);
      }
    },
    [busyId, requireAuth],
  );

  return { boosts, rankBoosts, busyId, error, toggle, refreshRank, clearError: () => setError(null) };
}
