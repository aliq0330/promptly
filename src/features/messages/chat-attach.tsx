"use client";

import { useEffect, useRef, useState } from "react";
import type { IconComponent } from "@/components/icons/icon";
import { FileDown } from "@/components/icons/file-down";
import { ImagePlus } from "@/components/icons/image-plus";
import { Search } from "@/components/icons/search";
import { SlidersHorizontal } from "@/components/icons/sliders-horizontal";
import { Sparkles } from "@/components/icons/sparkles";
import { SquareTerminal } from "@/components/icons/square-terminal";
import { Workflow } from "@/components/icons/workflow";
import { X } from "@/components/icons/x";
import { Button } from "@/components/ui/button";
import { OptionRowGroup } from "@/components/ui/option-group";
import { ContentRowKicker, ContentThumb } from "@/features/content/content-row";
import { usePickerCards } from "@/features/content/use-picker-cards";
import { attachmentKey } from "@/lib/supabase/comment-attachments";
import { fieldControlClassName } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { LoadMore } from "@/features/feed/load-more";
import { useGrowingList } from "@/features/content/use-growing-list";
import { useShareableContent } from "@/features/communities/use-shareable-content";
import { fetchOwnShareableSkillsWindow } from "@/lib/supabase/skills";
import { GraduationCap } from "@/components/icons/graduation-cap";
import type { CommunityPostType } from "@/lib/supabase/communities";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { DialogShell } from "@/components/ui/dialog-shell";
import { iconButtonClassName } from "@/components/ui/icon-button";

/** Sohbette kütüphaneden paylaşılabilen türler (docs/history/268-*): "Var olan içeriği paylaş" (`ShareExistingModal`) ile aynı beş tür ve aynı sorgu. */
/** Sohbette paylaşılabilen türler: topluluk türleri + Skill (docs/history/396-*; Skill topluluğa duyurulmaz ama mesajla paylaşılır). */
export type ChatLibraryType = CommunityPostType | "skill";
export interface ChatShareable {
  id: string;
  type: ChatLibraryType;
  title: string;
}

export const LIBRARY_TYPES: { type: CommunityPostType; icon: IconComponent }[] = [
  { type: "prompt", icon: SquareTerminal },
  { type: "request", icon: Sparkles },
  { type: "workflow", icon: Workflow },
  { type: "preset", icon: SlidersHorizontal },
];

/** Sohbet seçicisinin türleri: yorum eki gibi topluluk dışı yerler `LIBRARY_TYPES`'ı kullanır (Skill yorum eki değildir). */
export const CHAT_LIBRARY_TYPES: { type: ChatLibraryType; icon: IconComponent }[] = [...LIBRARY_TYPES, { type: "skill", icon: GraduationCap }];

/** Seçici listesi: Skill kendi sorgusundan, diğer türler topluluk paylaşımıyla AYNI kaynaktan (`useShareableContent`). */
export function useChatShareable(userId: string, type: ChatLibraryType) {
  const communityType: CommunityPostType = type === "skill" ? "prompt" : type;
  const community = useShareableContent(userId, communityType);
  const [skillSearch, setSkillSearch] = useState("");
  const skillList = useGrowingList(`${userId}|skill|${skillSearch.trim()}`, (limit) => fetchOwnShareableSkillsWindow(userId, { search: skillSearch.trim(), limit }), 30);
  return type === "skill" ? { search: skillSearch, setSearch: setSkillSearch, list: skillList } : community;
}

/**
 * Composer'ın "+" düğmesinin yazma çubuğunun ÜSTÜNDE açtığı ızgara (docs/history/506-*, "yüzen çubuk"; alt sayfa kalktı): fotoğraf · GIF · prompt içe aktar,
 * altında kütüphaneden paylaş (tür seçilince seçici açılır). Pencere DEĞİL satır içi bir paneldir — sohbet listesi kısalır, çubuk yerinde kalır.
 * `onGif` / `onImport` / `onPickType` yoksa ilgili kutu çizilmez (ilk mesaj ekranı yalnız fotoğraf + GIF sunar). Esc ve panel dışına dokunmak kapatır.
 */
export function ChatAttachPanel({
  onClose,
  onPhoto,
  onGif,
  onImport,
  onPickType,
}: {
  onClose: () => void;
  onPhoto: () => void;
  onGif?: () => void;
  onImport?: () => void;
  onPickType?: (type: ChatLibraryType) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Element | null;
      // "+" düğmesi kendi açıp kapatmasını yapar; panelin içi ve çubuk sayılmaz.
      if (!target || ref.current?.contains(target) || target.closest("[data-composer-plus]")) return;
      onClose();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [onClose]);

  const tileClass =
    "flex w-full flex-col items-center gap-1.5 rounded-md px-0.5 py-1 text-caption font-medium text-text transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
  const boxBase = "flex h-12 w-12 items-center justify-center rounded-md";
  return (
    <div
      ref={ref}
      data-chat-attach
      role="group"
      aria-label={t("messages.attach.title")}
      className="mb-2 flex flex-col gap-1 rounded-xl card-flat p-2.5 animate-fade-in"
    >
      <ul className="grid grid-cols-5 gap-1">
        <li>
          <button type="button" onClick={onPhoto} data-attach-photo aria-label={t("messages.attach.photo")} title={t("messages.attach.photoHint")} className={tileClass}>
            <span className={cn(boxBase, "border border-border-soft bg-background text-text")}>
              <ImagePlus size={24} aria-hidden />
            </span>
            {t("messages.attach.photoTile")}
          </button>
        </li>
        {onGif && (
          <li>
            <button type="button" onClick={onGif} data-attach-gif aria-label={t("messages.attach.gif")} title={t("messages.attach.gifHint")} className={tileClass}>
              <span className={cn(boxBase, "border border-border-soft bg-background text-text")}>
                <span aria-hidden className="rounded-xs border-[1.75px] border-current px-[3px] py-[2px] text-caption font-semibold leading-none">
                  {t("gif.badge")}
                </span>
              </span>
              {t("messages.attach.gif")}
            </button>
          </li>
        )}
        {onImport && (
          <li>
            <button type="button" onClick={onImport} data-attach-import aria-label={t("messages.attach.import")} title={t("messages.attach.importHint")} className={tileClass}>
              <span className={cn(boxBase, "border border-border-soft bg-background text-text")}>
                <FileDown size={24} aria-hidden />
              </span>
              {t("messages.attach.importTile")}
            </button>
          </li>
        )}
      </ul>
      {onPickType && (
        <>
          <p className="px-1 pt-1.5 text-small font-semibold text-text-muted">{t("messages.library.title")}</p>
          <ul className="grid grid-cols-5 gap-1">
            {CHAT_LIBRARY_TYPES.map(({ type, icon: Icon }) => (
              <li key={type}>
                <button type="button" onClick={() => onPickType(type)} data-attach-library={type} className={tileClass}>
                  <span className={cn(boxBase, "bg-primary-soft text-primary-text")}>
                    <Icon size={24} aria-hidden />
                  </span>
                  {t(`communities.feed.type.${type}`)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * Kütüphaneden paylaş: tür sekmeleri + başlık araması + tek seçim; "Ekle" seçileni mesaja ekler (not yazılıp gönderilir). Liste, "Var olan içeriği paylaş"
 * ile AYNI kaynaktan gelir (`useShareableContent`): kendi yayında + herkese açık içerikler (alıcının okuyamayacağı özel içerik listelenmez).
 */
export function ChatLibraryPicker({
  userId,
  initialType,
  onPick,
  onClose,
}: {
  userId: string;
  initialType: ChatLibraryType;
  onPick: (item: ChatShareable) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [type, setType] = useState<ChatLibraryType>(initialType);
  const { search, setSearch, list } = useChatShareable(userId, type);
  const items = list.items;
  const loadError = list.failed && items !== null && items.length === 0;
  const [selected, setSelected] = useState<ChatShareable | null>(null);
  const cards = usePickerCards(items ? items.map((item) => ({ type, id: item.id, title: item.title })) : null);

  function changeType(next: ChatLibraryType) {
    setType(next);
    setSelected(null);
    setSearch("");
  }

  return (
    <Modal onClose={onClose} labelledBy="chat-library-title">
      <DialogShell data-chat-library className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-lg card-flat shadow-pop">
        <div className="flex shrink-0 items-center justify-between gap-2 px-5 pb-1 pt-4">
          <h2 id="chat-library-title" className="font-display text-h3 font-bold text-text">
            {t("messages.library.title")}
          </h2>
          <button type="button" onClick={onClose} aria-label={t("common.close")} className={iconButtonClassName(false, "h-9 w-9")}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="shrink-0 px-5 pb-1 pt-2">
          <Tabs variant="segmented" ariaLabel={t("communities.feed.typeAria")} active={type} onChange={changeType} items={CHAT_LIBRARY_TYPES.map(({ type: value }) => ({ key: value, label: t(`communities.feed.type.${value}`) }))} />
        </div>
        <div className="shrink-0 px-5 pb-2 pt-2">
          <label className="relative block">
            <span className="sr-only">{t("communities.feed.pickSearch")}</span>
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("communities.feed.pickSearch")}
              className={cn(fieldControlClassName, "h-11 pl-10")}
            />
          </label>
          <p className="mt-2 text-caption text-text-muted">{t("messages.library.help")}</p>
        </div>
        <div className="min-h-[8rem] flex-1 overflow-y-auto px-2 pb-2">
          {loadError ? (
            <p role="alert" className="px-3 py-6 text-center text-small text-danger">
              {t("communities.feed.pickLoadError")}
            </p>
          ) : items === null || list.loading ? (
            <div className="mx-3 mt-2 h-20 skeleton-shimmer rounded-lg" aria-busy="true" />
          ) : items.length === 0 ? (
            <p className="mx-3 mt-2 rounded-lg border border-dashed border-border px-4 py-6 text-center text-small text-text-muted">{t("communities.feed.pickEmpty")}</p>
          ) : (
            <div className="px-3">
              <OptionRowGroup<string>
                ariaLabel={t("communities.feed.pickAria")}
                value={selected?.id ?? null}
                onChange={(id) => {
                  const item = items.find((entry) => entry.id === id);
                  if (item) setSelected(item);
                }}
                options={items.map((item) => ({
                  key: item.id,
                  leading: <ContentThumb type={type} src={cards.get(attachmentKey({ type, id: item.id }))?.thumbnailUrl} skillCover={cards.get(attachmentKey({ type, id: item.id }))?.skillCoverPath} />,
                  kicker: <ContentRowKicker type={type} />,
                  label: item.title || t("communities.feed.untitled"),
                  attrs: { "data-library-item": item.id },
                }))}
              />
            </div>
          )}
          {items !== null && items.length > 0 && <LoadMore failed={list.failed} hasMore={list.hasMore} loadingMore={list.loadingMore} onLoadMore={list.grow} />}
        </div>
        <div data-dialog-footer className="shrink-0 border-t border-border-soft px-5 py-3">
          <Button type="button" size="lg" className="w-full" disabled={!selected} onClick={() => selected && onPick(selected)} data-library-add>
            {selected ? t("messages.library.add", { type: t(`communities.feed.type.${type}`) }) : t("messages.library.pickOne")}
          </Button>
        </div>
      </DialogShell>
    </Modal>
  );
}
