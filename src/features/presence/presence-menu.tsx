"use client";

import { isSelfHidden } from "@/lib/presence";
import { useMyPresence } from "./presence-provider";
import { PresenceDot } from "./presence-ui";

/** «Sen» menüsünün profil satırındaki avatarın noktası: başkalarına çevrimiçi görünüyorsam yeşil, gizliysem yok. */
export function OwnPresenceDot({ avatarSize }: { avatarSize: number }) {
  const { me, available } = useMyPresence();
  return <PresenceDot online={Boolean(available && me && !isSelfHidden(me.mode, me.audience))} avatarSize={avatarSize} />;
}
