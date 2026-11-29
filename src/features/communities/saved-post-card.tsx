"use client";

import { FolderMinus } from "@/components/icons/folder-minus";
import { useToast } from "@/features/groups/use-toast";
import { ApplicationCard } from "./application-card";
import { ExtrasMenu } from "@/features/prompts/extras-menu";
import { useViewerEngageMode } from "./post-engagement";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { CommunityPost } from "@/lib/supabase/communities";

/**
 * Kaydedilenler ve koleksiyon sayfalarındaki topluluk başvurusu kartı: akıştaki `ApplicationCard`'ın AYNISI (aynı altbilgi: beğeni, yorum, kaydet,
 * istatistik, paylaş). Fark yalnızca menü: yalnız viewer'ın kendi koleksiyonunda "Koleksiyondan kaldır". Etkileşim kipi, topluluk bilgisi olmadığı
 * için viewer'ın üyeliğinden türetilir (`useViewerEngageMode`).
 */
export function SavedPostCard({ post, collectionRemoval }: { post: CommunityPost; collectionRemoval?: { onRemove: () => Promise<void> } }) {
  const { t } = useTranslation();
  const { node, show } = useToast();
  const mode = useViewerEngageMode(post.communityId);
  // Normal kartlarla aynı ⋮ kabuğu (docs/history/498-*).
  const menu = collectionRemoval ? (
    <ExtrasMenu
      label={t("communities.feed.postMenu")}
      items={[
        {
          key: "remove-from-collection",
          label: t("common.removeFromCollection"),
          icon: <FolderMinus size={16} />,
          danger: true,
          group: "safety",
          order: 50,
          onSelect: () => {
            collectionRemoval.onRemove().catch((err) => {
              console.error("collectionRemoval", err);
              show(t("common.removeFailed"));
            });
          },
        },
      ]}
    />
  ) : undefined;
  return (
    <>
      <ApplicationCard post={post} mode={mode} onToast={show} menu={menu} />
      {node}
    </>
  );
}
