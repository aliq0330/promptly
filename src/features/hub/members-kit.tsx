"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Check } from "@/components/icons/check";
import { ChevronRight } from "@/components/icons/chevron-right";
import { UserPlus } from "@/components/icons/user-plus";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { iconButtonClassName } from "@/components/ui/icon-button";
import { PopoverMenu, type PopoverMenuItem } from "@/components/ui/popover-menu";
import { ScrollRow } from "@/components/ui/scroll-row";
import { SearchField } from "@/components/ui/search-field";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { PresenceAvatar, PresenceStatusText } from "@/features/presence/presence-ui";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn, profileHref } from "@/lib/utils";

/**
 * "Üyeler" ekranının ORTAK parçaları (docs/history/517-*): Ekip ve Topluluk üye listesi aynı bölüm sekmeleri, arama + "Davet et", rol/çevrimiçi
 * süzgeç çipleri, tek kartlı satır listesi (avatar · ad · rol rozeti · "(sen)" · `@kullanıcı · son görülme` · meta · ⋮ menüsü) ve `xl`+ yan sütunla
 * çizilir. Yalnız VERİ değişir (rol listesi, menü satırları, meta); yeni bir kişi listesi (Space üyeleri, koleksiyon ortakları…) ikinci bir
 * satır/araç çubuğu yazmaz, bunları kullanır. Rol/yetki kararı HER ZAMAN çağıranda ve sunucudadır — bu dosya yalnız çizer.
 */

/** Rol rozetinin tonu: sahip/yönetici `primary-soft`, düzenleyici/moderatör yeşil, üye nötr, konuk sarı. */
export type MemberTone = "owner" | "admin" | "editor" | "moderator" | "member" | "guest";

const TONE_VARIANT = { owner: "default", admin: "default", editor: "success", moderator: "success", member: "neutral", guest: "warning" } as const;

/** Rol rozeti: SAHİP DAHİL herkesin rolü satırda aynı yerde, aynı rozetle görünür (normal üye de "Üye" rozeti taşır). */
export function MemberRoleBadge({ tone, children }: { tone: MemberTone; children: ReactNode }) {
  return (
    <Badge variant={TONE_VARIANT[tone]} size="sm" className="shrink-0 whitespace-nowrap font-semibold" data-member-role={tone}>
      {children}
    </Badge>
  );
}

export interface MemberFilterChip<K extends string = string> {
  key: K;
  label: string;
  /** Yeşil "çevrimiçi" noktası taşıyan çip. */
  online?: boolean;
}

/** Bölüm sekmeleri (Üyeler · Konuklar/Katılım istekleri · Davetler): tek bölüm varsa hiç çizilmez. */
export function MembersSections<S extends string>({ items, active, onChange, ariaLabel }: { items: TabItem<S>[]; active: S; onChange: (key: S) => void; ariaLabel: string }) {
  if (items.length < 2) return null;
  return <Tabs items={items} active={active} onChange={onChange} ariaLabel={ariaLabel} variant="segmented" fill />;
}

/** Her zaman görünen arama kutusu + (verilirse) "Davet et" düğmesi; telefonda düğme yalnız simgedir. */
export function MembersSearchRow({
  value,
  onChange,
  placeholder,
  onInvite,
  inviteLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  onInvite?: () => void;
  inviteLabel?: string;
}) {
  return (
    <div className="flex items-center gap-2" data-members-search-row="">
      <SearchField dense value={value} onChange={onChange} placeholder={placeholder} wrapperClassName="flex-1" data-members-search="" />
      {onInvite && (
        <Button type="button" variant="outline" size="md" onClick={onInvite} aria-label={inviteLabel} data-member-invite-open className="shrink-0 max-md:w-10 max-md:px-0">
          <UserPlus size={16} aria-hidden />
          <span className="max-md:hidden">{inviteLabel}</span>
        </Button>
      )}
    </div>
  );
}

/** Rol / çevrimiçi süzgeç çipleri: telefonda yatay kayar, `md`+ satır kırar. Yalnız çoklu seçim DEĞİL — tek seçili süzgeç (`aria-pressed`). */
export function MembersFilterChips<K extends string>({ chips, active, onChange, ariaLabel }: { chips: MemberFilterChip<K>[]; active: K; onChange: (key: K) => void; ariaLabel: string }) {
  return (
    <ScrollRow axis="x" className="flex gap-2 pb-1 md:flex-wrap md:overflow-visible" role="group" aria-label={ariaLabel} data-members-chips="">
      {chips.map((chip) => (
        <Chip key={chip.key} selected={active === chip.key} onClick={() => onChange(chip.key)} data-members-chip={chip.key}>
          {chip.online ? (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="h-2 w-2 rounded-full bg-success" />
              {chip.label}
            </span>
          ) : (
            chip.label
          )}
        </Chip>
      ))}
    </ScrollRow>
  );
}

/** Tek kartlı satır listesi: satırlar `divide-y` ile ayrılır, kart kenarlıklıdır. */
export function MemberList({ label, children, ...rest }: { label: string; children: ReactNode; [data: `data-${string}`]: string | undefined }) {
  return (
    <ul className="divide-y divide-border-soft overflow-hidden rounded-lg card-flat" aria-label={label} {...rest}>
      {children}
    </ul>
  );
}

/**
 * Üye satırı. `userId` verilirse avatar çevrimiçi noktasını ve alt satır "son görülme" metnini canlı durumdan alır (kişi başına gizlilik
 * sunucuda); `subtitle` verilirse (konuk süresi, bekleyen davet) alt satırı o yazar. `meta` yalnız `md`+'da görünür. Menü öğesi yoksa
 * (kendi satırın, yetkin yok) ⋮ yerine aynı genişlikte boşluk durur — sütunlar hizalı kalır.
 */
export function MemberRow({
  userId,
  name,
  username,
  avatarUrl,
  tone,
  roleLabel,
  you,
  meta,
  subtitle,
  presenceOnly,
  menuLabel,
  menuItems,
  linkProfile = true,
  ...rest
}: {
  userId: string | null;
  name: string;
  username: string;
  avatarUrl: string | null;
  tone: MemberTone;
  roleLabel: string;
  you?: boolean;
  meta?: ReactNode;
  subtitle?: ReactNode;
  /** "Yalnız çevrimiçi" listesinde alt satır doğrudan durum metnidir (görülemiyorsa `@kullanıcı`). */
  presenceOnly?: boolean;
  menuLabel: string;
  menuItems: PopoverMenuItem[];
  linkProfile?: boolean;
  [data: `data-${string}`]: string | undefined;
}) {
  const { t } = useTranslation();
  const hasMenu = menuItems.some((item) => !item.hidden);
  const identity = (
    <>
      <PresenceAvatar userId={userId} src={avatarUrl} alt={linkProfile ? "" : name} size={40} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-body font-semibold text-text">{name}</span>
          <MemberRoleBadge tone={tone}>{roleLabel}</MemberRoleBadge>
          {you && <span className="shrink-0 text-caption text-text-muted">({t("groups.members.you")})</span>}
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1 text-caption text-text-muted">
          {subtitle ?? (
            <>
              {presenceOnly ? null : <span className="truncate">@{username}</span>}
              <PresenceStatusText
                userId={userId}
                fallback={presenceOnly ? `@${username}` : null}
                showDot
                className={cn("data-[presence-status=online]:text-success", presenceOnly ? "" : "before:mr-1 before:content-['·']")}
              />
            </>
          )}
        </span>
      </span>
    </>
  );
  return (
    <li className="flex min-h-16 items-center gap-3 py-2 pl-4 pr-2 md:min-h-[68px]" {...rest}>
      {linkProfile ? (
        <Link href={profileHref({ username })} className="flex min-w-0 flex-1 items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          {identity}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{identity}</div>
      )}
      {meta !== undefined && meta !== null && <span className="hidden w-36 shrink-0 truncate text-caption text-text-muted md:block lg:w-48">{meta}</span>}
      {hasMenu ? <PopoverMenu label={menuLabel} items={menuItems} triggerClassName={iconButtonClassName(false, "h-10 w-10 rounded-sm")} /> : <span aria-hidden className="w-10 shrink-0" />}
    </li>
  );
}

/** Üyeler gövdesi + `xl`+ sağ yan sütun (`--aside-w`, Hub detay düzeniyle aynı); yan sütun yoksa içerik tam genişlik. */
export function MembersLayout({ children, aside, asideLabel }: { children: ReactNode; aside?: ReactNode; asideLabel?: string }) {
  return (
    <div className={cn("min-w-0", aside && "xl:grid xl:grid-cols-[minmax(0,1fr)_var(--aside-w)] xl:items-start xl:gap-7")}>
      <div className="min-w-0 space-y-3">{children}</div>
      {aside && (
        <aside className="hidden space-y-4 xl:block" aria-label={asideLabel} data-testid="members-aside">
          {aside}
        </aside>
      )}
    </div>
  );
}

/** Yan sütun kartı: başlık + gövde. */
export function MembersAsideCard({ title, children, className, ...rest }: { title: string; children: ReactNode; className?: string; [data: `data-${string}`]: string | undefined }) {
  return (
    <section className={cn("rounded-lg card-flat p-4", className)} {...rest}>
      <h2 className="mb-3 font-display text-body font-bold text-text">{title}</h2>
      {children}
    </section>
  );
}

/** "Roller ve yetkiler" gibi tek satırlık bağlantı kartı (yan sütunda ve `xl` altında listenin altında aynı kart). */
export function MembersLinkCard({ title, subtitle, onClick, className, ...rest }: { title: string; subtitle: string; onClick: () => void; className?: string; [data: `data-${string}`]: string | undefined }) {
  return (
    <button type="button" onClick={onClick} className={cn("flex w-full items-center gap-3 rounded-lg card-flat px-4 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus", className)} {...rest}>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold text-text">{title}</span>
        <span className="block text-small text-text-secondary">{subtitle}</span>
      </span>
      <ChevronRight size={20} className="shrink-0 text-text-muted" aria-hidden />
    </button>
  );
}

export interface RolesMatrixColumn {
  key: string;
  label: string;
}

/** Roller × yetenekler tablosu (salt okunur): Ekip ve Topluluk "Roller ve yetkiler" penceresinin ortak gövdesi. */
export function RolesMatrixTable({ columns, rows, hint, note }: { columns: RolesMatrixColumn[]; rows: { key: string; label: string; allowed: Record<string, boolean> }[]; hint: string; note?: string }) {
  return (
    <div data-roles-matrix="">
      <p className="mb-3 text-small text-text-secondary">{hint}</p>
      <table className="w-full text-small">
        <thead>
          <tr className="text-caption font-semibold text-text-muted">
            <th className="pb-2 text-left font-semibold" />
            {columns.map((column) => (
              <th key={column.key} className="px-1 pb-2 text-center font-semibold">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-border-soft">
              <td className="py-2 pr-2 text-text">{row.label}</td>
              {columns.map((column) => (
                <td key={column.key} className="py-2 text-center">
                  {row.allowed[column.key] ? <Check size={16} className="mx-auto text-success" aria-label="✓" /> : <span className="text-text-muted" aria-label="–">–</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {note && <p className="mt-3 text-caption text-text-muted">{note}</p>}
    </div>
  );
}
