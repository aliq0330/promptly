"use client";

import { TrashIcon } from "@/components/ui/motion-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { LoadMoreButton } from "@/features/feed/load-more";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { Check } from "@/components/icons/check";
import { ChevronDown } from "@/components/icons/chevron-down";
import { Flag } from "@/components/icons/flag";
import { Pencil } from "@/components/icons/pencil";
import { Pin } from "@/components/icons/pin";
import { PinOff } from "@/components/icons/pin-off";
import { Plus } from "@/components/icons/plus";
import { ShieldAlert } from "@/components/icons/shield-alert";
import { SquareStack } from "@/components/icons/square-stack";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { fieldControlClassName, fieldLabelClassName } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/features/groups/confirm-dialog";
import { useAsyncAction } from "@/features/groups/use-async-action";
import { DropdownMenu, MenuItem } from "@/components/ui/dropdown-menu";
import { ExtrasMenu } from "@/features/prompts/extras-menu";
import { ReportModal } from "@/features/moderation/report-modal";
import { communityPostReportTarget } from "./post-report";
import { ShareToCommunityModal } from "./share-to-community-modal";
import { StoryTray } from "@/features/stories/story-tray";
import { CreatePostModal } from "./create-post-modal";
import { ApplicationCard } from "./application-card";
import { FeedHighlights } from "./feed-highlights";
import { useSeenTracker } from "./home-feed";
import { PostMenuExtras, type PostMenuExtra } from "@/features/prompts/post-menu-extras";
import { PromptCard } from "@/features/prompts/prompt-card";
import { RequestCard } from "@/features/requests/request-card";
import { WorkflowCard } from "@/features/workflows/workflow-card";
import { PresetCard } from "@/features/presets/preset-card";
import type { EngageMode } from "./post-engagement";
import type { CommunityTabProps } from "./community-page";
import {
  deleteCommunityPost,
  fetchCommunityPost,
  fetchCommunityPosts,
  fetchPinnedPosts,
  moderateCommunityPost,
  setCommunityPostPinned,
  updateCommunityPostNote,
  type CommunityFeedOrder,
  type CommunityPost,
} from "@/lib/supabase/communities";
import { can, isGroupStaff } from "@/lib/chat-groups";
import { canSharePost, COMMUNITY_NOTE_MAX, postPageHref } from "@/lib/communities";
import { PromptCardSkeleton } from "@/components/ui/prompt-card-skeleton";
import { CONTENT_GRID_ITEM_CLASS, ContentGrid } from "@/features/content/content-card";
import { FEED_GRID_COLUMNS, FEED_ITEM_CONTEXT_CLASS } from "./community-layout";
import { useTranslation } from "@/lib/i18n/language-provider";
import { InlineAlert } from "@/components/ui/inline-alert";
import { DialogShell } from "@/components/ui/dialog-shell";

type PostAction = { kind: "edit" | "delete" | "moderate" | "report"; post: CommunityPost };

/**
 * Topluluk akışı. İki tür gönderi vardır ve ikisinin de kendi kimliği, beğenisi ve yorumları bulunur (docs/history/178-*):
 *   - yerel (native): içerik bu toplulukta normal oluşturma ekranıyla yaratıldı;
 *   - başvuru (application, ve türü bilinmeyen eski `legacy` satırlar): var olan, yayınlanmış içerikle yapılan başvuru; isteğe bağlı not
 *     ve işaret edilen içeriğe açık bağlantı taşır.
 * Gönderi içeriğin KOPYASI değil başvurusudur; gönderinin beğeni/yorumu işaret ettiği içeriğinkine karışmaz. Üye olmayan ziyaretçi
 * (herkese açık topluluk) akışı okur; beğenmek/yorum yazmak/paylaşmak/raporlamak için üye olmak gerekir.
 * Düzenleme/silme: yazar kendi gönderisini; kaldırma/sabitleme: ilgili yetenekle (denetim kaydı düşer, yazara bildirim gider).
 */
export function FeedTab(props: CommunityTabProps) {
  const { group, role, viewerId, onToast, reload, actionsEl } = props;
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  // Posts read here count as seen too, so "N yeni" on the Topluluklar shelf goes down after a visit (docs/history/212-*).
  const tracker = useSeenTracker(Boolean(viewerId));
  const listRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState<CommunityPost[] | null>(null);
  const [posts, setPosts] = useState<CommunityPost[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [order, setOrder] = useState<CommunityFeedOrder>("new");
  const [loadError, setLoadError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [focusPost, setFocusPost] = useState<CommunityPost | null | undefined>(undefined);
  const [action, setAction] = useState<PostAction | null>(null);
  const justShared = searchParams.get("shared") === "1";
  // Bildirim / bağlantıyla gelen: `post=<gönderi kimliği>` ve isteğe bağlı `hl=comment:<yorum kimliği>`.
  const focusId = searchParams.get("post");
  const highlight = searchParams.get("hl");
  const engage: EngageMode = group.closedAt ? "closed" : viewerId === null || role ? "open" : "join";

  const canPost = canSharePost(role, group.feedPolicy, Boolean(group.closedAt));
  const canPin = can(role, "pin_posts", group.rolePermissions) && !group.closedAt;
  const canModerate = isGroupStaff(role) && can(role, "moderate_posts", group.rolePermissions);

  const load = useCallback(async () => {
    try {
      const [pins, page] = await Promise.all([fetchPinnedPosts(group.id), fetchCommunityPosts(group.id, null, order)]);
      setPinned(pins);
      setPosts(page.posts);
      setHasMore(page.hasMore);
      setLoadError(false);
    } catch (err) {
      console.error("community feed", err);
      setLoadError(true);
    }
  }, [group.id, order]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ilk yükleme
    void load();
  }, [load]);

  useEffect(() => {
    if (!focusId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- adres parametresi kalkınca odak gönderisi temizlenir
      setFocusPost(undefined);
      return;
    }
    let cancelled = false;
    fetchCommunityPost(focusId, group.id)
      .then((post) => {
        if (cancelled) return;
        // Başvurunun kendi sayfası var: bildirim/bağlantı oraya (yorum vurgusuyla) yönlenir; yerel gönderi akışta açılır.
        if (post && post.kind !== "native") {
          router.replace(postPageHref(post.id, highlight));
          return;
        }
        setFocusPost(post);
      })
      .catch((err) => {
        console.error("community focus post", err);
        if (!cancelled) setFocusPost(null);
      });
    return () => {
      cancelled = true;
    };
  }, [focusId, group.id, highlight, router]);

  async function loadMore() {
    if (!posts || posts.length === 0 || loadingMore) return;
    const last = posts[posts.length - 1];
    setLoadingMore(true);
    try {
      const page = await fetchCommunityPosts(group.id, { createdAt: last.createdAt, id: last.id, likeCount: last.likeCount }, order);
      setPosts([...posts, ...page.posts]);
      setHasMore(page.hasMore);
    } catch (err) {
      console.error("community feed (more)", err);
      onToast(t("communities.error.generic"));
    } finally {
      setLoadingMore(false);
    }
  }

  const refreshAll = useCallback(async () => {
    await load();
    await reload();
  }, [load, reload]);

  const pinAction = useAsyncAction();
  async function togglePin(post: CommunityPost) {
    const ok = await pinAction.run(async () => {
      await setCommunityPostPinned(post.id, !post.pinnedAt);
      return true;
    });
    if (ok) {
      onToast(post.pinnedAt ? t("communities.feed.unpinnedToast") : t("communities.feed.pinnedToast"));
      await load();
    }
  }

  // Every rendered post (pinned, focused, the list) is watched; re-run when the lists or the layout change.
  useEffect(() => {
    const root = listRef.current;
    if (!tracker || !root) return;
    const stops = Array.from(root.querySelectorAll<HTMLElement>("[data-community-post]")).map((element) =>
      tracker.watch(element, element.dataset.communityPost ?? ""),
    );
    return () => stops.forEach((stop) => stop());
  }, [tracker, posts, pinned, focusPost]);

  return (
    <div ref={listRef} className="space-y-5">
      {/* Topluluk hikâyeleri (docs/history/198-*): yalnız üyelere; paylaşma hakkı akışla aynı kurala bağlı. */}
      {role && <StoryTray communityId={group.id} canAdd={canPost} />}
      <FeedHighlights {...props} />
      {justShared && <p role="status" className="rounded-md bg-success-soft px-3 py-2 text-small text-text">{t("communities.feed.sharedBanner")}</p>}
      {pinAction.error && (
        <InlineAlert>
          {pinAction.error}
        </InlineAlert>
      )}

      {/* "Gönderi oluştur" simgesi sayfanın kontrol satırındaki yuvadadır (docs/history/232-*). */}
      {actionsEl &&
        createPortal(
          <>
            {canPost && (
              <Button type="button" size="sm" onClick={() => setCreateOpen(true)} data-create-post aria-label={t("communities.feed.share")}>
                <Plus size={20} aria-hidden />
                {t("communities.feed.share")}
              </Button>
            )}
            {/* Sıralama (docs/history/475-*): en yeni (varsayılan) ya da en çok beğenilen; sabitlenenler her zaman üstte kalır. */}
            <span className="ml-auto" data-feed-sort="">
              <DropdownMenu
                label={t("communities.feed.sort.aria")}
                triggerClassName="inline-flex h-9 items-center gap-2 rounded-sm border border-border bg-surface px-3 text-label font-semibold text-text shadow-xs hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                trigger={
                  <>
                    {t(order === "new" ? "communities.feed.sort.new" : "communities.feed.sort.top")}
                    <ChevronDown size={16} aria-hidden />
                  </>
                }
              >
                {(close) => (
                  <>
                    {(["new", "top"] as const).map((key) => (
                      <MenuItem
                        key={key}
                        icon={order === key ? <Check size={16} /> : <span className="inline-block h-4 w-4" />}
                        label={t(key === "new" ? "communities.feed.sort.new" : "communities.feed.sort.top")}
                        onClick={() => {
                          close();
                          if (key !== order) {
                            setPosts(null);
                            setOrder(key);
                          }
                        }}
                      />
                    ))}
                  </>
                )}
              </DropdownMenu>
            </span>
          </>,
          actionsEl,
        )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-small text-text-muted">{group.feedPolicy === "admins" ? t("communities.feed.policyStaff") : t("communities.feed.policyMembers")}</p>
        {!canPost && role && group.closedAt === null && <span className="text-caption text-text-muted">{t("communities.feed.cannotShare")}</span>}
      </div>

      {focusId && focusPost === null && (
        <p role="status" className="rounded-md bg-surface-soft px-3 py-2.5 text-small text-text-muted">
          {t("communities.post.focus.notFound")}
        </p>
      )}
      {focusPost && focusPost.kind === "native" && (
        <section aria-label={t("communities.post.focus.title")} className="space-y-2">
          <ContentGrid as="ul" columns={FEED_GRID_COLUMNS}>
            <PostItem post={focusPost} viewerId={viewerId} role={role} canPin={canPin} canModerate={canModerate} mode={engage} onToast={onToast} onPin={togglePin} onAction={setAction} onChanged={() => void refreshAll()} />
          </ContentGrid>
        </section>
      )}

      {loadError ? (
        <div className="space-y-3 rounded-lg card-flat px-6 py-10 text-center">
          <p role="alert" className="text-small text-danger">
            {t("communities.feed.loadError")}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
            {t("common.retry")}
          </Button>
        </div>
      ) : posts === null || pinned === null ? (
        <ContentGrid as="ul" columns={FEED_GRID_COLUMNS} aria-busy="true" aria-label={t("common.loadingAriaLabel")}>
          {[0, 1].map((i) => (
            <li key={i} className={CONTENT_GRID_ITEM_CLASS}>
              <PromptCardSkeleton />
            </li>
          ))}
        </ContentGrid>
      ) : pinned.length === 0 && posts.length === 0 ? (
        <EmptyState scene="community"
          icon={SquareStack}
          title={t("communities.feed.empty")}
          description={canPost ? t("communities.feed.emptyHelpMember") : t("communities.feed.emptyHelp")}
        />
      ) : (
        <>
          {pinned.length > 0 && (
            <ContentGrid as="ul" columns={FEED_GRID_COLUMNS} aria-label={t("communities.feed.pinnedAria")}>
              {pinned.filter((post) => post.id !== focusPost?.id).map((post) => (
                <PostItem key={post.id} post={post} viewerId={viewerId} role={role} canPin={canPin} canModerate={canModerate} mode={engage} onToast={onToast} onPin={togglePin} onAction={setAction} onChanged={() => void refreshAll()} />
              ))}
            </ContentGrid>
          )}
          <ContentGrid as="ul" columns={FEED_GRID_COLUMNS}>
            {posts.filter((post) => post.id !== focusPost?.id).map((post) => (
              <PostItem key={post.id} post={post} viewerId={viewerId} role={role} canPin={canPin} canModerate={canModerate} mode={engage} onToast={onToast} onPin={togglePin} onAction={setAction} onChanged={() => void refreshAll()} />
            ))}
          </ContentGrid>
          {hasMore && (
            <LoadMoreButton size="sm" wrapperClassName="flex justify-center" onLoadMore={() => void loadMore()} loading={loadingMore} />
          )}
        </>
      )}

      {createOpen && viewerId && (
        <CreatePostModal
          communityId={group.id}
          communityName={group.name}
          userId={viewerId}
          onClose={() => setCreateOpen(false)}
          onApply={() => {
            setCreateOpen(false);
            setShareOpen(true);
          }}
          onShared={async () => {
            setCreateOpen(false);
            onToast(t("communities.feed.sharedToast"));
            await refreshAll();
          }}
        />
      )}
      {shareOpen && viewerId && (
        <ShareToCommunityModal
          communityId={group.id}
          userId={viewerId}
          onClose={() => setShareOpen(false)}
          onShared={async () => {
            setShareOpen(false);
            onToast(t("communities.feed.sharedToast"));
            await refreshAll();
          }}
        />
      )}
      {action?.kind === "edit" && (
        <EditNoteModal
          post={action.post}
          onClose={() => setAction(null)}
          onSaved={async () => {
            setAction(null);
            onToast(t("communities.feed.noteSavedToast"));
            await load();
          }}
        />
      )}
      {action?.kind === "delete" && (
        <DeletePostDialog
          post={action.post}
          moderation={false}
          onClose={() => setAction(null)}
          onDone={async () => {
            setAction(null);
            onToast(t("communities.feed.deletedToast"));
            await refreshAll();
          }}
        />
      )}
      {action?.kind === "moderate" && (
        <DeletePostDialog
          post={action.post}
          moderation
          onClose={() => setAction(null)}
          onDone={async () => {
            setAction(null);
            onToast(t("communities.feed.removedToast"));
            await refreshAll();
          }}
        />
      )}
      {action?.kind === "report" && (
        <ReportModal target={communityPostReportTarget(action.post, group.name)} onClose={() => setAction(null)} />
      )}
    </div>
  );
}

function PostItem({
  post,
  viewerId,
  role,
  canPin,
  canModerate,
  mode,
  onToast,
  onPin,
  onAction,
  onChanged,
}: {
  post: CommunityPost;
  viewerId: string | null;
  role: CommunityTabProps["role"];
  canPin: boolean;
  canModerate: boolean;
  mode: EngageMode;
  onToast: (message: string) => void;
  onPin: (post: CommunityPost) => void;
  onAction: (action: PostAction) => void;
  /** İçerik kartının kendi menüsünden silme gibi akışı değiştiren işlemlerden sonra akışı yeniler. */
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const mine = Boolean(viewerId) && post.author?.id === viewerId;
  const native = post.kind === "native";

  // İçerik artık okunamıyorsa (silindi / özel yapıldı) yalnızca yazar ve yetkililer gönderi kaydını görür; diğerleri için gizlenir.
  if (!post.content && !mine && !canModerate) return null;

  // Toplulukta oluşturulan içerik: NORMAL içerik kartı. Topluluk işleri (sabitle / topluluk yöneticilerine bildir / yönetici kaldır) kartın KENDİ ⋮
  // menüsüne eklenir — ikinci bir menü ya da üst çubuk yok; yazarın kendi içeriğini silmesi de kartın menüsündeki "Sil"dir.
  if (native && post.content) {
    const c = post.content;
    const extras: PostMenuExtra[] = [];
    if (canPin) extras.push({ key: "pin", label: post.pinnedAt ? t("communities.feed.unpin") : t("communities.feed.pin"), icon: post.pinnedAt ? <PinOff size={16} /> : <Pin size={16} />, onSelect: () => onPin(post) });
    if (role && !mine) extras.push({ key: "report", label: t("communities.report.menu"), icon: <Flag size={16} />, group: "safety", order: 45, onSelect: () => onAction({ kind: "report", post }) });
    if (canModerate && !mine) extras.push({ key: "moderate", label: t("communities.feed.removeAsStaff"), icon: <ShieldAlert size={16} />, danger: true, group: "safety", order: 55, onSelect: () => onAction({ kind: "moderate", post }) });
    return (
      <li data-community-post={post.id} data-post-kind="native" className={CONTENT_GRID_ITEM_CLASS}>
        {post.pinnedAt && (
          <p className={FEED_ITEM_CONTEXT_CLASS}>
            <Pin size={12} aria-hidden /> {t("communities.announcements.pinned")}
          </p>
        )}
        <PostMenuExtras items={extras}>
          {c.type === "prompt" && <PromptCard prompt={c.data} onDeleted={onChanged} />}
          {c.type === "request" && <RequestCard request={c.data} onDeleted={onChanged} />}
          {c.type === "workflow" && <WorkflowCard workflow={c.data} />}
          {c.type === "preset" && <PresetCard preset={c.data} />}
        </PostMenuExtras>
      </li>
    );
  }

  // Başvuru / eski (legacy) gönderi: normal kart ailesinde başvuru kartı; karta tıklamak başvurunun kendi sayfasını açar.
  // Normal gönderilerin menüsüyle AYNI kabuk (`ExtrasMenu` → `ActionMenu`, docs/history/498-*): yatay üç nokta, telefonda alttan açılan kart.
  const appExtras: PostMenuExtra[] = [];
  if (mine) appExtras.push({ key: "edit-note", label: t("communities.feed.editNote"), icon: <Pencil size={16} />, group: "content", order: 20, onSelect: () => onAction({ kind: "edit", post }) });
  if (canPin) appExtras.push({ key: "pin", label: post.pinnedAt ? t("communities.feed.unpin") : t("communities.feed.pin"), icon: post.pinnedAt ? <PinOff size={16} /> : <Pin size={16} />, group: "content", order: 40, onSelect: () => onPin(post) });
  if (role && !mine) appExtras.push({ key: "report", label: t("communities.report.menu"), icon: <Flag size={16} />, tone: "danger", group: "safety", order: 40, onSelect: () => onAction({ kind: "report", post }) });
  if (canModerate && !mine) appExtras.push({ key: "moderate", label: t("communities.feed.removeAsStaff"), icon: <ShieldAlert size={16} />, danger: true, group: "safety", order: 55, onSelect: () => onAction({ kind: "moderate", post }) });
  if (mine) appExtras.push({ key: "delete", label: t("communities.feed.deleteMine"), icon: <TrashIcon size={16} />, danger: true, group: "safety", order: 60, onSelect: () => onAction({ kind: "delete", post }) });
  const menu = appExtras.length > 0 ? <ExtrasMenu items={appExtras} label={t("communities.feed.postMenu")} dataAttrs={{ "data-community-post-menu": post.id }} /> : null;
  return (
    <li data-community-post={post.id} data-post-kind={post.kind} className={CONTENT_GRID_ITEM_CLASS}>
      <ApplicationCard post={post} mode={mode} onToast={onToast} menu={menu} />
    </li>
  );
}

export function EditNoteModal({ post, onClose, onSaved }: { post: CommunityPost; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const { t } = useTranslation();
  const { busy, error, run } = useAsyncAction();
  const [note, setNote] = useState(post.note ?? "");
  async function save() {
    const ok = await run(async () => {
      await updateCommunityPostNote(post.id, note);
      return true;
    });
    if (ok) await onSaved();
  }
  return (
    <Modal onClose={busy ? () => undefined : onClose} labelledBy="edit-note-title">
      <DialogShell className="w-full max-w-sm space-y-4 rounded-lg card-flat p-5 shadow-pop">
        <h2 id="edit-note-title" className="text-body font-semibold text-text">
          {t("communities.feed.editNote")}
        </h2>
        <div>
          <label htmlFor="edit-note" className={fieldLabelClassName}>
            {t("communities.feed.noteLabel")}
          </label>
          <textarea id="edit-note" value={note} onChange={(event) => setNote(event.target.value)} rows={4} maxLength={COMMUNITY_NOTE_MAX} disabled={busy} className={`${fieldControlClassName} resize-none py-2.5`} />
        </div>
        {error && (
          <InlineAlert>
            {error}
          </InlineAlert>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="button" size="sm" onClick={() => void save()} disabled={busy}>
            {busy ? t("common.loading") : t("common.save")}
          </Button>
        </div>
      </DialogShell>
    </Modal>
  );
}

/** Gönderiyi kaldırma onayı: yazar kendi gönderisini (içerik silinmez) ya da yetkili moderasyonla (sebep + denetim kaydı + yazara bildirim). */
export function DeletePostDialog({ post, moderation, onClose, onDone }: { post: CommunityPost; moderation: boolean; onClose: () => void; onDone: () => void | Promise<void> }) {
  const { t } = useTranslation();
  const { busy, error, run } = useAsyncAction();
  const [reason, setReason] = useState("");
  async function confirm() {
    const ok = await run(async () => {
      if (moderation) await moderateCommunityPost(post.id, reason);
      else await deleteCommunityPost(post.id);
      return true;
    });
    if (ok) await onDone();
  }
  return (
    <ConfirmDialog
      id="delete-post-title"
      title={post.kind === "native" ? t("communities.post.native.deleteTitle") : moderation ? t("communities.feed.removeTitle") : t("communities.feed.deleteTitle")}
      body={post.kind === "native" ? (moderation ? t("communities.post.native.removeBody") : t("communities.post.native.deleteBody")) : moderation ? t("communities.feed.removeBody") : t("communities.feed.deleteBody")}
      confirmLabel={moderation ? t("communities.feed.removeConfirm") : t("common.delete")}
      danger
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    >
      {moderation && (
        <div>
          <label htmlFor="remove-reason" className={fieldLabelClassName}>
            {t("communities.feed.removeReason")} <span className="font-normal text-text-muted">({t("common.optional")})</span>
          </label>
          <textarea id="remove-reason" value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={300} disabled={busy} className={`${fieldControlClassName} resize-none py-2`} />
        </div>
      )}
    </ConfirmDialog>
  );
}

