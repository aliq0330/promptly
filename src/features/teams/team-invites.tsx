"use client";

import { useState } from "react";
import { Copy } from "@/components/icons/copy";
import Link from "next/link";
import { Button, buttonClassName } from "@/components/ui/button";
import { fieldLabelClassName, Input, Select } from "@/components/ui/field";
import { SpaceDialog } from "@/features/spaces/space-modals";
import { useTranslation } from "@/lib/i18n/language-provider";
import { createInviteLink, inviteUser } from "@/lib/supabase/teams";
import type { TeamRole } from "@/lib/teams";
import { absoluteUrl } from "@/lib/utils";
import type { TeamCtx } from "./team-page";
import { roleLabelKey } from "./team-ui";
import { teamLink } from "@/lib/teams";
import { ChoiceGroup } from "@/components/ui/choice-group";

/** Davet edilebilecek roller: sahip atanmaz; konuk yalnız `invite_guests` yetkisiyle (sunucu de denetler). */
function inviteRoles(ctx: TeamCtx): TeamRole[] {
  const roles: TeamRole[] = ["member", "editor"];
  if (ctx.team.myRole === "owner") roles.push("admin");
  if (ctx.can("invite_guests")) roles.push("guest");
  return roles;
}

export function joinLinkUrl(token: string): string {
  return absoluteUrl(`/team-join#${token}`);
}

/** Davet penceresi: kullanıcı adıyla davet ya da bağlantı. Alan adı (e-posta alanı) ile katılma YOKTUR (kullanıcı kararı). */
export function InviteDialog({ ctx, onClose, onDone, initial = "user", initialRole }: { ctx: TeamCtx; onClose: () => void; onDone: () => void; initial?: "user" | "link"; initialRole?: TeamRole }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"user" | "link">(initial);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<TeamRole>(initialRole ?? ctx.policy?.defaultMemberRole ?? "member");
  const [guestDays, setGuestDays] = useState(14);
  const [guestOrg, setGuestOrg] = useState("");
  const [maxUses, setMaxUses] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const roles = mode === "link" ? inviteRoles(ctx).filter((r) => r === "member" || r === "editor") : inviteRoles(ctx);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "user") {
        if (!username.trim()) throw new Error(t("tm.invite.usernameRequired"));
        await inviteUser(ctx.team.id, username, role, role === "guest" ? guestDays : null, role === "guest" ? guestOrg.trim() || null : null);
        setSent(true);
        setUsername("");
        onDone();
      } else {
        const link = await createInviteLink(ctx.team.id, role, maxUses, ctx.policy?.inviteLinkTtlDays ?? null);
        setCreated(joinLinkUrl(link.token));
        onDone();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SpaceDialog
      title={t("tm.invite.title")}
      onClose={onClose}
      busy={busy}
      onSubmit={(event) => void submit(event)}
      formTestId="team-invite-form"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            {t("common.close")}
          </Button>
          {!created && (
            <Button type="submit" disabled={busy}>
              {t(mode === "user" ? "tm.invite.send" : "tm.invite.createLink")}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <ChoiceGroup<"user" | "link">
          ariaLabel={t("tm.invite.title")}
          variant="segmented"
          value={mode}
          onChange={(next) => {
            setMode(next);
            if (next === "link" && (role === "guest" || role === "admin")) setRole("member");
            setCreated(null);
            setSent(false);
          }}
          options={[
            { key: "user", label: t("tm.invite.byUsername") },
            { key: "link", label: t("tm.invite.byLink") },
          ]}
        />
        {mode === "user" && (
          <div>
            <label htmlFor="team-invite-username" className={fieldLabelClassName}>
              {t("tm.invite.username")}
            </label>
            <Input id="team-invite-username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="@kullanici" autoComplete="off" autoCapitalize="none" />
          </div>
        )}
        <div>
          <span className={fieldLabelClassName}>{t("tm.invite.role")}</span>
          <ChoiceGroup<TeamRole> ariaLabel={t("tm.invite.role")} showHint value={role} onChange={setRole} options={roles.map((key) => ({ key, label: t(roleLabelKey(key)), hint: t(`tm.invite.roleHint.${key}` as "tm.invite.roleHint.member") }))} />
        </div>
        {role === "guest" && mode === "user" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="team-guest-days" className={fieldLabelClassName}>
                {t("tm.invite.guestDaysLabel")}
              </label>
              <Select id="team-guest-days" value={guestDays} onChange={(e) => setGuestDays(Number(e.target.value))}>
                {[7, 14, 30, 60, 90].map((days) => (
                  <option key={days} value={days}>
                    {t("tm.invite.guestDays", { count: days })}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="team-guest-org" className={fieldLabelClassName}>
                {t("tm.invite.guestOrg")}
              </label>
              <Input id="team-guest-org" value={guestOrg} onChange={(e) => setGuestOrg(e.target.value)} maxLength={80} />
            </div>
          </div>
        )}
        {mode === "link" && (
          <div>
            <label htmlFor="team-link-uses" className={fieldLabelClassName}>
              {t("tm.invite.maxUses")}
            </label>
            <Select id="team-link-uses" value={maxUses ?? 0} onChange={(e) => setMaxUses(Number(e.target.value) || null)}>
              <option value={0}>{t("tm.invite.unlimited")}</option>
              {[1, 5, 10, 25, 50].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </div>
        )}
        {mode === "link" && <p className="text-caption text-text-muted">{t("tm.invite.linkRoles")}</p>}
        {sent && <p className="text-small text-success">{t("tm.invite.sent")}</p>}
        {created && (
          <div className="space-y-2 rounded-lg bg-primary-soft/40 p-3">
            <p className="text-caption text-text-secondary">{t("tm.invite.linkOnce")}</p>
            <div className="flex gap-2">
              <input readOnly value={created} aria-label={t("tm.invite.byLink")} className="h-10 min-w-0 flex-1 rounded-lg card-inset px-3 text-caption" onFocus={(e) => e.currentTarget.select()} />
              <Button type="button" variant="outline" onClick={() => void navigator.clipboard?.writeText(created)}>
                <Copy size={16} aria-hidden />
                {t("common.copy")}
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
      </div>
    </SpaceDialog>
  );
}

/**
 * "Davet et" kartı (Üyeler yan sütunu): form içermez, Yönetim → Davetler ekranına götürür (tüm ekip davet girişleri aynı ekrandır).
 * Alan adı/e-posta ile katılma YOKTUR (kullanıcı kararı).
 */
export function InviteCard({ ctx }: { ctx: TeamCtx }) {
  const { t } = useTranslation();
  const invites = teamLink(ctx.team.id, "admin", { section: "invites" });
  const newLink = teamLink(ctx.team.id, "admin", { section: "invites", sub: "newlink" });
  return (
    <section className="rounded-lg card-flat p-4" data-testid="team-invite-card">
      <h3 className="font-display text-body font-bold text-text">{t("tm.invite.title")}</h3>
      <p className="mb-3 text-small text-text-secondary">{t("tc.members.inviteHint")}</p>
      <div className="space-y-3">
        <Link href={invites} className={buttonClassName({ className: "w-full" })} data-invite-card-send>
          {t("tm.invite.send")}
        </Link>
        <Link href={newLink} className={buttonClassName({ variant: "outline", className: "w-full" })} data-invite-card-link>
          {t("tm.invite.createLink")}
        </Link>
      </div>
    </section>
  );
}
