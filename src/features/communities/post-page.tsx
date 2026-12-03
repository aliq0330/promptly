"use client";

import { TrashIcon } from "@/components/ui/motion-icons";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "@/components/icons/arrow-left";
import { Flag } from "@/components/icons/flag";
import { Pencil } from "@/components/icons/pencil";
import { ShieldAlert } from "@/components/icons/shield-alert";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { DetailSkeleton, NotFoundBlock } from "@/components/ui/detail-skeleton";
import { useAuth } from "@/features/auth/auth-provider";
import { useToast } from "@/features/groups/use-toast";
import { ReportModal } from "@/features/moderation/report-modal";
import { communityPostReportTarget } from "./post-report";
import type { PostMenuExtra } from "@/features/prompts/post-menu-extras";
import { DetailActionBar, DetailComments } from "@/features/content/detail-parts";
import { CommentSection } from "@/features/prompts/comment-section";
import { ReactionSummary } from "@/features/reactions/reaction-summary";
import { QuotedContentCard } from "@/features/quotes/quoted-content-card";
import { PostCommentLink, PostLike, PostSave, PostShareButton, type EngageMode } from "./post-engagement";
import { CommunityPostMenu } from "./post-page-menu";
import { DeletePostDialog, EditNoteModal } from "./feed-tab";
import { useCommunity } from "./use-community";
import { fetchCommunityPostById, type CommunityPost } from "@/lib/supabase/communities";
import { can, isGroupStaff } from "@/lib/chat-groups";
import { communityHref } from "@/lib/communities";
import { formatRelativeTime, profileHref } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";

const SHARED_LABEL: Record<CommunityPost["contentType"], TranslationKey> = {
  prompt: "communities.feed.shared.prompt",
  request: "communities.feed.shared.request",
  workflow: "communities.feed.shared.workflow",
  preset: "communities.feed.shared.preset",
  skill: "communities.feed.shared.skill",
};

type Dialog = "edit" | "delete" | "moderate" | "report" | null;

/**
 * `/communities/post/local?id=<gönderi>`: BAŞVURU gönderisinin kendi sayfası. Başvurulan içeriğin NORMAL detay sayfası (Prompt/İstek/Workflow/Hazır Ayar —
 * mobil, tablet ve masaüstü yerleşimi dahil) olduğu gibi çizilir; yalnızca üstte başvuru bandı vardır ve beğeni/yorum/kaydet/istatistik/paylaş GÖNDERİNİN
 * KENDİSİNE bağlanır (`PostScope`, orijinale karışmaz; docs/history/184-*). "Orijinal içeriği aç" içeriğin kendi sayfasına geçer. Yerel (native) gönderinin sayfası içeriğin
 * kendisidir → o içeriğe yönlenir. Erişim topluluğun okuma kuralıdır (gönderiyi okuyamayan "bulunamadı" görür).
 */
export function CommunityPostPage() {
  const { t, language } = useTranslation();
  const router = useRouter();
  const params = useSearchParams();
  const postId = params.get("id");
  const hl = params.get("hl");
  const highlightCommentId = hl?.startsWith("comment:") ? hl.slice("comment:".length) : null;
  const { user, loading: authLoading } = useAuth();
  const { node: toastNode, show } = useToast();
  const [post, setPost] = useState<CommunityPost | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const community = useCommunity(post ? post.communityId : null, user?.id ?? null);

  const load = useCallback(async () => {
    if (!postId) {
      setPost(null);
      return;
    }
    try {
      setPost(await fetchCommunityPostById(postId));
      setFailed(false);
    } catch (err) {
      console.error("community post page", err);
      setFailed(true);
    }
  }, [postId]);

  useEffect(() => {
    if (authLoading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ilk yükleme
    void load();
  }, [authLoading, load]);

  // Yerel gönderinin sayfası içeriğin kendisidir.
  useEffect(() => {
    if (post?.kind === "native" && post.content) {
      const base = post.content.type === "prompt" ? "/prompts/local" : post.content.type === "request" ? "/requests/local" : post.content.type === "workflow" ? "/workflows/local" : "/presets/local";
      router.replace(`${base}?id=${post.content.data.id}`);
    }
  }, [post, router]);

  if (authLoading || (post === undefined && !failed)) return <DetailSkeleton />;
  if (failed) {
    return (
      <div className="mx-auto max-w-md space-y-3 px-4 py-16 text-center">
        <p role="alert" className="text-small text-danger">
          {t("communities.post.page.loadError")}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
          {t("common.retry")}
        </Button>
      </div>
    );
  }
  if (!post || post.kind === "native") {
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-16 text-center">
        <NotFoundBlock title={t("communities.notFound.title")} description={t("communities.post.focus.notFound")} />
        <Link href="/communities" className={buttonClassName({ size: "sm", variant: "outline" })}>
          {t("communities.join.toCommunities")}
        </Link>
      </div>
    );
  }

  const group = community.state.status === "ready" ? community.state.group : null;
  const role = community.state.status === "ready" ? (community.state.membership?.role ?? null) : null;
  const closed = Boolean(group?.closedAt);
  const mode: EngageMode = closed ? "closed" : !user || role ? "open" : "join";
  const mine = Boolean(user) && post.author?.id === user?.id;
  const canModerate = Boolean(group) && isGroupStaff(role) && can(role, "moderate_posts", group?.rolePermissions);
  const feedHref = communityHref(post.communityId, "feed");

  // Gönderi işleri, içeriğin NORMAL ⋮ menüsüne eklenir (ikinci menü yok); içeriğin kendi yönetimi (düzenle/sil) orijinalin sayfasında kalır.
  const extras: PostMenuExtra[] = [];
  if (mine) extras.push({ key: "edit-note", label: t("communities.feed.editNote"), icon: <Pencil size={16} />, group: "content", order: 25, onSelect: () => setDialog("edit") });
  if (role && !mine) extras.push({ key: "report", label: t("communities.report.menu"), icon: <Flag size={16} />, group: "safety", order: 45, onSelect: () => setDialog("report") });
  if (canModerate && !mine) extras.push({ key: "moderate", label: t("communities.feed.removeAsStaff"), icon: <ShieldAlert size={16} />, danger: true, group: "safety", order: 55, onSelect: () => setDialog("moderate") });
  if (mine) extras.push({ key: "delete", label: t("communities.feed.deleteMine"), icon: <TrashIcon size={16} />, danger: true, group: "safety", order: 65, onSelect: () => setDialog("delete") });

  const commentsDisabledReason = mode === "open" ? undefined : mode === "join" ? t("communities.post.engage.joinToComment") : t("communities.post.engage.closed");

  return (
    <div data-community-post-page={post.id}>
      {/* Alıntı sayfasıyla AYNI düzen (docs/history/512-*): başvuru şeridi (başvuran + rozet + ⋮ + not) ve HEMEN altında gönderinin eylem satırı, sonra başvurulan içeriğin YALNIZ kartı ve gönderinin yorumları. */}
      <section aria-label={t("communities.post.linked.appliedLabel")} className="border-b border-border-soft bg-surface">
        <div className="mx-auto w-full max-w-6xl px-4 py-4 sm:px-6 lg:px-10">
          <Link href={feedHref} className="inline-flex items-center gap-1.5 text-small text-text-muted hover:text-text">
            <ArrowLeft size={16} aria-hidden /> {group ? t("communities.post.page.back", { name: group.name }) : t("communities.post.page.backGeneric")}
          </Link>
          <div className="mt-3 flex items-start gap-3">
            {post.author && <Avatar src={post.author.avatarUrl} alt={post.author.displayName} size={40} />}
            <div className="min-w-0 flex-1">
              <p className="break-words text-small leading-snug text-text">
                {post.author ? (
                  <Link href={profileHref(post.author)} className="font-semibold hover:underline">
                    {post.author.displayName}
                  </Link>
                ) : (
                  <span className="font-semibold">{t("common.genericUser")}</span>
                )}{" "}
                <span className="text-text-muted">{t(SHARED_LABEL[post.contentType])}</span>
              </p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-text-muted">
                {post.kind !== "legacy" && <Badge variant="default">{t("communities.post.badge.application")}</Badge>}
                <span>{formatRelativeTime(post.createdAt, language)}</span>
              </p>
            </div>
            <CommunityPostMenu post={post} extras={extras} />
          </div>
          {post.note && (
            <p data-post-note className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-surface-soft px-4 py-3 text-body text-text">
              {post.note}
            </p>
          )}
          <div className="mt-3 border-t border-border-soft [&>div]:border-b-0">
            <DetailActionBar below={<ReactionSummary contentType="community_post" id={post.id} likeCount={post.likeCount} />} end={<PostShareButton post={post} />}>
              <PostLike post={post} mode={mode} onToast={show} size={20} />
              <PostCommentLink post={post} size={20} />
              <PostSave post={post} size={20} />
            </DetailActionBar>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl space-y-8 px-3 py-4 pb-16 sm:px-6 lg:px-8 lg:py-6">
        <QuotedContentCard source={post} goneLabel={t("communities.feed.contentGone")} />
        <div className="max-w-3xl">
          <DetailComments>
            <CommentSection target={{ communityPostId: post.id }} disabledReason={commentsDisabledReason} highlightCommentId={highlightCommentId} headless />
          </DetailComments>
        </div>
      </div>

      {dialog === "edit" && (
        <EditNoteModal
          post={post}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null);
            show(t("communities.feed.noteSavedToast"));
            await load();
          }}
        />
      )}
      {(dialog === "delete" || dialog === "moderate") && (
        <DeletePostDialog
          post={post}
          moderation={dialog === "moderate"}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            router.replace(feedHref);
          }}
        />
      )}
      {dialog === "report" && (
        <ReportModal target={communityPostReportTarget(post)} onClose={() => setDialog(null)} />
      )}
      {toastNode}
    </div>
  );
}
