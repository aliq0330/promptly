"use client";

import { useState } from "react";
import { ShareGlyph } from "@/components/icons/share-glyph";
import { absoluteUrl } from "@/lib/utils";
import { shareLinkForHref } from "@/lib/share-link";
import { contentActionClassName } from "@/features/content/action-styles";
import { useTranslation } from "@/lib/i18n/language-provider";

/**
 * The actual native-share/clipboard mechanics, pulled out of `ShareButton`
 * so both it (still used as-is for profile sharing, CLAUDE.md Bölüm 9.52)
 * and `ShareModal`'s "Diğer uygulamalarla paylaş" option call the exact
 * same, un-rewritten logic — the Unified Share System task's own rule was
 * "aynı native share sistemini de yeniden yazma", so this function is a
 * pure extraction, not a reimplementation.
 */
export async function shareOrCopyLink(
  url: string,
  title: string,
  options?: { direct?: boolean },
): Promise<"shared" | "cancelled" | "copied" | "unavailable"> {
  if (canUseNativeShare()) return nativeShareLink(url, title, options);
  return (await copyShareLink(url, options)) ? "copied" : "unavailable";
}

/**
 * Public prompts/requests/workflows/presets/profiles are shared through their static share page so the link unfurls with a real title/description; any other href is used as-is.
 * `direct`: private (community) content has no static share page — the link goes to the real page, which only people who can read it can open.
 */
export function shareableUrl(url: string, direct?: boolean): string {
  return absoluteUrl(direct ? url : shareLinkForHref(url));
}

/** Paylaş penceresinin "Bağlantıyı kopyala" eylemi (docs/history/480-*): her zaman panoya kopyalar (sistem paylaşım sayfası ayrı eylemdir). */
export async function copyShareLink(url: string, options?: { direct?: boolean }): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(shareableUrl(url, options?.direct));
    return true;
  } catch {
    return false;
  }
}

/** Tarayıcı/cihaz sistem paylaşım sayfasını (Web Share API) destekliyor mu — telefonlarda genellikle evet, masaüstünde çoğunlukla hayır. */
export function canUseNativeShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

/** Sistem paylaşım sayfasını açar; kullanıcı vazgeçerse "cancelled". */
export async function nativeShareLink(url: string, title: string, options?: { direct?: boolean }): Promise<"shared" | "cancelled"> {
  try {
    await navigator.share({ title, url: shareableUrl(url, options?.direct) });
    return "shared";
  } catch {
    // user cancelled the native share sheet
    return "cancelled";
  }
}

/**
 * The only fully working social action on the card — uses the real Web
 * Share API (or clipboard as fallback), unlike like/save which would need
 * a backend to persist (see CLAUDE.md section 14, not built yet). Since
 * Bölüm 9.52 this is used ONLY for sharing a user's own profile
 * (`profile-actions.tsx`) — every prompt/generator/request card and detail
 * page instead opens `ShareModal` (`ShareTriggerButton`), which calls
 * `shareOrCopyLink` above for its own "Diğer uygulamalarla paylaş" option.
 */
export function ShareButton({
  url,
  title,
  label,
  className,
}: {
  url: string;
  title: string;
  /** Optional visible text next to the icon (used by the profile action row's pill button). */
  label?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  async function handleShare(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    const result = await shareOrCopyLink(url, title);
    if (result === "copied") {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  }

  return (
    <button
      type="button"
      onClick={handleShare}
      aria-label={t("common.share")}
      title={copied ? t("common.linkCopied") : t("common.share")}
      className={contentActionClassName(copied, className)}
    >
      <ShareGlyph size={16} />
      {label && <span>{copied ? t("common.copied") : label}</span>}
    </button>
  );
}
