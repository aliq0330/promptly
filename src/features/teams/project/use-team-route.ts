"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { resolveTeamRoute, type TeamRoute } from "@/lib/team-route";

/** Adresteki ekranı çözer (docs/history/522-*): `view` + eski adresler. Bileşenler `params.get("sub")` gibi ham okuma yazmaz. */
export function useTeamRoute(): TeamRoute {
  const params = useSearchParams();
  return useMemo(() => resolveTeamRoute((key) => params.get(key)), [params]);
}
