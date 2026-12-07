"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePageTitle } from "@/components/layout/page-title";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw } from "@/components/icons/refresh-cw";
import { UserCog } from "@/components/icons/user-cog";
import { MessagesGlyph } from "@/components/icons/messages-glyph";
import { BellGlyph } from "@/components/icons/bell-glyph";
import { Flag } from "@/components/icons/flag";
import { Link2 } from "@/components/icons/link-2";
import { LogOut } from "@/components/icons/log-out";
import { UserPlus } from "@/components/icons/user-plus";
import { Info } from "@/components/icons/info";
import { DropdownMenu, MenuItem } from "@/components/ui/dropdown-menu";
import { useReport } from "@/features/moderation/report-provider";
import { absoluteUrl, cn, formatCount } from "@/lib/utils";
import { useMediaQuery } from "@/lib/use-media-query";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { HUB_BAND_MENU_BUTTON_CLASS, HUB_BAND_MENU_BUTTON_LG_CLASS, HUB_PAGE_CLASS, HUB_PHONE_TABS_CLASS, HubDetailBand, HubDetailLayout } from "@/features/hub/hub-kit";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { DetailSkeleton, NotFoundBlock } from "@/components/ui/detail-skeleton";
import { useAuth } from "@/features/auth/auth-provider";
import { useRealMessages } from "@/features/messages/real-messages-provider";
import { GroupAvatar } from "@/features/groups/group-avatar";
import { RoleBadge } from "@/features/groups/role-badge";
import { useToast } from "@/features/groups/use-toast";
import { CommunityGate } from "./community-gate";
import { CommunityReadingColumn } from "./community-layout";
import { CommunityJoinButton, type JoinState } from "./community-join-button";
import { VisibilityLabel } from "./visibility-label";
import { FeedTab } from "./feed-tab";
import { MembersTab } from "./members-tab";
import { EventsTab } from "./events-tab";
import { AboutTab } from "./about-tab";
import { ManageTab } from "./manage-tab";
import { useCommunity } from "./use-community";
import { CommunityAside, CommunityMembersAside } from "./community-aside";
import { CommunityStrip } from "./community-strip";
import { OnlineCountText } from "@/features/presence/presence-ui";
import { useCommunityPresenceCount } from "@/features/presence/community-presence";
import { CommunityCover } from "./community-cover";
import { QuoteGlyph } from "@/components/icons/quote-glyph";
import { Send } from "@/components/icons/send";
import { MemberInviteDialog } from "./member-invite-dialog";
import { CommunityQuoteDialog } from "./community-quote-dialog";
import { ShareModal } from "@/features/prompts/share-modal";
import { Eyebrow } from "@/features/content/detail-parts";
import { accessibleTabs, communityChatHref, communityHref, communityTopicLabelKey, resolveCommunityView, type CommunityTab } from "@/lib/communities";
import { can, canInviteMembers, leaveOutcome } from "@/lib/chat-groups";
import { membersSections } from "@/lib/communities";
import { LeaveCommunityDialog } from "@/features/groups/leave-community-dialog";
import { memberCountText } from "@/lib/group-labels";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { ChatGroup, GroupRole } from "@/types";
import type { MyCommunityMembership } from "@/lib/supabase/communities";

/** Sekme bileşenlerine verilen ortak bağlam. `role` null = üye olmayan (herkese açık toplulukta salt-okunur) ziyaretçi. */
export interface CommunityTabProps {
  group: ChatGroup;
  role: GroupRole | null;
  /** Oturum açmamış ziyaretçide null (yalnız herkese açık topluluğun salt-okunur içeriği). */
  viewerId: string | null;
  membership: MyCommunityMembership | null;
  reload: () => Promise<void>;
  onToast: (message: string) => void;
  goTab: (tab: CommunityTab, section?: string) => void;
  /** Adresteki `section` (Üyeler: list|requests|invites · Yönet: stats|settings|…); geçersizse sekme ilk bölümünü açar. */
  section: string | null;
  /** Kontrol satırındaki eylem yuvası (docs/history/232-*): Akış, "+" simgesini buraya portal eder; diğer sekmeler kullanmaz. */
  actionsEl: HTMLElement | null;
}

/**
 * `/communities/local?id=…&tab=…`: topluluk ana sayfası (topluluğun MERKEZİ; sohbet ayrı çalışma alanıdır ve başlıktaki "Sohbeti aç" ile açılır).
 * Oturum açmamış ziyaretçi herkese açık toplulukta salt-okunur görür (katıl → giriş diyaloğu); kapalı/tamamen kapalı topluluğun içeriği
 * ziyaretçiye de kapalıdır (docs/history/177-*). Sekmeler: Akış (ilk açılış) · Etkinlikler · Üyeler (liste + yetkiliye istekler/davetler) ·
 * Hakkında ve kurallar · Yönet (yalnız yetkililere). Her sekmenin erişimi `accessibleTabs`'tan gelir ve veritabanındaki RLS ile aynıdır: üye olmayan kapalı
 * topluluğun içeriğini göremez (yalnız davet/başvuru "geçidi" görünür), sohbet ve üye listesi üyelik gerektirir.
 */
export function CommunityPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <CommunityPageInner />
    </Suspense>
  );
}

function CommunityPageInner() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const { user, loading: authLoading } = useAuth();
  const { conversations, refresh } = useRealMessages();
  const { node: toastNode, show } = useToast();
  const { state, reload } = useCommunity(authLoading ? null : id, user?.id ?? null);
  const [actionsEl, setActionsEl] = useState<HTMLElement | null>(null);
  // Telefonda bant etiket satırı yok (görünürlük alt satırdadır); aynı metin iki kez DOM'a girmesin diye JS ile ayrılır.
  const phone = useMediaQuery("(max-width: 767.98px)");

  const role = state.status === "ready" ? (state.membership?.role ?? null) : null;
  const group = state.status === "ready" ? state.group : null;
  usePageTitle(group?.name);
  const allowed = useMemo(() => (group ? accessibleTabs({ role, visibility: group.visibility, perms: group.rolePermissions }) : []), [group, role]);
  const { view, toChat } = resolveCommunityView(searchParams.get("tab"), searchParams.get("section"), allowed);
  const tab = view?.tab ?? null;
  const unread = conversations.find((c) => c.id === id)?.unreadCount ?? 0;
  const onlineCount = useCommunityPresenceCount(id);
  const { openReport } = useReport();
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  // Topluluğu akışta paylaş / kişilere gönder (docs/history/537-*): iki ayrı pencere, ikisi de yalnız ⋮ menüsünden açılır.
  const [shareDialog, setShareDialog] = useState<"feed" | "people" | null>(null);

  function goTab(next: CommunityTab, section?: string) {
    if (id) router.replace(communityHref(id, next, section));
  }

  // Eski `tab=chat` bağlantısı: sohbet ayrı çalışma alanıdır, sekme yoktur.
  useEffect(() => {
    if (toChat && id) router.replace(communityChatHref(id));
  }, [toChat, id, router]);

  if (!id) return <NotFoundBlock title={t("communities.notFound.title")} description={t("communities.notFound.body")} />;
  if (authLoading || state.status === "loading") return <DetailSkeleton />;
  if (state.status === "notfound") {
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-16 text-center">
        <NotFoundBlock title={t("communities.notFound.title")} description={t("communities.notFound.body")} />
        <Link href="/communities" className={buttonClassName({ size: "sm", variant: "outline" })}>
          {t("communities.join.toCommunities")}
        </Link>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="mx-auto max-w-md space-y-3 px-4 py-16 text-center">
        <p role="alert" className="text-small text-danger">
          {t("communities.page.loadError")}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>
          <RefreshCw size={16} /> {t("common.retry")}
        </Button>
      </div>
    );
  }

  const ready = state;
  const tabLabels: Record<CommunityTab, string> = {
    feed: t("communities.detail.tab.feed"),
    events: t("communities.detail.tab.events"),
    members: t("communities.detail.tab.members"),
    about: t("communities.detail.tab.about"),
    manage: t("communities.detail.tab.manage"),
  };
  // Bekleyen istek sayısı, istekleri yönetebilenin "Üyeler" sekmesinde görünür (isteklerin bulunduğu yer burasıdır).
  const pendingForMe = role && can(role, "manage_requests", ready.group.rolePermissions) ? ready.group.pendingRequestCount : 0;
  const tabs: TabItem<CommunityTab>[] = allowed.map((key) => ({
    key,
    label: tabLabels[key],
    count: key === "members" && pendingForMe > 0 ? pendingForMe : undefined,
  }));

  // Üyelik düğmesi sonuçlandı: sayfayı ve Mesajlar listesini yeniler. Tamamen kapalı topluluktan ayrılan kişi artık satırı okuyamaz → listeye döner.
  async function membershipChanged(next: JoinState) {
    void refresh();
    if (next === "none" && ready.group.visibility === "private") {
      router.replace("/teams");
      return;
    }
    await reload();
  }

  const joinState: JoinState = role ? "member" : ready.gate.invitationId ? "invited" : ready.gate.requestId ? "requested" : "none";

  const common: CommunityTabProps = { group: ready.group, role, viewerId: user?.id ?? null, membership: ready.membership, reload, onToast: show, goTab, section: view?.section ?? null, actionsEl };
  const g = ready.group;

  const categoryLabel = t(communityTopicLabelKey(g));

  const joinButton = (
    <CommunityJoinButton
      target={{ id: g.id, name: g.name, visibility: g.visibility, rulesRequired: g.rulesRequired, memberCount: g.memberCount, memberLimit: g.memberLimit, closed: Boolean(g.closedAt) }}
      status={joinState}
      role={role}
      rules={g.rules}
      onChange={(next) => void membershipChanged(next)}
      onToast={show}
      size="lg"
      phoneFill
    />
  );

  const body = (
    // Hub düzeni (docs/history/379-*): bant (kapak · etiketler · başlık · üyeler · eylemler) → altı çizgili sekmeler → içerik + sağ "Hakkında" sütunu.
    <div className={HUB_PAGE_CLASS}>
      <HubDetailBand
        data-testid="community-header"
        backdrop={<CommunityCover coverUrl={g.coverUrl} coverColor={g.coverColor} avatarUrl={g.avatarUrl} className="h-full sm:h-full" />}
        artSize="lg"
        art={
          <>
            <CommunityCover coverUrl={g.coverUrl} coverColor={g.coverColor} avatarUrl={g.avatarUrl} className="absolute inset-0 h-full sm:h-full" />
            <span className="absolute inset-0 grid place-items-center">
              <GroupAvatar name={g.name} avatarUrl={g.avatarUrl} size={56} className="[&>span:first-child]:rounded-lg" />
            </span>
          </>
        }
        kicker={
          phone ? undefined : (
            <>
              <Eyebrow tone="primary">
                <>{t("groups.page.eyebrow")} · <span>{categoryLabel}</span></>
              </Eyebrow>
              <VisibilityLabel visibility={g.visibility} />
              {role && <RoleBadge role={role} />}
              {g.closedAt && <Badge variant="warning">{t("communities.closedBadge")}</Badge>}
              {g.origin === "legacy_group" && <Badge variant="outline">{t("communities.detail.legacyBadge")}</Badge>}
            </>
          )
        }
        title={<h1>{g.name}</h1>}
        menu={
          // Topluluğun ⋮ menüsü (Space ve Ekip bandıyla aynı yer): bağlantı, bildirim tercihi (üye), şikâyet (sahibi hariç).
          <span data-community-menu="">
            <DropdownMenu label={t("communities.menu.label")} triggerClassName={cn(HUB_BAND_MENU_BUTTON_CLASS, HUB_BAND_MENU_BUTTON_LG_CLASS)}>
              {(close) => (
                <>
                  {user && g.visibility !== "private" && (
                    <>
                      <MenuItem
                        icon={<QuoteGlyph size={16} />}
                        label={t("quotes.community.menuShare")}
                        testId="community-share-feed"
                        highlight
                        onClick={() => {
                          close();
                          setShareDialog("feed");
                        }}
                      />
                      <MenuItem
                        icon={<Send size={16} />}
                        label={t("quotes.community.menuSend")}
                        testId="community-share-people"
                        onClick={() => {
                          close();
                          setShareDialog("people");
                        }}
                      />
                    </>
                  )}
                  <MenuItem
                    icon={<Link2 size={16} />}
                    label={t("common.copyLink")}
                    onClick={() => {
                      close();
                      void navigator.clipboard?.writeText(absoluteUrl(communityHref(g.id))).then(() => show(t("common.copied")), () => undefined);
                    }}
                  />
                  {role && membersSections(role, g.rolePermissions).includes("invites") && (
                    <MenuItem
                      icon={<UserPlus size={16} />}
                      label={t("tm.invite.title")}
                      onClick={() => {
                        close();
                        goTab("members", "invites");
                      }}
                    />
                  )}
                  {role && !membersSections(role, g.rolePermissions).includes("invites") && canInviteMembers(role, g.visibility, g.closedAt, g.rolePermissions) && (
                    // Sıradan üye (docs/history/514-*): davet sayfası yetkililere özeldir, üye kullanıcı adıyla küçük pencereden davet eder.
                    <MenuItem
                      icon={<UserPlus size={16} />}
                      label={t("communities.memberInvite.title")}
                      onClick={() => {
                        close();
                        setInviteOpen(true);
                      }}
                    />
                  )}
                  {role && (
                    <MenuItem
                      icon={<BellGlyph size={16} />}
                      label={t("communities.menu.preferences")}
                      onClick={() => {
                        close();
                        goTab("about", "prefs");
                      }}
                    />
                  )}
                  {role && (
                    <MenuItem
                      icon={<Info size={16} />}
                      label={t("groups.chat.info")}
                      onClick={() => {
                        close();
                        // Ekip bandındaki "Ekip bilgisi" ile AYNI yüzey: sohbetteki Topluluk bilgisi paneli (docs/history/489-*).
                        router.push(`/messages/local?id=${g.id}&panel=about`);
                      }}
                    />
                  )}
                  {user && role !== "owner" && (
                    <MenuItem
                      icon={<Flag size={16} />}
                      label={t("communities.about.reportCommunity")}
                      danger
                      onClick={() => {
                        close();
                        openReport({ type: "community", id: g.id, title: g.name });
                      }}
                    />
                  )}
                  {role && (
                    <MenuItem
                      icon={<LogOut size={16} />}
                      label={t("groups.about.leave")}
                      danger
                      onClick={() => {
                        close();
                        // Sahip başka üye varken ayrılamaz: açıklama ve devir yolu Hakkında sekmesindedir.
                        if (leaveOutcome(role, g.memberCount) === "must_transfer") goTab("about");
                        else setLeaveOpen(true);
                      }}
                    />
                  )}
                </>
              )}
            </DropdownMenu>
          </span>
        }
        byline={
          // Telefonda görünürlük ve «Kapatıldı» alt satırdadır (etiket satırı yalnız `md+`); mockup: «Herkese açık · 12,4 B üye · 38 çevrimiçi».
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            {phone && (
              <span className="inline-flex items-center gap-1.5">
                <VisibilityLabel visibility={g.visibility} className="inline-flex items-center gap-1" />
                {g.closedAt && <Badge variant="warning">{t("communities.closedBadge")}</Badge>}
                <span aria-hidden>·</span>
              </span>
            )}
            <span>{memberCountText(t, g.memberCount)}</span>
            <OnlineCountText count={onlineCount} className="before:content-['·']" />
            {g.postCount > 0 && !phone && <span className="before:mr-1.5 before:content-['·']">{t("communities.aside.postCount", { count: formatCount(g.postCount) })}</span>}
          </span>
        }
        description={g.description ? <span data-community-description>{g.description}</span> : undefined}
        actions={
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2" data-community-actions="">
            {role && (
              <Link href={communityChatHref(g.id)} data-open-chat className={buttonClassName({ size: "lg", className: "max-md:flex-1 max-md:justify-center" })}>
                <MessagesGlyph size={20} aria-hidden /> {t("communities.detail.openChat")}
                {unread > 0 && <span className="ml-1 rounded-sm bg-primary-foreground px-1.5 text-caption text-primary-text">{unread}</span>}
              </Link>
            )}
            {joinButton}
            {pendingForMe > 0 && (
              <Link
                href={communityHref(g.id, "members", "requests")}
                data-pending-requests
                aria-label={t("communities.detail.pendingRequests", { count: pendingForMe })}
                className={buttonClassName({ variant: "secondary" })}
              >
                <UserCog size={16} aria-hidden />
                <span className="sm:hidden" aria-hidden>{t("communities.detail.pendingShort", { count: pendingForMe })}</span>
                <span className="hidden sm:inline" aria-hidden>{t("communities.detail.pendingRequests", { count: pendingForMe })}</span>
              </Link>
            )}
          </div>
        }
      />

      <div className="mt-4 space-y-4 max-md:mt-0 sm:mt-5 max-md:[&>*:first-child]:mt-0">
        {!tab ? (
          <CommunityGate group={g} gate={ready.gate} onChanged={reload} onToast={show} />
        ) : (
          <>
            <Tabs items={tabs} active={tab} onChange={goTab} ariaLabel={t("communities.detail.tabsAria")} className={HUB_PHONE_TABS_CLASS} />
            {!role && <CommunityGate group={g} gate={ready.gate} onChanged={reload} onToast={show} compact />}
            <HubDetailLayout
              aside={
                tab === "feed" || tab === "events" ? (
                  <CommunityAside group={g} isMember={Boolean(role)} onReadRules={() => goTab("about")} />
                ) : tab === "members" && role && (!common.section || common.section === "list") ? (
                  <CommunityMembersAside group={g} role={role} onToast={show} />
                ) : undefined
              }
              asideLabel={t("communities.aside.pageLabel")}
            >
              {/* Odalar ve etkinlik şeridi (docs/history/475-*): yalnız Akış'ta, sekmelerin hemen altında (yan sütun şeritle aynı hizadan başlar). */}
              {tab === "feed" && <CommunityStrip group={g} role={role} viewerId={user?.id ?? null} goTab={goTab} />}
              {/* Sekmenin kendi eylem yuvası (Akış'ta "Gönderi oluştur" + sıralama menüsü buraya portal edilir). */}
              <div ref={setActionsEl} className="flex items-center justify-between gap-1.5 empty:hidden" data-community-actions-slot />
              <div role="tabpanel" aria-label={tabLabels[tab]}>
                {tab === "feed" && <FeedTab {...common} />}
                {tab !== "feed" && (
                  <CommunityReadingColumn className={tab === "manage" || tab === "about" ? "max-w-4xl" : tab === "members" ? "max-w-none" : undefined}>
                    {tab === "members" && role && <MembersTab {...common} />}
                    {tab === "events" && <EventsTab {...common} />}
                    {tab === "about" && <AboutTab {...common} />}
                    {tab === "manage" && role && <ManageTab {...common} />}
                  </CommunityReadingColumn>
                )}
              </div>
            </HubDetailLayout>
          </>
        )}
        {leaveOpen && role && (
          <LeaveCommunityDialog
            groupId={g.id}
            name={g.name}
            role={role}
            memberCount={g.memberCount}
            onLeft={() => {
              setLeaveOpen(false);
              void membershipChanged("none");
            }}
            onClose={() => setLeaveOpen(false)}
          />
        )}
        {inviteOpen && role && <MemberInviteDialog group={g} onClose={() => setInviteOpen(false)} onToast={show} />}
        {shareDialog === "feed" && <CommunityQuoteDialog card={g} onClose={() => setShareDialog(null)} />}
        {shareDialog === "people" && <ShareModal target={{ contentType: "community", community: g }} onClose={() => setShareDialog(null)} />}
        {toastNode}
      </div>
    </div>
  );
  return body;
}
