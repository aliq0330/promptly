"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/features/auth/auth-provider";
import { DEFAULT_TILE_PREFS, TILE_PREFS_KEY, isDefaultTilePrefs, parseTilePrefs, serializeTilePrefs, type TilePrefs } from "@/lib/account-menu/shortcuts";

/** Kısayol kutularının düzeni (docs/history/528-*): kişi başına, bu cihazda (`localStorage`). Yazılamazsa oturum boyu bellekte kalır. */
export function useTilePrefs(): { prefs: TilePrefs; update: (next: TilePrefs) => void } {
  const { user } = useAuth();
  const key = user ? `${TILE_PREFS_KEY}:${user.id}` : null;
  const [prefs, setPrefs] = useState<TilePrefs>(DEFAULT_TILE_PREFS);

  useEffect(() => {
    if (!key) return;
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPrefs(parseTilePrefs(window.localStorage.getItem(key)));
    } catch {
      // Depolama yok: varsayılan düzen.
    }
  }, [key]);

  const update = useCallback(
    (next: TilePrefs) => {
      setPrefs(next);
      if (!key) return;
      try {
        if (isDefaultTilePrefs(next)) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, serializeTilePrefs(next));
      } catch {
        // Yazılamadı: bellekte kalır.
      }
    },
    [key],
  );
  return { prefs, update };
}
