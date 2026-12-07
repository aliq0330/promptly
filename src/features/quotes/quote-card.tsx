"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { ContentCard, ContentCardPost, ContentCardTitle } from "@/features/content/content-card";
import { summarizeContent } from "@/features/communities/content-summary";
import { useTranslation } from "@/lib/i18n/language-provider";
import { quoteHref } from "@/lib/quotes";
import { formatRelativeTime } from "@/lib/utils";
import type { Quote } from "@/lib/supabase/quotes";
import { QuoteCommentLink, QuoteLike } from "./quote-engagement";
import { QuoteMenu } from "./quote-menu";
import { QuotedArt, QuotedKicker, quotedTypeIcon } from "./quoted-parts";
import { CommunityGlyph } from "@/components/icons/community-glyph";
import { communityHref } from "@/lib/communities";
import { communityFactsLine, QuotedCommunityArt, QuotedCommunityJoin, QuotedCommunityKicker } from "./quoted-community";

/**
 * Alıntının akıştaki kartı (docs/history/217-*): başvuru gönderisinin kartıyla (`ApplicationCard`) AYNI aile — akış gönderisi
 * `ContentCardPost` (docs/history/477-*): alıntılanan içeriğin çıktısı/kapağı; altında tür etiketi + zaman, başlık, alıntı notu (özetin yerine); altta
 * ALINTILAYAN ve sayaçlar — sayaçlar ALINTININ kendisine aittir (alıntılanan içeriğinki değil). Karta tıklamak alıntının sayfasını açar; orijinal içeriğe oradan gidilir.
 */
export function QuoteCard({ quote: listed }: { quote: Quote }) {
  const { t, language } = useTranslation();
  const [gone, setGone] = useState(false);
  // "Notu düzenle" (docs/history/498-*): yeni not kartta anında görünür (liste yeniden yüklenmez); `undefined` = listeden gelen not.
  const [editedNote, setEditedNote] = useState<string | null | undefined>(undefined);
  if (gone) return null;
  const quote: Quote = editedNote === undefined ? listed : { ...listed, note: editedNote };

  const href = quoteHref(quote.id);
  const community = quote.community;
  const summary = quote.content ? summarizeContent(quote.content) : null;
  const skill = quote.skill;

  const counters = (
    // `contents`: the buttons stay direct items of the shared action row; the wrapper only marks them as the QUOTE's own counters.
    <div className="contents" data-quote-engagement={quote.id}>
      <QuoteLike quote={quote} />
      <QuoteCommentLink quote={quote} />
    </div>
  );
  const noteLine = quote.note && (
    <p data-quote-note className="line-clamp-3 whitespace-pre-wrap break-words font-serif text-body leading-[1.45] text-text-secondary">
      {quote.note}
    </p>
  );

  // Topluluk alıntısı (docs/history/537-*): kapak + ad + "Herkese açık · N üye" + açıklama + tek üyelik düğmesi; not kartın üstünde.
  if (community) {
    return (
      <ContentCard variant="visual" href={href}>
        <ContentCardPost
          author={quote.author}
          meta={`${t("quotes.card.quoted")} · ${formatRelativeTime(quote.createdAt, language)}`}
          time={formatRelativeTime(quote.createdAt, language)}
          typeIcon={CommunityGlyph}
          badges={<QuotedCommunityKicker />}
          menu={<QuoteMenu quote={quote} onDeleted={() => setGone(true)} onNoteChange={setEditedNote} />}
          art={<QuotedCommunityArt card={community} />}
          title={<ContentCardTitle href={communityHref(community.id)} title={community.name} description={community.description || undefined} />}
          footer={counters}
        >
          <p className="text-small font-semibold text-text-secondary" data-quote-community-facts="">
            {communityFactsLine(t, community)}
          </p>
          {noteLine}
          {!community.closedAt && <QuotedCommunityJoin card={community} className="relative z-20 pt-1 focus-within:z-30 [&>div]:items-start" />}
        </ContentCardPost>
      </ContentCard>
    );
  }

  return (
    <ContentCard variant="visual" href={href}>
      <ContentCardPost
        author={quote.author}
        meta={`${t("quotes.card.quoted")} · ${formatRelativeTime(quote.createdAt, language)}`}
        time={formatRelativeTime(quote.createdAt, language)}
        typeIcon={quotedTypeIcon(quote, summary)}
        status={<Badge variant="default">{t("quotes.badge")}</Badge>}
        badges={<QuotedKicker source={quote} summary={summary} />}
        menu={<QuoteMenu quote={quote} onDeleted={() => setGone(true)} onNoteChange={setEditedNote} />}
        art={<QuotedArt source={quote} summary={summary} />}
        title={summary ? <ContentCardTitle href={href} title={summary.title} /> : skill ? <ContentCardTitle href={href} title={skill.title} /> : null}
        footer={counters}
      >
        {noteLine}
      </ContentCardPost>
    </ContentCard>
  );
}
