"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { IconComponent } from "@/components/icons/icon";
import { ImageIcon } from "@/components/icons/image-icon";
import { Braces } from "@/components/icons/braces";
import { LayoutDashboard } from "@/components/icons/layout-dashboard";
import { Plus } from "@/components/icons/plus";
import { Palette } from "@/components/icons/palette";
import { Check } from "@/components/icons/check";
import { FolderPlus } from "@/components/icons/folder-plus";
import { ListChecks } from "@/components/icons/list-checks";
import { FolderMinus } from "@/components/icons/folder-minus";
import { Send } from "@/components/icons/send";
import { Trash2 } from "@/components/icons/trash-2";
import { useLongPress } from "@/features/messages/use-long-press";
import { GroupAssignDialog } from "./group-assign";
import { SlidersHorizontal } from "@/components/icons/sliders-horizontal";
import { SquareTerminal } from "@/components/icons/square-terminal";
import { StickyNote } from "@/components/icons/sticky-note";
import { Workflow as WorkflowIcon } from "@/components/icons/workflow";
import { Button } from "@/components/ui/button";
import { NoteEditorModal, useItemTitle } from "@/features/spaces/space-items";
import { ALL_GROUPS, FileViewToggle, GroupChipRow, GroupMenuDialog, NewGroupDialog, SelectionBar, useValidFolder, WAITING_FILTER, type GroupNav } from "./team-area-groups";
import { useSpaceImageUpload } from "@/features/spaces/tabs/images-tab";
import { NewPaletteDialog } from "@/features/spaces/tabs/palette-tab";
import { Skeleton } from "@/components/ui/skeleton";
import { StorageImg } from "@/components/ui/storage-media";
import { useAuth } from "@/features/auth/auth-provider";
import { SpaceBoard } from "@/features/spaces/board/space-board";
import type { TeamBoardConfig } from "@/features/teams/board/board-types";
import { CONTENT_ADD_ROWS, useContentAdd, type ContentAddRow } from "@/features/teams/file/content-add";
import { SpaceProvider, useSpaceContext, type SpaceData } from "@/features/spaces/space-provider";
import { LanguageTermScope, useTranslation } from "@/lib/i18n/language-provider";
import { rewriteAreaTerms } from "@/lib/team-area-terms";
import type { TranslationKey } from "@/lib/i18n/translations";
import { deleteSpacePalette, fetchMyRole, fetchSpace, fetchSpaceConnections, fetchSpaceGroups, fetchSpaceItems, fetchSpacePalettes, type SpaceItem } from "@/lib/supabase/spaces";
import { deleteFileItem } from "@/lib/supabase/team-board";
import { submitReview, withdrawReview } from "@/lib/supabase/team-projects";
import type { TeamActionError } from "@/lib/supabase/teams";
import { canAddToArea, canDeleteItem, canProposeChange, canSubmitItem, canWithdrawItem, type ProjectRole } from "@/lib/team-projects";
import { cn } from "@/lib/utils";
import { SpaceDialog } from "@/features/spaces/space-modals";
import { ReviewChip } from "../project/project-ui";
import { AreaItemDetail, type AreaItemContext } from "./team-item-detail";
import { ProposeChangeDialog } from "./team-propose-dialog";
import { paletteItemParam } from "@/lib/team-item-kit";
import { ToastBar } from "@/components/ui/toast";
import { useMediaQuery } from "@/lib/use-media-query";
import { BoardPhonePreview } from "./team-board-preview";

/**
 * Alan görünümü (docs/history/362-*): ekip projesinin bir kabı (proje geneli, dosya ya da ek pano). Alan, Space motorunun gizli bir
 * satırıdır; bu yüzden mevcut Space sağlayıcısı ve sekmeleri (pano, görseller, promptlar, notlar, palet) AYNEN kullanılır — yalnız Space'e
 * özgü şeyler (paylaş, yorum/puan, etkinlik, üyeler, vitrin) yoktur. Onay durumu rozetle gösterilir; "Onaya gönder / geri çek" burada,
 * karar (onayla / değişiklik iste) lider kuyruğundadır.
 */

export type AreaTab = "board" | "images" | "prompts" | "notes" | "palette" | "content";
export const AREA_TABS: readonly AreaTab[] = ["board", "images", "prompts", "content", "notes", "palette"];

export function isAreaTab(value: unknown): value is AreaTab {
  return typeof value === "string" && (AREA_TABS as readonly string[]).includes(value);
}

type LoadState = { status: "loading" } | { status: "missing" } | { status: "error" } | { status: "ready"; data: SpaceData };

export interface AreaAddActions {
  /** Pano ekle penceresini açar (yoksa seçenek gösterilmez). */
  onNewBoard?: () => void;
  /** Değişken ekle penceresini açar (yalnız proje/dosya kapsamında anlamlı). */
  onNewVariable?: () => void;
  /** Bu alanda onay açık mı: "eklediğin şey taslak başlar" notu için. */
  reviewOn?: boolean;
  /** Dosya sayfasında lider için onay anahtarı (mockup B3): doğrudan açıp kapatır; diğer rollerde yok. */
  reviewSwitch?: { busy: boolean; onChange: (on: boolean) => void } | null;
  /** Dosya/proje değişken adları (çip satırı) ve onlara dokununca açılacak bilgi penceresi. */
  variableNames?: string[];
  onVariables?: () => void;
  /** Dosya sayfasında içerik ekleme hedefi (docs/history/376-*): Prompt/İstek/Workflow/Ayar paketi Oluştur · Seç. Eski proje geneli alanda yok. */
  content?: { projectId: string; fileId: string; boardId?: string | null };
}

/** Liste kipinde (Gezgin) "ana pano"nun altında klasör gibi görünen ek pano. */
export interface AreaBoardRow {
  id: string;
  title: string;
  itemCount: number;
  href: string;
}

export function TeamAreaView({
  spaceId,
  role,
  tab,
  hrefFor,
  reviewHref,
  add,
  boards,
  item,
  itemHref,
  focusId,
  team,
  mainBoardRow,
}: {
  spaceId: string;
  role: ProjectRole | null;
  /** `null` = liste (Gezgin: öğeler satır satır); `"board"` = pano. Başka sekme YOKTUR (docs/history/365-*). */
  tab: AreaTab | null;
  hrefFor: (tab: AreaTab, extra?: { focus?: string }) => string;
  reviewHref?: string | null;
  add?: AreaAddActions;
  boards?: AreaBoardRow[];
  /** Bir öğenin kendi sayfası (`?item=`; docs/history/364-*): doluysa liste/sekmeler yerine o öğenin detayı çizilir. */
  item?: AreaItemContext | null;
  /** Liste satırından öğe sayfasının adresi (`?item=<öğe kimliği | palette:<palet>>`). */
  itemHref?: (itemParam: string) => string;
  /** Pano sekmesinde bu öğeye odaklan ("Panoda göster"). */
  focusId?: string | null;
  /** Ekip panosu kipi (docs/history/367-*): doluysa pano yüzen araç çubukları, pano grubu, yorumlar ve Paylaş ile çizilir. */
  team?: TeamBoardConfig;
  /** Liste başında alanın KENDİ tuvalini "Ana pano" satırı olarak göster (yalnız eski proje geneli alan; dosyanın öğe kabı pano değildir). */
  mainBoardRow?: boolean;
}) {
  const { t } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  // Etkin grup süzgeci (docs/history/522-*) yenilemede (`version`) kaybolmasın diye sağlayıcının DIŞINDA tutulur; adres `?group=<grup>` süzgeci açar (oluşturma dönüşü).
  const params = useSearchParams();
  const initialGroup = params.get("group");
  const [nav, setNav] = useState<GroupNav>(() => ({ folder: initialGroup }));

  useEffect(() => {
    if (authLoading) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset while the address/version changes; the fetch below fills it in
    setState((prev) => (prev.status === "ready" ? prev : { status: "loading" }));
    (async () => {
      try {
        const space = await fetchSpace(spaceId);
        if (!space) {
          if (alive) setState({ status: "missing" });
          return;
        }
        const [spaceRole, items, groups, palettes, connections] = await Promise.all([
          fetchMyRole(spaceId, userId),
          fetchSpaceItems(spaceId),
          fetchSpaceGroups(spaceId),
          fetchSpacePalettes(spaceId, true),
          fetchSpaceConnections(spaceId),
        ]);
        if (alive) setState({ status: "ready", data: { space, role: spaceRole, items, groups, palettes, connections } });
      } catch {
        if (alive) setState({ status: "error" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [spaceId, userId, authLoading, version]);

  if (state.status === "loading") return <Skeleton className="h-64 w-full rounded-xl" />;
  if (state.status !== "ready") {
    return (
      <div className="space-y-3 rounded-xl border border-border-soft p-6 text-center">
        <p className="text-body text-text">{t(state.status === "missing" ? "tp.area.missing" : "tp.error.load")}</p>
        {state.status === "error" && (
          <Button variant="outline" onClick={reload}>
            {t("common.retry")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <SpaceProvider key={`${state.data.space.id}-${version}`} initial={state.data} userId={userId}>
      <LanguageTermScope rewrite={rewriteAreaTerms}>
        <AreaBody role={role} tab={tab} hrefFor={hrefFor} reviewHref={reviewHref ?? null} onChanged={reload} add={add} boards={boards ?? []} item={item ?? null} itemHref={itemHref} focusId={focusId ?? null} team={team} mainBoardRow={Boolean(mainBoardRow)} nav={nav} setNav={setNav} />
      </LanguageTermScope>
    </SpaceProvider>
  );
}

/**
 * Bir klasörün (grup) içindeyken eklenen yeni öğe doğrudan o gruba girer (docs/history/378-*). Ekle yolları (not, görsel, palet, "Seç", oluşturma dönüşü)
 * öğeyi sağlayıcıya yeni kimlikle getirir; klasör açıkken kimlikleri izler, gruba bağlı olmayan YENİLERİ gruba yazar. Klasöre girerken var olan öğeler
 * dokunulmaz (anlık görüntü).
 */
function useAddIntoFolder(groupId: string | null) {
  const { items, patchItem, userId } = useSpaceContext();
  const seen = useRef<{ groupId: string | null; ids: Set<string> }>({ groupId: null, ids: new Set() });
  useEffect(() => {
    if (seen.current.groupId !== groupId) {
      seen.current = { groupId, ids: new Set(items.map((item) => item.id)) };
      return;
    }
    if (!groupId) return;
    const fresh = items.filter((item) => !seen.current.ids.has(item.id));
    for (const item of fresh) seen.current.ids.add(item.id);
    for (const item of fresh) {
      if (item.groupId || item.fileItemId || (userId && item.createdBy && item.createdBy !== userId)) continue;
      void patchItem(item.id, { groupId }).catch(() => undefined);
    }
  }, [items, groupId, patchItem, userId]);
}

function AreaBody({
  role,
  tab,
  hrefFor,
  reviewHref,
  onChanged,
  add,
  boards,
  item,
  itemHref,
  focusId,
  team,
  mainBoardRow,
  nav,
  setNav,
}: {
  nav: GroupNav;
  setNav: (nav: GroupNav) => void;
  role: ProjectRole | null;
  tab: AreaTab | null;
  hrefFor: (tab: AreaTab, extra?: { focus?: string }) => string;
  reviewHref: string | null;
  onChanged: () => void;
  add?: AreaAddActions;
  boards: AreaBoardRow[];
  item: AreaItemContext | null;
  itemHref?: (itemParam: string) => string;
  focusId: string | null;
  team?: TeamBoardConfig;
  mainBoardRow: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { space, caps } = useSpaceContext();
  const [addOpen, setAddOpen] = useState(false);
  const [adding, setAdding] = useState<null | "note" | "palette">(null);
  const folderGroupId = nav.folder;
  useAddIntoFolder(folderGroupId);
  const contentAdd = useContentAdd(add?.content ? { projectId: add.content.projectId, fileId: add.content.fileId, boardId: add.content.boardId ?? null, groupId: folderGroupId } : null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, uploadErrors, handleFiles } = useSpaceImageUpload();
  // Çekmece (mockup B4): liste yerinde kalır, öğe üstüne yandan/alttan açılır. `drawer` verilmemişse eski tam sayfa görünümü.
  if (item && !item.drawer) return <AreaItemDetail ctx={item} role={role} onChanged={onChanged} />;
  const listMode = tab !== "board";
  const boardHref = mainBoardRow ? hrefFor("board") : (boards[0]?.href ?? null);
  const goBoard = () => {
    if (boardHref) router.push(boardHref, { scroll: false });
    else add?.onNewBoard?.();
  };
  const boardDisabled = !boardHref && !(caps.edit && add?.onNewBoard);
  const quick = (key: string) => {
    if (key === "image") fileRef.current?.click();
    else if (key === "note" || key === "palette") setAdding(key);
    else {
      const row = CONTENT_ADD_ROWS.find((entry) => entry.key === key);
      if (row && add?.content) contentAdd.run(row);
    }
  };
  return (
    <div className="space-y-4" data-team-area={space.id} data-area-role={role ?? "none"} data-area-can-edit={caps.edit ? "1" : "0"} data-area-mode={listMode ? "list" : "tab"}>
      {listMode && <AreaReviewPanel role={role} reviewHref={reviewHref} onChanged={onChanged} />}
      {listMode ? (
        <AreaFileList previewBoardId={mainBoardRow ? space.id : (boards[0]?.id ?? null)} hrefFor={hrefFor} itemHref={itemHref} canAdd={caps.edit} onAdd={() => setAddOpen(true)} onQuick={quick} onBoard={goBoard} boardDisabled={boardDisabled} add={add} reviewHref={reviewHref} role={role} nav={nav} onNav={setNav} onChanged={onChanged} />
      ) : (
        <div role="tabpanel" aria-label={t("tp.area.tab.board")}>
          <SpaceBoard focusId={focusId} team={team} />
        </div>
      )}
      {upload && (
        <p role="status" className="rounded-xl bg-surface-soft px-3 py-2 text-small text-text-secondary" data-area-upload>
          {t("spaces.images.uploading", { done: upload.done, total: upload.total })}
        </p>
      )}
      {uploadErrors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-xl bg-danger-soft px-3 py-2 text-small text-danger">
          {uploadErrors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden data-testid="area-upload-input" onChange={(event) => { void handleFiles(event.target.files); event.target.value = ""; }} />
      {addOpen && (
        <AddMenuDialog
          reviewOn={Boolean(add?.reviewOn)}
          onClose={() => setAddOpen(false)}
          onContent={add?.content ? (row) => { setAddOpen(false); contentAdd.run(row); } : undefined}
          onPick={(kind) => {
            setAddOpen(false);
            if (kind === "image") fileRef.current?.click();
            else setAdding(kind);
          }}
          onNewVariable={add?.onNewVariable ? () => { setAddOpen(false); add.onNewVariable?.(); } : undefined}
        />
      )}
      {item && item.drawer && <AreaItemDetail ctx={item} role={role} onChanged={onChanged} />}
      {contentAdd.dialog}
      {adding === "note" && <NoteEditorModal note={null} onClose={() => setAdding(null)} />}
      {adding === "palette" && <NewPaletteDialog onClose={() => setAdding(null)} />}
    </div>
  );
}

type RowKind = "image" | "prompt" | "note" | "palette" | "workflow" | "preset" | "request";
const ROW_ICON: Record<RowKind, IconComponent> = { image: ImageIcon, prompt: SquareTerminal, note: StickyNote, palette: Palette, workflow: WorkflowIcon, preset: SlidersHorizontal, request: LayoutDashboard };
const ROW_KIND_KEY: Record<RowKind, TranslationKey> = {
  image: "tp.kind.image",
  prompt: "tp.kind.prompt",
  note: "tp.kind.note",
  palette: "tp.kind.palette",
  workflow: "tp.kind.workflow",
  preset: "tp.kind.preset",
  request: "tp.kind.request",
};
const ROW_TAB: Record<RowKind, AreaTab> = { image: "images", prompt: "prompts", note: "notes", palette: "palette", workflow: "content", preset: "content", request: "content" };

interface AreaRow {
  key: string;
  kind: RowKind;
  title: string;
  href: string;
  state?: SpaceItem["revState"];
  /** Küçük resim: görsel adresi, metin/not gövdesi, palet renkleri. */
  mediaUrl?: string | null;
  body?: string;
  colors?: string[];
  /** Projedeki nesne grubu (Space grupları motoru): satırda ad, çip süzgeci. */
  groupId?: string | null;
  /** Çoklu seçimde grup atanacak/silinecek öğe satırının kimliği. */
  itemId?: string | null;
  createdBy?: string | null;
}

/** Silme "Geri al" süresi (mockup kural 8: onay penceresi yerine 5 saniyelik geri alma). */
const UNDO_MS = 5000;

/** Girdi alanındayken ya da bir pencere açıkken klavye kısayolları çalışmaz. */
function shortcutBlocked(event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  const target = event.target as HTMLElement | null;
  if (target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName))) return true;
  return typeof document !== "undefined" && document.querySelector('[role="dialog"], [aria-modal="true"]') !== null;
}

/**
 * Dosya içeriği (docs/history/522-*, mockup "Ekip dosyası"): TEK içerik, iki bakış — "Liste | Pano" anahtarı. Altında grup süzgeç çipleri (Tümü · gruplar · + Grup),
 * "Senden bekleyen" şeridi, satır liste ve bağlama göre seçim çubuğu. Satıra dokununca öğe ÇEKMECESİ açılır (`?item=`; liste yerinde kalır).
 * Silme 5 saniyelik "Geri al" ile yapılır; klavye: ↑ ↓ satır, Enter ayrıntı, P liste/pano geçişi, Esc seçimden çıkış.
 */
function AreaFileList({ previewBoardId, hrefFor, itemHref, canAdd, onAdd, onQuick, onBoard, boardDisabled, add, reviewHref, role, nav, onNav, onChanged }: { previewBoardId: string | null; hrefFor: (tab: AreaTab) => string; itemHref?: (itemParam: string) => string; canAdd: boolean; onAdd: () => void; onQuick: (key: string) => void; onBoard: () => void; boardDisabled: boolean; add?: AreaAddActions; reviewHref: string | null; role: ProjectRole | null; nav: GroupNav; onNav: (nav: GroupNav) => void; onChanged: () => void }) {
  const { t } = useTranslation();
  const { items, palettes, groups, userId, patchItem, setItems, setPalettes } = useSpaceContext();
  const itemTitle = useItemTitle();
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [undo, setUndo] = useState<string[] | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useValidFolder(nav, groups, onNav);
  const folderGroup = nav.folder ? (groups.find((group) => group.id === nav.folder) ?? null) : null;
  const reviewOn = Boolean(add?.reviewOn);
  const hiddenSet = new Set(hidden);
  const itemOf = (id: string) => items.find((entry) => entry.id === id);
  const rows: AreaRow[] = [
    ...items
      .filter((item) => item.kind !== "palette" && item.kind !== "frame" && item.kind !== "text" && item.kind !== "shape" && !hiddenSet.has(item.id))
      .map((item): AreaRow => {
        const kind: RowKind = item.kind === "content" ? (item.contentType === "workflow" ? "workflow" : item.contentType === "preset" ? "preset" : "request") : (item.kind as Exclude<SpaceItem["kind"], "content" | "frame" | "text" | "shape" | "palette">);
        return { key: item.id, kind, title: itemTitle(item), href: itemHref ? itemHref(item.id) : hrefFor(ROW_TAB[kind]), state: item.revState, mediaUrl: item.mediaUrl, body: item.body, groupId: item.groupId, itemId: item.id, createdBy: item.createdBy };
      }),
    ...palettes
      .map((palette) => ({ palette, entry: items.find((entry) => entry.kind === "palette" && entry.paletteId === palette.id) }))
      .filter(({ entry }) => !entry || !hiddenSet.has(entry.id))
      .map(({ palette, entry }): AreaRow => ({ key: `palette-${palette.id}`, kind: "palette", title: palette.name, href: itemHref ? itemHref(paletteItemParam(palette.id)) : hrefFor("palette"), colors: palette.colors, groupId: entry?.groupId ?? null, itemId: entry?.id ?? null, createdBy: entry?.createdBy ?? null })),
  ];
  const groupName = (id: string | null | undefined) => groups.find((group) => group.id === id)?.name ?? null;
  const isWaiting = (row: AreaRow) => Boolean(row.state && row.state !== "approved");
  const waiting = rows.filter(isWaiting).length;
  const effectiveWaiting = waitingOnly && waiting > 0;
  const groupCounts = new Map<string, number>();
  for (const row of rows) if (row.groupId) groupCounts.set(row.groupId, (groupCounts.get(row.groupId) ?? 0) + 1);
  const shown = rows.filter((row) => (effectiveWaiting ? isWaiting(row) : nav.folder ? row.groupId === nav.folder : true));
  const shownIds = shown.flatMap((row) => (row.itemId ? [row.itemId] : []));
  const active = effectiveWaiting ? WAITING_FILTER : (nav.folder ?? ALL_GROUPS);
  const pick = (key: string) => {
    exitSelecting();
    setWaitingOnly(key === WAITING_FILTER);
    onNav({ folder: key === ALL_GROUPS || key === WAITING_FILTER ? null : key });
  };
  function exitSelecting() {
    setSelecting(false);
    setSelected([]);
  }
  const toggleRow = (itemId: string) => setSelected((list) => (list.includes(itemId) ? list.filter((id) => id !== itemId) : [...list, itemId]));
  const allShownSelected = shownIds.length > 0 && shownIds.every((id) => selected.includes(id));
  const subject = (id: string) => {
    const entry = itemOf(id);
    return entry ? { state: entry.revState, createdBy: entry.createdBy } : null;
  };
  const submittableOf = (ids: string[]) => ids.filter((id) => {
    const entry = subject(id);
    return entry ? canSubmitItem(role, entry, userId) : false;
  });
  const lead = role === "lead";
  const decisions = lead ? rows.filter((row) => row.state === "pending").length : 0;
  const ready = submittableOf(rows.flatMap((row) => (row.itemId ? [row.itemId] : []))).length;
  const mayDeleteAll = canAdd && selected.length > 0 && selected.every((id) => {
    const entry = itemOf(id);
    return entry ? canDeleteItem(role, { state: entry.revState, createdBy: entry.createdBy }, userId) : false;
  });
  const selectedHaveGroup = selected.some((id) => Boolean(itemOf(id)?.groupId));
  const selectedSubmittable = submittableOf(selected);

  const removeFromGroup = async () => {
    try {
      await Promise.all(selected.map((id) => patchItem(id, { groupId: null })));
      exitSelecting();
    } catch {
      /* hata satırı yok: değişmeyen öğeler seçili kalır, kullanıcı yeniden dener */
    }
  };
  const submitSelected = async () => {
    if (selectedSubmittable.length === 0 || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await submitReview(selectedSubmittable);
      exitSelecting();
      onChanged();
    } catch (e) {
      setActionError((e as TeamActionError).message || t("spaces.error.generic"));
    } finally {
      setBusy(false);
    }
  };
  const commitDelete = useCallback(
    async (ids: string[]) => {
      try {
        for (const id of ids) {
          const entry = items.find((candidate) => candidate.id === id);
          if (!entry) continue;
          if (entry.kind === "palette" && entry.paletteId) {
            await deleteSpacePalette(entry.paletteId);
            setPalettes((list) => list.filter((palette) => palette.id !== entry.paletteId));
            setItems((list) => list.filter((candidate) => candidate.paletteId !== entry.paletteId));
          } else {
            await deleteFileItem(id);
            setItems((list) => list.filter((candidate) => candidate.id !== id && candidate.fileItemId !== id));
          }
        }
        setHidden((list) => list.filter((id) => !ids.includes(id)));
      } catch (e) {
        setHidden((list) => list.filter((id) => !ids.includes(id)));
        setActionError((e as Error).message || t("spaces.error.generic"));
      }
    },
    [items, setItems, setPalettes, t],
  );
  const pendingDelete = useRef<string[] | null>(null);
  const flushDelete = useCallback(() => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = null;
    const ids = pendingDelete.current;
    pendingDelete.current = null;
    setUndo(null);
    if (ids && ids.length > 0) void commitDelete(ids);
  }, [commitDelete]);
  const scheduleDelete = (ids: string[]) => {
    flushDelete();
    setActionError(null);
    pendingDelete.current = ids;
    setHidden((list) => [...list, ...ids]);
    setUndo(ids);
    exitSelecting();
    undoTimer.current = setTimeout(flushDelete, UNDO_MS);
  };
  const undoDelete = () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = null;
    const ids = pendingDelete.current ?? [];
    pendingDelete.current = null;
    setHidden((list) => list.filter((id) => !ids.includes(id)));
    setUndo(null);
  };
  // Sayfadan çıkarken bekleyen silme kaybolmasın.
  const flushRef = useRef(flushDelete);
  useEffect(() => {
    flushRef.current = flushDelete;
  }, [flushDelete]);
  useEffect(() => () => flushRef.current(), []);

  // Klavye (masaüstü): ↑ ↓ satır, P liste/pano, Esc seçimden çık.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (shortcutBlocked(event)) return;
      if (event.key === "Escape" && selecting) {
        exitSelecting();
        return;
      }
      if (event.key === "p" || event.key === "P") {
        if (!boardDisabled) {
          event.preventDefault();
          onBoard();
        }
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const links = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[data-area-card]") ?? []);
      if (links.length === 0) return;
      event.preventDefault();
      const index = links.findIndex((link) => link === document.activeElement);
      const next = event.key === "ArrowDown" ? Math.min(links.length - 1, index + 1) : Math.max(0, index <= 0 ? 0 : index - 1);
      links[next]?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selecting, boardDisabled, onBoard]);

  const approvedN = rows.filter((row) => !row.state || row.state === "approved").length;
  const pendingN = rows.filter((row) => row.state === "pending").length;
  const changesN = rows.filter((row) => row.state === "changes").length;
  const total = Math.max(1, approvedN + pendingN + changesN);
  const nothingYet = rows.length === 0;
  const phone = useMediaQuery("(max-width: 767px)");
  const [previewing, setPreviewing] = useState(false);
  const switchView = (next: "list" | "board") => {
    if (next === "list") setPreviewing(false);
    else if (phone && previewBoardId) setPreviewing(true);
    else onBoard();
  };
  if (phone && previewing && previewBoardId) {
    return (
      <div className="space-y-4" data-testid="area-board-view">
        <div className="flex items-center gap-2">
          <FileViewToggle view="board" onView={switchView} boardDisabled={boardDisabled} />
        </div>
        <BoardPhonePreview boardId={previewBoardId} onOpen={onBoard} />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="area-folder-list" ref={listRef}>
      {(reviewOn || pendingN > 0 || changesN > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg card-flat px-4 py-3" data-testid="area-review-summary">
          {add?.reviewSwitch ? (
            <label className="flex min-h-9 items-center gap-2 text-small font-semibold text-text" data-area-review-switch>
              <input type="checkbox" checked={reviewOn} disabled={add.reviewSwitch.busy} onChange={(event) => add.reviewSwitch?.onChange(event.target.checked)} aria-label={t("tp.review.switchLabel")} className="h-5 w-5 accent-[var(--color-primary)]" />
              {t(reviewOn ? "tc.file.reviewOn" : "tc.file.reviewOff")}
            </label>
          ) : (
            <span className="text-small font-semibold text-text">{t(reviewOn ? "tc.file.reviewOn" : "tc.file.reviewOff")}</span>
          )}
          <span aria-hidden className="flex h-2 min-w-24 flex-1 gap-0.5 overflow-hidden rounded-full">
            <span className="bg-success" style={{ flex: approvedN / total }} />
            <span className="bg-warning" style={{ flex: pendingN / total }} />
            <span className="bg-danger" style={{ flex: changesN / total }} />
          </span>
          <span className="text-small text-text-secondary" data-review-counts>
            {t("tc.file.counts", { approved: approvedN, pending: pendingN, changes: changesN })}
          </span>
          {lead && pendingN > 0 && reviewHref && (
            <Link href={reviewHref} className="inline-flex h-9 items-center rounded-sm bg-primary-soft px-4 text-small font-semibold text-primary-text" data-area-summary-review>
              {t("tc.file.review")}
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2" data-testid="area-view-row">
        <FileViewToggle view="list" onView={switchView} boardDisabled={boardDisabled} />
        {canAdd && !nothingYet && (
          <Button type="button" variant="outline" onClick={() => (selecting ? exitSelecting() : setSelecting(true))} aria-pressed={selecting} className="h-11 shrink-0 gap-2 rounded-sm px-4 md:h-10" data-area-select>
            <ListChecks size={16} aria-hidden />
            {t(selecting ? "tf.select.done" : "tf.select.start")}
          </Button>
        )}
        {canAdd && (
          <Button type="button" onClick={onAdd} className="ml-auto h-11 gap-2 rounded-sm px-5 max-md:hidden md:h-10" data-area-add>
            <Plus size={16} aria-hidden />
            {folderGroup ? t("tf.group.addHere", { name: folderGroup.name }) : t("tp.add.button")}
          </Button>
        )}
      </div>

      {(decisions > 0 || ready > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-warning-soft px-4 py-2.5 text-small text-text" data-testid="area-pending-strip">
          <span className="min-w-0 flex-1 font-semibold">
            {[decisions > 0 ? t("tf.strip.decisions", { count: decisions }) : null, ready > 0 ? t("tf.strip.ready", { count: ready }) : null].filter(Boolean).join(" · ")}
          </span>
          {decisions > 0 && reviewHref && (
            <Link href={reviewHref} className="inline-flex h-9 items-center rounded-sm px-3 text-small font-semibold text-primary-text hover:bg-surface/60" data-area-strip-queue>
              {t("tf.strip.queue")}
            </Link>
          )}
          {waiting > 0 && (
            <button type="button" onClick={() => pick(WAITING_FILTER)} className="inline-flex h-9 items-center rounded-sm px-3 text-small font-semibold text-primary-text hover:bg-surface/60" data-area-strip-show>
              {t("tf.strip.show")}
            </button>
          )}
        </div>
      )}

      {(groups.length > 0 || canAdd || waiting > 0) && !nothingYet && (
        <GroupChipRow groups={groups} active={active} counts={groupCounts} total={rows.length} waiting={waiting} canAdd={canAdd} onPick={pick} onNew={() => setNewGroupOpen(true)} onMenu={() => setMenuOpen(true)} />
      )}
      {add?.variableNames && add.variableNames.length > 0 && !nothingYet && (
        <button type="button" onClick={add.onVariables} className="inline-flex items-center gap-1.5 text-small text-text-muted max-md:hidden" data-area-variables>
          {t("tc.file.variables")}
          {add.variableNames.slice(0, 3).map((name) => (
            <code key={name} className="rounded-md bg-surface-soft px-1.5 font-mono text-caption text-secondary">
              {`{${name}}`}
            </code>
          ))}
        </button>
      )}

      {shown.length > 0 && (
        <ul className="divide-y divide-border-soft overflow-hidden rounded-lg card-flat" data-testid="area-rows">
          {shown.map((row) => (
            <li key={row.key}>
              <AreaItemRow
                row={row}
                reviewOn={reviewOn}
                groupName={folderGroup ? null : groupName(row.groupId)}
                select={canAdd && row.itemId ? { on: selecting, checked: selected.includes(row.itemId), toggle: () => toggleRow(row.itemId as string), start: () => { setSelecting(true); setSelected((list) => (list.includes(row.itemId as string) ? list : [...list, row.itemId as string])); } } : undefined}
              />
            </li>
          ))}
        </ul>
      )}

      {!nothingYet && shown.length === 0 && (
        <p className="rounded-xl border border-dashed border-border-soft px-4 py-6 text-center text-small text-text-secondary" data-testid="area-folder-empty">
          {t(folderGroup ? "tf.folder.emptyTitle" : "tf.chip.noneShown")}
        </p>
      )}

      {nothingYet && (
        <div className="rounded-lg border border-dashed border-border bg-surface-soft/40 px-5 py-7 text-center" data-testid="area-empty">
          <p className="text-body font-semibold text-text">{t(canAdd ? "tf.empty.title" : "tp.area.list.emptyTitle")}</p>
          <p className="mx-auto mt-1 max-w-xs text-small text-text-secondary">{t(canAdd ? "tf.empty.body" : "tp.area.list.emptyViewer")}</p>
          {canAdd && (
            <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2 sm:grid-cols-4" data-testid="area-empty-shortcuts">
              {(["prompt", "note", "image", "palette"] as const).map((key) => {
                const Icon = ROW_ICON[key];
                return (
                  <button key={key} type="button" onClick={() => onQuick(key)} data-area-quick={key} className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg card-flat px-2 text-small font-semibold text-text hover:bg-surface-soft">
                    <Icon size={20} aria-hidden />
                    {t(ROW_KIND_KEY[key])}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {actionError && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-small text-danger" data-area-action-error>
          {actionError}
        </p>
      )}

      {newGroupOpen && <NewGroupDialog onClose={() => setNewGroupOpen(false)} onCreated={(group) => { setWaitingOnly(false); onNav({ folder: group.id }); }} />}
      {menuOpen && folderGroup && (
        <GroupMenuDialog
          group={folderGroup}
          count={groupCounts.get(folderGroup.id) ?? 0}
          onClose={() => setMenuOpen(false)}
          onSelect={() => {
            setMenuOpen(false);
            setSelecting(true);
          }}
          onDeleted={() => {
            setMenuOpen(false);
            onNav({ folder: null });
          }}
        />
      )}
      {assigning && selected.length > 0 && <GroupAssignDialog itemIds={selected} onClose={() => setAssigning(false)} onDone={exitSelecting} />}
      {undo && (
        <ToastBar layer="toast" actionLabel={t("tf.bulk.undoAction")} onAction={undoDelete} actionProps={{ "data-undo-delete": "" }} data-testid="area-undo-toast">
          {t("tf.bulk.undoText", { count: undo.length })}
        </ToastBar>
      )}
      {selecting && (
        <SelectionBar
          count={selected.length}
          allSelected={allShownSelected}
          onAll={() => setSelected(allShownSelected ? [] : [...new Set([...selected, ...shownIds])])}
          onClose={exitSelecting}
          actions={[
            { key: "group", label: folderGroup ? t("tf.bulk.move") : t("tf.group.add"), icon: <FolderPlus size={24} />, tone: "primary", disabled: selected.length === 0, onClick: () => setAssigning(true) },
            ...(selectedHaveGroup ? [{ key: "ungroup", label: t("tf.group.removeFrom"), icon: <FolderMinus size={24} />, onClick: () => void removeFromGroup() }] : []),
            ...(selectedSubmittable.length > 0 ? [{ key: "submit", label: t("tf.bulk.submit"), icon: <Send size={24} />, disabled: busy, onClick: () => void submitSelected() }] : []),
            ...(canAdd ? [{ key: "delete", label: t("tf.bulk.delete"), icon: <Trash2 size={24} />, tone: "danger" as const, disabled: !mayDeleteAll, onClick: () => scheduleDelete(selected) }] : []),
          ]}
        />
      )}
      {canAdd && !selecting && (
        <div className="pointer-events-none sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex justify-end pt-2 md:hidden" data-keyboard-hide="">
          <Button type="button" onClick={onAdd} className="pointer-events-auto h-12 w-full gap-2 rounded-sm px-5 shadow-md" data-area-add-phone>
            <Plus size={20} aria-hidden />
            {folderGroup ? t("tf.group.addHere", { name: folderGroup.name }) : t("tp.add.button")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Satır (mockup: tür etiketi, başlık, durum METNİ): küçük resim + "Prompt · Grup" + başlık + durum rozeti; seçim kipinde satır bir seçim anahtarıdır. */
function AreaItemRow({ row, reviewOn, groupName, select }: { row: AreaRow; reviewOn: boolean; groupName?: string | null; select?: { on: boolean; checked: boolean; toggle: () => void; start: () => void } }) {
  const { t } = useTranslation();
  const Icon = ROW_ICON[row.kind];
  const showState = row.state && (reviewOn || row.state !== "approved");
  // Uzun basma seçim kipini açar (dokunmatik/kalem; fare sağ tıkla). Seçim kipindeyken satır bağlantı değil seçim anahtarıdır.
  const longPress = useLongPress({ onLongPress: () => select?.start(), enabled: Boolean(select) && !select?.on });
  return (
    <Link
      href={row.href}
      className={cn("flex min-h-14 items-center gap-3 px-3 py-2 transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus", select?.checked && "bg-primary-soft", select?.on && "[&_*]:pointer-events-none")}
      data-area-row={row.kind}
      data-area-card
      data-area-selected={select?.on ? (select.checked ? "true" : "false") : undefined}
      aria-pressed={select?.on ? select.checked : undefined}
      {...(select ? longPress.handlers : {})}
      onClick={(event) => {
        if (!select?.on) return;
        event.preventDefault();
        select.toggle();
      }}
    >
      {select?.on && (
        <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border-2", select.checked ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-surface text-transparent")}>
          <Check size={16} />
        </span>
      )}
      <span aria-hidden className={cn("relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md", row.kind === "note" ? "bg-warning-soft text-text" : "bg-surface-soft text-text-secondary")}>
        {row.kind === "image" && row.mediaUrl ? (
          <StorageImg src={row.mediaUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : row.kind === "palette" && row.colors && row.colors.length > 0 ? (
          <span className="absolute inset-0 flex">
            {row.colors.slice(0, 4).map((color, index) => (
              <span key={`${color}-${index}`} className="h-full flex-1" style={{ background: color }} />
            ))}
          </span>
        ) : (
          <Icon size={20} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-caption font-semibold text-text-muted">
          {t(ROW_KIND_KEY[row.kind])}
          {groupName ? ` · ${groupName}` : ""}
        </span>
        <span className="block truncate text-small font-semibold text-text">{row.title}</span>
      </span>
      {showState && row.state && <ReviewChip state={row.state} />}
    </Link>
  );
}

/**
 * "Ekle" menüsü (mockup 4): ne eklemek istiyorsun? Görsel/prompt/not/palet ilgili sekmeye götürür (orada kendi ekleme düğmesi vardır);
 * dosyanın öğeleri not, prompt, görsel ve paletten oluşur; workflow/ayar paketi panodaki "Promptly'den ekle" aracıyla panoya gelir; pano ve değişken kendi pencereleriyle açılır.
 */
function AddMenuDialog({ reviewOn, onClose, onPick, onNewVariable, onContent }: { reviewOn: boolean; onClose: () => void; onPick: (kind: "image" | "note" | "palette") => void; onNewVariable?: () => void; onContent?: (row: ContentAddRow) => void }) {
  const { t } = useTranslation();
  const options: { key: string; icon: IconComponent; label: TranslationKey; hint: TranslationKey; run: () => void }[] = [
    { key: "image", icon: ImageIcon, label: "tp.add.image", hint: "tp.add.imageHint", run: () => onPick("image") },
    ...(onContent ? CONTENT_ADD_ROWS.map((row) => ({ key: row.key, icon: row.icon, label: row.label, hint: row.hint, run: () => onContent(row) })) : []),
    ...(onNewVariable ? [{ key: "variable", icon: Braces, label: "tp.add.variable" as TranslationKey, hint: "tp.add.variableHint" as TranslationKey, run: onNewVariable }] : []),
    { key: "palette", icon: Palette, label: "tp.add.palette", hint: "tp.add.paletteHint", run: () => onPick("palette") },
    { key: "note", icon: StickyNote, label: "tp.add.note", hint: "tp.add.noteHint", run: () => onPick("note") },
  ];
  return (
    <SpaceDialog title={t("tp.add.title")} onClose={onClose} formTestId="area-add-menu" footer={reviewOn ? <p className="mr-auto text-caption text-text-secondary">{t("tp.add.draftNote")}</p> : undefined}>
      <ul className="grid grid-cols-2 gap-3" data-testid="area-add-options">
        {options.map((option) => {
          const Icon = option.icon;
          return (
            <li key={option.key}>
              <button type="button" onClick={option.run} data-area-add-option={option.key} className="flex h-full w-full flex-col gap-2 rounded-lg card-flat p-4 text-left transition-colors hover:bg-surface-soft">
                <span aria-hidden className="grid h-10 w-10 place-items-center rounded-md bg-primary-soft text-primary-text">
                  <Icon size={20} />
                </span>
                <span className="text-small font-semibold text-text">{t(option.label)}</span>
                <span className="text-caption text-text-secondary">{t(option.hint)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </SpaceDialog>
  );
}

const KIND_KEY: Record<SpaceItem["kind"], TranslationKey> = {
  image: "tp.kind.image",
  prompt: "tp.kind.prompt",
  note: "tp.kind.note",
  palette: "tp.kind.palette",
  content: "tp.kind.content",
  frame: "tb.kind.frame",
  text: "tb.kind.text",
  shape: "tb.kind.shape",
};

/**
 * Onay paneli: benim (ve lider için tüm) onaysız öğelerim — taslak / bekleyen / değişiklik istenen. Düzenleyici buradan "onaya gönder / geri çek";
 * lider kuyruğa gider. Onay kapalı ve onaysız öğe yoksa panel hiç çizilmez.
 */
function AreaReviewPanel({ role, reviewHref, onChanged }: { role: ProjectRole | null; reviewHref: string | null; onChanged: () => void }) {
  const { t } = useTranslation();
  const { items, userId } = useSpaceContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = items.filter((item) => item.revState !== "approved");
  const [proposing, setProposing] = useState<SpaceItem | null>(null);
  const proposable = role === "edit" ? items.filter((item) => canProposeChange(role, { state: item.revState, createdBy: item.createdBy }) && item.kind !== "palette") : [];
  if ((open.length === 0 && proposable.length === 0) || !canAddToArea(role)) return null;

  const subject = (item: SpaceItem) => ({ state: item.revState, createdBy: item.createdBy });
  const submittable = open.filter((item) => canSubmitItem(role, subject(item), userId));
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (e) {
      setError((e as TeamActionError).message);
      setBusy(false);
    }
  };
  const pendingForLead = role === "lead" ? open.filter((item) => item.revState === "pending").length : 0;

  return (
    <section className="space-y-3 rounded-lg card-flat p-4" data-testid="area-review-panel">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 text-body font-bold text-text">{t("tp.review.panelTitle")}</h3>
        {submittable.length > 0 && (
          <Button type="button" size="sm" onClick={() => void run(() => submitReview(submittable.map((item) => item.id)))} disabled={busy} data-review-submit-all>
            {t("tp.review.submitAll", { count: submittable.length })}
          </Button>
        )}
        {pendingForLead > 0 && reviewHref && (
          <Link href={reviewHref} className="inline-flex h-9 items-center rounded-sm bg-warning-soft px-3 text-caption font-semibold text-warning" data-review-open-queue>
            {t("tp.review.openQueue", { count: pendingForLead })}
          </Link>
        )}
      </div>
      <ul className="divide-y divide-border-soft">
        {open.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2 py-2" data-review-item={item.id} data-review-state={item.revState}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-small font-semibold text-text">{item.title || t(KIND_KEY[item.kind])}</span>
              <span className="block text-caption text-text-muted">{t(KIND_KEY[item.kind])}</span>
              {item.revState === "changes" && item.revNote && <span className="mt-1 block rounded-md bg-danger-soft px-2 py-1 text-caption text-danger">{item.revNote}</span>}
            </span>
            <ReviewChip state={item.revState} />
            {canSubmitItem(role, subject(item), userId) && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(() => submitReview([item.id]))} data-review-submit>
                {t("tp.review.submit")}
              </Button>
            )}
            {canWithdrawItem(role, subject(item), userId) && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => withdrawReview([item.id]))} data-review-withdraw>
                {t("tp.review.withdraw")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {proposable.length > 0 && (
        <details className="rounded-lg border border-border-soft px-3 py-2" data-area-propose>
          <summary className="cursor-pointer text-small font-semibold text-text-secondary">{t("tp.review.proposeTitle", { count: proposable.length })}</summary>
          <p className="mt-1 text-caption text-text-muted">{t("tp.review.proposeHint")}</p>
          <ul className="mt-2 divide-y divide-border-soft">
            {proposable.slice(0, 50).map((item) => (
              <li key={item.id} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1 truncate text-small text-text">{item.title || t(KIND_KEY[item.kind])}</span>
                <span className="text-caption text-text-muted">{t(KIND_KEY[item.kind])}</span>
                <Button type="button" size="sm" variant="outline" onClick={() => setProposing(item)} data-area-propose-item={item.id}>
                  {t("tp.review.propose")}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
      {proposing && (
        <ProposeChangeDialog
          item={proposing}
          onClose={() => setProposing(null)}
          onDone={() => {
            setProposing(null);
            onChanged();
          }}
        />
      )}
    </section>
  );
}
