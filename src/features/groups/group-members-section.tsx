"use client";

import { useEffect, useState } from "react";
import { LoadMoreButton } from "@/features/feed/load-more";
import { Ban } from "@/components/icons/ban";
import { Loader2 } from "@/components/icons/loader-2";
import { ShieldCheck } from "@/components/icons/shield-check";
import { UserMinus } from "@/components/icons/user-minus";
import { UserRound } from "@/components/icons/user-round";
import { Users } from "@/components/icons/users";
import { UsersRound } from "@/components/icons/users-round";
import { MemberList, MemberRow, type MemberTone } from "@/features/hub/members-kit";
import { SearchField } from "@/components/ui/search-field";
import { useMyPresence } from "@/features/presence/presence-provider";
import { fetchCommunityOnlineMembers } from "@/lib/supabase/presence";
import { isSelfHidden } from "@/lib/presence";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "./confirm-dialog";
import { useAsyncAction } from "./use-async-action";
import {
  removeChatGroupMember,
  setChatGroupMemberRole,
  transferChatGroupOwnership,
} from "@/lib/supabase/chat-groups";
import { fetchCommunityMembers, type CommunityMember as GroupMember } from "@/lib/supabase/communities";
import { assignableRoles, canBanMember, canRemoveMember } from "@/lib/chat-groups";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { ChatGroup, GroupRole } from "@/types";

type Pending =
  | { kind: "remove"; member: GroupMember }
  | { kind: "role"; member: GroupMember; role: Exclude<GroupRole, "owner"> }
  | { kind: "transfer"; member: GroupMember };

interface Loaded {
  key: string;
  members: GroupMember[];
  hasMore: boolean;
  error: boolean;
}

/**
 * Üye listesi: rol etiketleri, arama, sayfalama ve (yetkiye göre) rol atama / çıkarma / yasaklama / sahiplik devri.
 * Hangi eylemin görüneceği `lib/chat-groups.ts`'teki kurallardan gelir; gerçek yetki sunucudadır (aynı tablo RPC'de).
 */
export function GroupMembersSection({
  group,
  viewerId,
  onChanged,
  onToast,
  showTransferHint = false,
  roleFilter = null,
  manage = true,
  onlineOnly = false,
  query: controlledQuery,
  showMeta = false,
}: {
  group: ChatGroup;
  viewerId: string;
  onChanged: () => void | Promise<void>;
  onToast: (message: string) => void;
  /** Sahip ayrılmadan önce devretmek zorundaysa "Ayrıl" akışından bu sekmeye gelinir ve ipucu gösterilir. */
  showTransferHint?: boolean;
  /** Topluluk "Üyeler" sekmesindeki rol süzgeci (null = hepsi); süzme sunucuda, sayfalama bozulmaz. */
  roleFilter?: GroupRole | null;
  /** false = yalnız okuma (sohbet bilgi penceresi): rol/çıkarma/devir menüsü çizilmez; kişi yönetimi topluluk sayfasındaki "Üyeler"dedir. */
  manage?: boolean;
  /**
   * Yalnız şu an çevrimiçi üyeler (docs/history/329-*): liste `community_online_members`'tan gelir — sunucu her kişi için izleyicinin görme
   * iznini uygular (kitle, görünmez, engel). En çok 100 kişi; arama istemcide süzer.
   */
  onlineOnly?: boolean;
  /** Verilirse arama kutusunu ÜST bileşen çizer (topluluk "Üyeler" sekmesi: tek ortak arama satırı); verilmezse liste kendi arama kutusunu çizer (sohbet bilgi penceresi). */
  query?: string;
  /** `md`+'da satırın sağında "Katıldı: …" bilgisi (topluluk "Üyeler" sekmesi). */
  showMeta?: boolean;
}) {
  const { t, language } = useTranslation();
  const [ownQuery, setOwnQuery] = useState("");
  const query = controlledQuery ?? ownQuery;
  const [debounced, setDebounced] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [ban, setBan] = useState(false);
  const action = useAsyncAction();
  const { me } = useMyPresence();
  const viewerHidden = onlineOnly && me ? isSelfHidden(me.mode, me.audience) : false;

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const key = `${group.id}|${debounced}|${roleFilter ?? ""}|${onlineOnly ? "online" : ""}|${reloadKey}`;
  useEffect(() => {
    let cancelled = false;
    const load = onlineOnly
      ? fetchCommunityOnlineMembers(group.id, { limit: 100 }).then((rows) => {
          const q = debounced.toLocaleLowerCase();
          const members = rows.filter(
            (row) =>
              (!roleFilter || row.role === roleFilter) &&
              (!q || row.username.toLocaleLowerCase().includes(q) || row.displayName.toLocaleLowerCase().includes(q)),
          );
          return { members, hasMore: false };
        })
      : fetchCommunityMembers(group.id, { search: debounced, role: roleFilter, offset: 0 });
    load
      .then((page) => {
        if (!cancelled) setLoaded({ key, members: page.members, hasMore: page.hasMore, error: false });
      })
      .catch((err) => {
        console.error("fetchCommunityMembers", err);
        if (!cancelled) setLoaded({ key, members: [], hasMore: false, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [group.id, debounced, roleFilter, onlineOnly, key]);

  const current = loaded && loaded.key === key ? loaded : null;
  const viewerRole = group.myRole;

  async function loadMore() {
    if (!current || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchCommunityMembers(group.id, { search: debounced, role: roleFilter, offset: current.members.length });
      setLoaded({ key, members: [...current.members, ...page.members], hasMore: page.hasMore, error: false });
    } catch (err) {
      console.error("fetchCommunityMembers (more)", err);
      onToast(t("common.actionFailedRetry"));
    } finally {
      setLoadingMore(false);
    }
  }

  async function confirm() {
    if (!pending) return;
    const done = await action.run(async () => {
      if (pending.kind === "remove") await removeChatGroupMember(group.id, pending.member.userId, { ban });
      else if (pending.kind === "role") await setChatGroupMemberRole(group.id, pending.member.userId, pending.role);
      else await transferChatGroupOwnership(group.id, pending.member.userId);
      return true;
    });
    if (!done) return;
    const name = pending.member.displayName;
    onToast(
      pending.kind === "remove"
        ? t(ban ? "groups.members.bannedToast" : "groups.members.removedToast", { name })
        : pending.kind === "role"
          ? t("groups.members.roleChangedToast", { name })
          : t("groups.members.transferredToast", { name }),
    );
    setPending(null);
    setBan(false);
    setReloadKey((k) => k + 1);
    await onChanged();
  }

  function ask(next: Pending) {
    action.setError(null);
    setBan(false);
    setPending(next);
  }

  return (
    <div className="space-y-3">
      {controlledQuery === undefined && <SearchField dense value={ownQuery} onChange={setOwnQuery} placeholder={t("groups.members.searchPlaceholder")} />}

      {!current ? (
        <p role="status" className="flex items-center justify-center gap-2 py-8 text-small text-text-muted">
          <Loader2 size={16} className="animate-spin" /> {t("common.loading")}
        </p>
      ) : current.error ? (
        <div className="space-y-2 py-8 text-center">
          <p role="alert" className="text-small text-danger">
            {t("groups.members.loadError")}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
            {t("common.retry")}
          </Button>
        </div>
      ) : viewerHidden ? (
        <p className="rounded-md bg-surface-soft px-3 py-3 text-small text-text-secondary" data-presence-hidden-note>
          {t("presence.hiddenSelfNote")}
        </p>
      ) : current.members.length === 0 ? (
        <EmptyState scene="members" icon={UsersRound} title={onlineOnly ? t("presence.onlineMembersEmpty") : t("groups.members.empty")} compact />
      ) : (
        <>
          <MemberList label={t("groups.members.listLabel")} data-testid="community-members-list">
            {current.members.map((member) => {
              const isMe = member.userId === viewerId;
              const roles = !manage || isMe ? [] : assignableRoles(viewerRole, member.role, group.rolePermissions);
              const canRemove = manage && !isMe && canRemoveMember(viewerRole, member.role, group.rolePermissions);
              const canTransfer = manage && !isMe && viewerRole === "owner";
              const founder = member.role === "owner" && Math.abs(new Date(member.joinedAt).getTime() - new Date(group.createdAt).getTime()) < 60_000;
              return (
                <MemberRow
                  key={member.userId}
                  data-member={member.username}
                  userId={member.userId}
                  name={member.displayName}
                  username={member.username}
                  avatarUrl={member.avatarUrl}
                  tone={member.role as MemberTone}
                  roleLabel={t(`groups.role.${member.role}`)}
                  you={isMe}
                  meta={
                    showMeta
                      ? founder
                        ? t("communities.members.founder", { date: new Date(member.joinedAt).toLocaleDateString(language, { month: "long", year: "numeric" }) })
                        : t("communities.members.joinedOn", { date: new Date(member.joinedAt).toLocaleDateString(language, { day: "numeric", month: "short", year: "numeric" }) })
                      : undefined
                  }
                  menuLabel={t("groups.members.actionsFor", { name: member.displayName })}
                  menuItems={[
                    ...roles.map((role) => ({ key: `role-${role}`, label: t(`groups.members.makeRole.${role}`), icon: role === "member" ? UserRound : ShieldCheck, onSelect: () => ask({ kind: "role", member, role }) })),
                    { key: "transfer", label: t("groups.members.transferOwnership"), icon: Users, hidden: !canTransfer, onSelect: () => ask({ kind: "transfer", member }) },
                    { key: "remove", label: t("groups.members.remove"), icon: UserMinus, danger: true, hidden: !canRemove, onSelect: () => ask({ kind: "remove", member }) },
                  ]}
                />
              );
            })}
          </MemberList>
          {current.hasMore && (
            <LoadMoreButton size="sm" wrapperClassName="flex justify-center" onLoadMore={() => void loadMore?.()} loading={loadingMore} />
          )}
        </>
      )}
      {showTransferHint && <p className="rounded-md bg-primary-soft/60 px-3 py-2 text-small text-text">{t("groups.members.transferHint")}</p>}

      {pending && (
        <ConfirmDialog
          id="member-confirm-title"
          title={
            pending.kind === "remove"
              ? t("groups.members.removeTitle", { name: pending.member.displayName })
              : pending.kind === "role"
                ? t("groups.members.roleTitle", { name: pending.member.displayName })
                : t("groups.members.transferTitle", { name: pending.member.displayName })
          }
          body={
            pending.kind === "remove"
              ? t("groups.members.removeBody")
              : pending.kind === "role"
                ? t(`groups.members.roleBody.${pending.role}`)
                : t("groups.members.transferBody")
          }
          confirmLabel={
            pending.kind === "remove"
              ? ban
                ? t("groups.members.removeAndBan")
                : t("groups.members.remove")
              : pending.kind === "role"
                ? t("common.confirm")
                : t("groups.members.transferConfirm")
          }
          danger={pending.kind === "remove" || pending.kind === "transfer"}
          busy={action.busy}
          error={action.error}
          onConfirm={() => void confirm()}
          onCancel={() => setPending(null)}
        >
          {pending.kind === "remove" && canBanMember(viewerRole, pending.member.role, group.rolePermissions) && (
            <label className="flex cursor-pointer items-start gap-2 rounded-md card-inset px-3 py-2 text-small text-text">
              <input type="checkbox" checked={ban} onChange={(event) => setBan(event.target.checked)} disabled={action.busy} className="mt-0.5 accent-[var(--color-primary)]" />
              <span>
                <span className="flex items-center gap-1 font-medium">
                  <Ban size={12} aria-hidden /> {t("groups.members.banLabel")}
                </span>
                <span className="block text-caption text-text-muted">{t("groups.members.banHelp")}</span>
              </span>
            </label>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
