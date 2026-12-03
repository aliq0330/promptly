"use client";

import { RolesMatrixTable } from "@/features/hub/members-kit";
import { SpaceDialog } from "@/features/spaces/space-modals";
import { can, GROUP_CAPABILITIES } from "@/lib/chat-groups";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { ChatGroup, GroupRole } from "@/types";

const ROLES: GroupRole[] = ["owner", "admin", "moderator", "member"];

/**
 * "Roller ve yetkiler" (docs/history/517-*): Ekip ile AYNI `RolesMatrixTable`; satırlar topluluğun yetenekleri, değerler bu topluluğun
 * kendi rol ayarlarından (`group.rolePermissions`) gelir. Salt okunur — yetkileri sahip Yönetim → Ayarlar'da değiştirir.
 */
export function CommunityRolesDialog({ group, onClose }: { group: ChatGroup; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <SpaceDialog title={t("tm.matrix.title")} onClose={onClose}>
      <RolesMatrixTable
        hint={t("communities.roles.hint")}
        note={t("communities.roles.memberNote")}
        columns={ROLES.map((role) => ({ key: role, label: t(`groups.role.${role}`) }))}
        rows={GROUP_CAPABILITIES.map((cap) => ({
          key: cap,
          label: t(`groups.cap.${cap}` as "groups.cap.edit_settings"),
          allowed: Object.fromEntries(ROLES.map((role) => [role, can(role, cap, group.rolePermissions)])),
        }))}
      />
    </SpaceDialog>
  );
}
