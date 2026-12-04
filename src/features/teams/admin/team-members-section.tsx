"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ShieldCheck as Shield } from "@/components/icons/shield-check";
import { UserMinus } from "@/components/icons/user-minus";
import { UserRound } from "@/components/icons/user-round";
import { Users } from "@/components/icons/users";
import { X } from "@/components/icons/x";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { OptionGroup } from "@/components/ui/option-group";
import { useAuth } from "@/features/auth/auth-provider";
import { usePagedList } from "@/features/content/use-paged-list";
import { PagedListState } from "@/features/feed/paged-list-state";
import { ConfirmDialog } from "@/features/groups/confirm-dialog";
import { useToast } from "@/features/groups/use-toast";
import {
  MemberList,
  MemberRow,
  MembersAsideCard,
  MembersFilterChips,
  MembersLayout,
  MembersLinkCard,
  MembersSearchRow,
  MembersSections,
  RolesMatrixTable,
  type MemberFilterChip,
  type MemberTone,
} from "@/features/hub/members-kit";
import { SpaceDialog } from "@/features/spaces/space-modals";
import { useTranslation } from "@/lib/i18n/language-provider";
import { fetchMemberProjectRoles, type MemberProjectRoles } from "@/lib/supabase/team-center";
import { memberRoleSummary } from "@/lib/team-center";
import { TeamMemberSx } from "./notify-sx";
import type { TranslationKey } from "@/lib/i18n/translations";
import {
  cancelInvitation,
  leaveTeam,
  listPendingInvites,
  listTeamGroups,
  listTeamGuests,
  listTeamMembers,
  listTeamOnlineMembers,
  memberContentSummary,
  removeMember,
  setMemberRole,
  type TeamActionError,
  type TeamGroup,
  type TeamGuest,
  type TeamMember,
  type TeamPendingInvite,
} from "@/lib/supabase/teams";
import { teamRank, teamRoleCan, type TeamCapability, type TeamRole } from "@/lib/teams";
import { InviteCard, InviteDialog } from "./team-invites";
import type { TeamCtx } from "../team-page";
import { formatShortDate, roleLabelKey } from "../team-ui";

type MembersView = "members" | "guests" | "invites";
type RoleFilter = "all" | "online" | "owner" | "admin" | "editor" | "member";

const FILTER_ROLES: RoleFilter[] = ["all", "online", "owner", "admin", "editor", "member"];

const MATRIX: { key: TranslationKey; cap: TeamCapability }[] = [
  { key: "tm.matrix.manageMembers", cap: "manage_members" },
  { key: "tm.matrix.createSpaces", cap: "create_spaces" },
  { key: "tm.matrix.variables", cap: "write_variables" },
  { key: "tm.matrix.publish", cap: "publish_external" },
  { key: "tm.matrix.audit", cap: "view_audit" },
];
const MATRIX_ROLES: { role: TeamRole; key: TranslationKey }[] = [
  { role: "owner", key: "tm.role.short.owner" },
  { role: "admin", key: "tm.role.short.admin" },
  { role: "editor", key: "tm.role.short.editor" },
  { role: "member", key: "tm.role.short.member" },
  { role: "guest", key: "tm.role.short.guest" },
];

/** "Roller ve yetkiler": yetki role değil yeteneğe bağlıdır; tablo `teamRoleCan` ile aynı kuraldan çizilir. Ekip ve Topluluk aynı `RolesMatrixTable`'ı kullanır. */
function RolesMatrix({ ctx }: { ctx: TeamCtx }) {
  const { t } = useTranslation();
  const policy = ctx.policy
    ? { publish_external_role: ctx.policy.publishExternalRole, guest_invite_role: ctx.policy.guestInviteRole, export_role: ctx.policy.exportRole }
    : undefined;
  return (
    <RolesMatrixTable
      hint={t("tm.matrix.hint")}
      note={t("tm.matrix.guestNote")}
      columns={MATRIX_ROLES.map((r) => ({ key: r.role, label: t(r.key) }))}
      rows={MATRIX.map((row) => ({ key: row.cap, label: t(row.key), allowed: Object.fromEntries(MATRIX_ROLES.map((r) => [r.role, teamRoleCan(r.role, row.cap, policy)])) }))}
    />
  );
}

const toneOf = (role: TeamRole): MemberTone => role;

const asMember = (guest: TeamGuest): TeamMember => ({
  userId: guest.userId,
  username: guest.username,
  displayName: guest.displayName,
  avatarUrl: guest.avatarUrl,
  role: "guest",
  joinedAt: guest.joinedAt,
  guestOrg: guest.guestOrg,
  guestUntil: guest.guestUntil,
  groupIds: null,
  groupNames: null,
});

/**
 * Üyeler sekmesi (docs/history/517-*): Topluluk "Üyeler"iyle AYNI ortak parçalar (`hub/members-kit`) — bölüm sekmeleri (Üyeler · Konuklar · Davetler),
 * arama + "Davet et", rol/çevrimiçi süzgeç çipleri, tek kartlı satır listesi (rol rozeti · son görülme · proje özeti · ⋮ menüsü) ve `xl`+ yan sütun
 * (davet kartı · Roller ve yetkiler · Gruplar). `xl` altında Gruplar dördüncü bölümdür. Rol değiştirme, çıkarma (içerik devri seçenekli),
 * ekipten ayrılma ve davet korunur; gerçek yetki her işlemde sunucudadır.
 */
export function TeamMembersSection({ ctx }: { ctx: TeamCtx }) {
  const { t, language } = useTranslation();
  const { team, can } = ctx;
  const { user } = useAuth();
  const { node: toastNode, show } = useToast();
  const [view, setView] = useState<MembersView>("members");
  const [filter, setFilter] = useState<RoleFilter>("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [version, setVersion] = useState(0);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [openMember, setOpenMember] = useState<TeamMember | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [groups, setGroups] = useState<TeamGroup[]>([]);
  const [pending, setPending] = useState<TeamPendingInvite[]>([]);
  const [guests, setGuests] = useState<TeamGuest[]>([]);
  const [online, setOnline] = useState<{ key: string; items: TeamMember[] } | null>(null);
  const canManage = can("manage_members");
  const [projectRoles, setProjectRoles] = useState<Map<string, MemberProjectRoles>>(new Map());
  useEffect(() => {
    void fetchMemberProjectRoles(team.id).then(
      (list) => setProjectRoles(new Map(list.map((entry) => [entry.userId, entry]))),
      () => setProjectRoles(new Map()),
    );
  }, [team.id, version]);

  useEffect(() => {
    const handle = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(handle);
  }, [search]);
  useEffect(() => {
    void listTeamGroups(team.id).then(setGroups, () => setGroups([]));
    if (canManage) {
      void listPendingInvites(team.id).then(setPending, () => setPending([]));
      void listTeamGuests(team.id).then(setGuests, () => setGuests([]));
    }
  }, [team.id, canManage, version]);

  const onlineOnly = view === "members" && filter === "online";
  const roleParam = filter === "all" || filter === "online" ? null : filter;
  const onlineKey = `${team.id}|${version}`;
  useEffect(() => {
    if (!onlineOnly) return;
    let cancelled = false;
    void listTeamOnlineMembers(team.id, 100).then(
      (items) => !cancelled && setOnline({ key: onlineKey, items }),
      () => !cancelled && setOnline({ key: onlineKey, items: [] }),
    );
    return () => {
      cancelled = true;
    };
  }, [onlineOnly, team.id, onlineKey]);

  const list = usePagedList<TeamMember>(`team-members|${team.id}|${query}|${roleParam ?? ""}|${version}`, view === "members" && !onlineOnly, (offset) => listTeamMembers(team.id, query, roleParam, offset), (m) => m.userId);
  const onlineItems = useMemo(() => {
    const q = query.toLocaleLowerCase();
    return (online && online.key === onlineKey ? online.items : []).filter((m) => !q || m.username.toLocaleLowerCase().includes(q) || (m.displayName || "").toLocaleLowerCase().includes(q));
  }, [online, onlineKey, query]);
  const refresh = () => setVersion((v) => v + 1);
  const changeRole = async (member: TeamMember, role: TeamRole) => {
    try {
      await setMemberRole(team.id, member.userId, role);
      show(t("tm.members.roleChanged"));
      refresh();
    } catch (error) {
      show((error as TeamActionError).message);
    }
  };
  const myRank = teamRank(team.myRole);
  const matches = (name: string, username: string) => {
    const q = query.toLocaleLowerCase();
    return !q || name.toLocaleLowerCase().includes(q) || username.toLocaleLowerCase().includes(q);
  };

  const views: { key: MembersView; label: string; count: number | undefined; show: boolean }[] = [
    { key: "members", label: t("tm.members.viewMembers"), count: team.memberCount, show: true },
    { key: "guests", label: t("tm.members.viewGuests"), count: canManage ? guests.length : team.guestCount, show: team.guestCount > 0 || canManage },
    { key: "invites", label: t("tm.members.viewInvites"), count: pending.length, show: canManage },
  ];
  const sections = views.filter((v) => v.show).map((v) => ({ key: v.key, label: v.label, count: v.count }));
  const activeView: MembersView = sections.some((s) => s.key === view) ? view : "members";

  const chips: MemberFilterChip<RoleFilter>[] = FILTER_ROLES.map((key) => ({
    key,
    label: key === "all" ? t("communities.filter.all") : key === "online" ? t("presence.filterOnline") : t(roleLabelKey(key)),
    online: key === "online",
  }));

  const metaOf = (member: TeamMember) => {
    if (member.role === "owner" || member.role === "admin") return t("tm.members.allProjectsLead");
    const summary = memberRoleSummary(projectRoles.get(member.userId));
    return summary.length > 0 ? summary.map((entry) => t(`tc.members.in.${entry.role}` as "tc.members.in.lead", { count: entry.count })).join(" · ") : t("tc.members.noProject");
  };

  const renderMember = (member: TeamMember) => {
    const manageable = canManage && member.role !== "owner" && teamRank(member.role) < myRank && member.userId !== user?.id;
    const name = member.displayName || member.username;
    const roles = (["admin", "editor", "member"] as TeamRole[]).filter((role) => role !== member.role && teamRank(role) < myRank);
    return (
      <MemberRow
        key={member.userId}
        data-member={member.username}
        userId={member.userId}
        name={name}
        username={member.username}
        avatarUrl={member.avatarUrl}
        tone={toneOf(member.role)}
        roleLabel={t(roleLabelKey(member.role))}
        you={member.userId === user?.id}
        meta={metaOf(member)}
        menuLabel={t("members.menuFor", { name })}
        menuItems={
          manageable
            ? [
                ...roles.map((role) => ({ key: `role-${role}`, label: t(`tm.members.makeRole.${role}` as "tm.members.makeRole.admin"), icon: role === "member" ? UserRound : Shield, onSelect: () => void changeRole(member, role) })),
                { key: "projects", label: t("tm.members.projectRoles"), icon: Users, onSelect: () => setOpenMember(member) },
                { key: "remove", label: t("tm.members.removeFromTeam"), icon: UserMinus, danger: true, onSelect: () => setRemoving(member) },
              ]
            : []
        }
      />
    );
  };

  const empty = (text: string) => <EmptyState scene="members" icon={Users} title={text} compact />;

  const guestRows = guests.filter((g) => matches(g.displayName || g.username, g.username));
  const inviteRows = pending.filter((p) => matches(p.inviteeName || p.inviteeUsername, p.inviteeUsername));

  const rolesCard = (cls?: string, attr: "data-roles-open" | "data-roles-open-aside" = "data-roles-open") => (
    <MembersLinkCard title={t("tm.matrix.title")} subtitle={t("tm.matrix.subtitle")} onClick={() => setMatrixOpen(true)} className={cls} {...{ [attr]: "" }} />
  );

  const groupsCard = (cls?: string) =>
    groups.length > 0 ? (
      <MembersAsideCard title={t("tm.members.viewGroups")} data-members-groups-card="" className={cls}>
        <div className="flex flex-wrap gap-2">
          {groups.map((g) => (
            <span key={g.id} className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-surface-soft px-3 text-caption font-semibold text-text">
              {g.name}
              <span className="font-medium text-text-muted">{g.memberCount}</span>
            </span>
          ))}
        </div>
      </MembersAsideCard>
    ) : null;

  const aside = (
    <>
      {canManage && <InviteCard ctx={ctx} onDone={refresh} />}
      {rolesCard(undefined, "data-roles-open-aside")}
      {groupsCard()}
    </>
  );

  return (
    <section data-testid="team-members">
      <MembersLayout aside={aside} asideLabel={t("tm.members.viewGroups")}>
        <MembersSections items={sections} active={activeView} onChange={setView} ariaLabel={t("members.sectionsAria")} />
        <MembersSearchRow value={search} onChange={setSearch} placeholder={t("members.search")} onInvite={canManage ? () => setInviteOpen(true) : undefined} inviteLabel={t("members.invite")} />
        {activeView === "members" && <MembersFilterChips chips={chips} active={filter} onChange={setFilter} ariaLabel={t("members.filterAria")} />}

        {activeView === "members" && !onlineOnly && (
          <PagedListState list={list}>
            {list.items.length === 0 ? (
              empty(t("members.noMatch"))
            ) : (
              <MemberList label={t("tm.members.viewMembers")} data-testid="team-members-list">
                {list.items.map(renderMember)}
              </MemberList>
            )}
          </PagedListState>
        )}
        {activeView === "members" && onlineOnly &&
          (!online || online.key !== onlineKey ? (
            <p role="status" className="py-8 text-center text-small text-text-muted">
              {t("common.loading")}
            </p>
          ) : onlineItems.length === 0 ? (
            empty(t("presence.onlineMembersEmpty"))
          ) : (
            <MemberList label={t("tm.members.viewMembers")} data-testid="team-members-list">
              {onlineItems.map(renderMember)}
            </MemberList>
          ))}

        {activeView === "guests" &&
          (guestRows.length === 0 ? (
            empty(guests.length === 0 ? t("tm.guests.empty") : t("members.noMatch"))
          ) : (
            <MemberList label={t("tm.members.viewGuests")} data-members-guests="">
              {guestRows.map((g) => {
                const name = g.displayName || g.username;
                const removable = canManage && g.userId !== user?.id && teamRank("guest") < myRank;
                return (
                  <MemberRow
                    key={g.userId}
                    data-member={g.username}
                    userId={g.userId}
                    name={name}
                    username={g.username}
                    avatarUrl={g.avatarUrl}
                    tone="guest"
                    roleLabel={t("tm.role.guest")}
                    meta={[g.guestOrg, g.guestUntil ? t("tm.members.guestUntil", { date: formatShortDate(g.guestUntil, language) }) : null].filter(Boolean).join(" · ") || undefined}
                    menuLabel={t("members.menuFor", { name })}
                    menuItems={removable ? [{ key: "remove", label: t("tm.members.removeFromTeam"), icon: UserMinus, danger: true, onSelect: () => setRemoving(asMember(g)) }] : []}
                  />
                );
              })}
            </MemberList>
          ))}

        {activeView === "invites" &&
          (inviteRows.length === 0 ? (
            empty(pending.length === 0 ? t("tm.admin.invites.none") : t("members.noMatch"))
          ) : (
            <MemberList label={t("tm.members.viewInvites")} data-members-invites="">
              {inviteRows.map((p) => {
                const name = p.inviteeName || p.inviteeUsername;
                return (
                  <MemberRow
                    key={p.id}
                    data-invite={p.inviteeUsername}
                    userId={p.inviteeId}
                    name={name}
                    username={p.inviteeUsername}
                    avatarUrl={p.inviteeAvatarUrl}
                    tone={toneOf(p.role)}
                    roleLabel={t(roleLabelKey(p.role))}
                    subtitle={<span className="truncate">{`@${p.inviteeUsername} · ${t("tm.members.inviteWaiting")}`}</span>}
                    meta={t("tm.members.invitedOn", { date: formatShortDate(p.createdAt, language) })}
                    menuLabel={t("members.menuFor", { name })}
                    menuItems={[
                      {
                        key: "cancel",
                        label: t("tm.members.cancelInvite"),
                        icon: X,
                        danger: true,
                        onSelect: () => {
                          void cancelInvitation(p.id).then(
                            () => {
                              show(t("tm.members.inviteCancelled"));
                              refresh();
                            },
                            (error: TeamActionError) => show(error.message),
                          );
                        },
                      },
                    ]}
                  />
                );
              })}
            </MemberList>
          ))}

        {team.myRole !== "owner" && (
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={() => setLeaveOpen(true)} data-team-leave>
              {t("tm.members.leave")}
            </Button>
          </div>
        )}
        {rolesCard("xl:hidden")}
        {groupsCard("xl:hidden")}
      </MembersLayout>

      {toastNode}
      {matrixOpen && (
        <SpaceDialog title={t("tm.matrix.title")} onClose={() => setMatrixOpen(false)}>
          <RolesMatrix ctx={ctx} />
        </SpaceDialog>
      )}
      {inviteOpen && <InviteDialog ctx={ctx} onClose={() => setInviteOpen(false)} onDone={refresh} />}
      {openMember && !removing && (
        <TeamMemberSx
          ctx={ctx}
          member={openMember}
          projectCount={memberRoleSummary(projectRoles.get(openMember.userId)).reduce((n, entry) => n + entry.count, 0)}
          onClose={() => setOpenMember(null)}
          onChanged={refresh}
          onRemove={() => setRemoving(openMember)}
        />
      )}
      {removing && (
        <RemoveMemberDialog
          ctx={ctx}
          member={removing}
          onClose={() => setRemoving(null)}
          onDone={() => {
            setRemoving(null);
            show(t("tm.members.removed"));
            refresh();
            ctx.reload();
          }}
        />
      )}
      {leaveOpen && <LeaveDialog ctx={ctx} onClose={() => setLeaveOpen(false)} />}
    </section>
  );
}

const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toLocaleUpperCase() || "?";

/** Çıkarma: önce üyenin ekipteki içeriğinin özeti, sonra içeriğin kime kalacağı ("ekipte kal" / "bir üyeye devret" / "kişisel kopya"). */
function RemoveMemberDialog({ ctx, member, onClose, onDone }: { ctx: TeamCtx; member: TeamMember; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const [summary, setSummary] = useState<Record<string, number> | null>(null);
  const [mode, setMode] = useState<"team" | "member" | "personal">(ctx.policy?.offboardDefault === "admin" ? "member" : "team");
  const [owner, setOwner] = useState("");
  const [candidates, setCandidates] = useState<TeamMember[]>([]);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void memberContentSummary(ctx.team.id, member.userId).then(setSummary, () => setSummary({}));
    void listTeamMembers(ctx.team.id, "", null, 0).then((page) => setCandidates(page.items.filter((m) => m.userId !== member.userId && m.role !== "guest")), () => undefined);
  }, [ctx.team.id, member.userId]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === "member" && !owner) {
      setError(t("tm.members.pickOwner"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await removeMember(ctx.team.id, member.userId, mode, mode === "member" ? owner : null, notify);
      onDone();
    } catch (e) {
      setError((e as TeamActionError).message);
      setBusy(false);
    }
  };

  const name = member.displayName || member.username;
  const first = name.split(" ")[0] || name;
  const total = (summary?.prompts ?? 0) + (summary?.items ?? 0) + (summary?.variables ?? 0);
  const modes: { key: "team" | "member" | "personal"; title: TranslationKey; hint: string; badge?: boolean }[] = [
    { key: "team", title: "tm.members.fate.team", hint: t("tm.members.fate.teamHint", { name: first }), badge: true },
    { key: "member", title: "tm.members.fate.member", hint: t("tm.members.fate.memberHint") },
    { key: "personal", title: "tm.members.fate.personal", hint: t("tm.members.fate.personalHint", { name: first }) },
  ];
  const stats: [number, TranslationKey][] = [
    [summary?.prompts ?? 0, "tm.members.stat.prompts"],
    [summary?.items ?? 0, "tm.members.stat.items"],
    [summary?.variables ?? 0, "tm.members.stat.variables"],
  ];
  return (
    <SpaceDialog page
      eyebrow={t("tm.members.removeEyebrow")}
      leading={
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-secondary-soft text-body font-semibold text-secondary" aria-hidden>
          {initialsOf(name)}
        </span>
      }
      title={t("tm.members.removeTitle", { name })}
      onClose={onClose}
      busy={busy}
      onSubmit={(event) => void submit(event)}
      formTestId="team-remove-form"
      wide
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="max-sm:flex-1">
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="danger" disabled={busy || !summary} className="max-sm:flex-1">
            {t("tm.members.removeConfirm")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-small text-text-secondary">{summary ? t("tm.members.contentOf", { name: first }) : t("common.loading")}</p>
          <div className="grid grid-cols-3 gap-2" data-remove-stats>
            {stats.map(([value, label]) => (
              <div key={label} className="rounded-lg bg-surface-soft px-3 py-2.5">
                <p className="text-h3 font-bold leading-tight text-text">{value}</p>
                <p className="text-caption text-text-secondary">{t(label)}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <p id="remove-fate-label" className="text-small font-semibold text-text">
            {t("tm.members.contentFate")}
          </p>
          <OptionGroup<"team" | "member" | "personal">
            labelledBy="remove-fate-label"
            value={mode}
            onChange={setMode}
            options={modes.map((m) => ({
              key: m.key,
              label: t(m.title),
              description: m.hint,
              badge: m.badge ? <span className="rounded-xs bg-success-soft px-2 py-0.5 text-caption font-semibold text-success">{t("tm.members.recommended")}</span> : undefined,
              attrs: { "data-remove-mode": m.key },
              after:
                m.key === "member" ? (
                  <select
                    value={owner}
                    onChange={(event) => {
                      setOwner(event.target.value);
                      setMode("member");
                    }}
                    aria-label={t("tm.members.pickOwner")}
                    data-remove-owner
                    className="h-9 max-w-[9.5rem] shrink-0 rounded-sm border border-border bg-background px-3 text-caption font-semibold text-text"
                  >
                    <option value="">{t("tm.members.pickShort")}</option>
                    {candidates.map((c) => (
                      <option key={c.userId} value={c.userId}>
                        {c.displayName || c.username}
                      </option>
                    ))}
                  </select>
                ) : undefined,
            }))}
          />
        </div>
        <p className="rounded-lg bg-primary-soft px-4 py-2.5 text-caption text-primary-text">{t("tm.members.alwaysStays")}</p>
        <label className="flex items-center gap-3 text-small text-text">
          <input type="checkbox" checked={notify} onChange={(event) => setNotify(event.target.checked)} className="h-5 w-5 accent-primary" />
          {t("tm.members.notifyName", { name })}
        </label>
        {total === 0 && summary && <p className="text-caption text-text-muted">{t("tm.members.nothingToMove")}</p>}
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
      </div>
    </SpaceDialog>
  );
}

export function LeaveDialog({ ctx, onClose }: { ctx: TeamCtx; onClose: () => void }) {
  return <LeaveTeamDialog teamId={ctx.team.id} name={ctx.team.name} onClose={onClose} />;
}

/** Ekipten ayrılma onayı: ekip sayfası (`LeaveDialog`) ve Ekip bilgisi (G bölümü) aynı pencereyi kullanır. */
export function LeaveTeamDialog({ teamId, name, onClose, overLayers = false }: { teamId: string; name: string; onClose: () => void; overLayers?: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      id="team-leave"
      overLayers={overLayers}
      title={t("tm.members.leaveTitle", { name })}
      body={t("tm.members.leaveBody")}
      confirmLabel={t("tm.members.leave")}
      danger
      busy={busy}
      error={error}
      onCancel={onClose}
      onConfirm={async () => {
        setBusy(true);
        try {
          await leaveTeam(teamId);
          router.push("/teams");
        } catch (e) {
          setError((e as TeamActionError).message);
          setBusy(false);
        }
      }}
    />
  );
}
