"use client";

import { useEffect, useState, type ReactNode } from "react";
import { FolderPlus } from "@/components/icons/folder-plus";
import { ListChecks } from "@/components/icons/list-checks";
import { Loader2 } from "@/components/icons/loader-2";
import { MoreVertical } from "@/components/icons/more-vertical";
import { Palette } from "@/components/icons/palette";
import { Pencil } from "@/components/icons/pencil";
import { Presentation } from "@/components/icons/presentation";
import { Trash2 } from "@/components/icons/trash-2";
import { Button } from "@/components/ui/button";
import { fieldInputClassName } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { ChoiceGroup, type ChoiceOption } from "@/components/ui/choice-group";
import { ConfirmDialog } from "@/features/groups/confirm-dialog";
import { FormError } from "@/features/spaces/space-forms";
import { SpaceDialog } from "@/features/spaces/space-modals";
import { useSpaceContext } from "@/features/spaces/space-provider";
import { SwatchGroup } from "@/components/ui/swatch-group";
import { SPACE_COLOR_CLASS } from "@/features/spaces/space-visuals";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { SPACE_COLORS, SPACE_GROUP_NAME_MAX, type SpaceColor } from "@/lib/spaces";
import { createSpaceGroup, deleteSpaceGroup, updateSpaceGroup, type SpaceGroup } from "@/lib/supabase/spaces";
import { cn } from "@/lib/utils";

/**
 * Ekip dosyasında gruplar = SÜZGEÇ ÇİPLERİ (docs/history/522-*; 378'deki "Öğeler | Gruplar" sekmeleri ve klasör ızgarası kalktı): dosyada Liste | Pano anahtarı,
 * altında "Tümü · N · Kampanya · Sosyal · + Grup" çipleri. Grup bir klasör değil süzgeçtir; seçili grup çipinin ⋮ menüsü yeniden adlandırma/renk/silme verir.
 * Bu dosya anahtarı, çip satırını, boş durumu, yeni grup penceresini, grup menüsünü ve seçim çubuğunu verir; liste mantığı `team-area-view.tsx`'tedir.
 */

/** `folder`: etkin grup süzgecinin kimliği; `null` = Tümü. */
export interface GroupNav {
  folder: string | null;
}

/** Liste | Pano anahtarı (segmentli, tam genişlik telefonda). `board` boşsa (dosyada pano yok) Pano'ya basınca pano oluşturma açılır. */
export function FileViewToggle({ view, onView, boardDisabled }: { view: "list" | "board"; onView: (view: "list" | "board") => void; boardDisabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <ChoiceGroup<"list" | "board">
      variant="segmented"
      ariaLabel={t("tf.viewMode.aria")}
      value={view}
      onChange={onView}
      testId="area-view-toggle"
      className="min-w-0 flex-1 md:max-w-56 md:flex-none [&>button]:min-h-11 md:[&>button]:min-h-9"
      options={[
        { key: "list", label: t("tf.viewMode.list"), icon: ListChecks, attrs: { "data-area-view": "list" } },
        { key: "board", label: t("tf.viewMode.board"), icon: Presentation, disabled: boardDisabled, hint: boardDisabled ? t("tf.viewMode.noBoard") : undefined, attrs: { "data-area-view": "board" } },
      ]}
    />
  );
}

/** Grup süzgeç çipleri: Tümü + gruplar (+ "Bekleyen") + "+ Grup"; seçili grupta ⋮ menüsü. */
export function GroupChipRow({
  groups,
  active,
  counts,
  total,
  waiting,
  canAdd,
  onPick,
  onNew,
  onMenu,
}: {
  groups: SpaceGroup[];
  active: string;
  counts: Map<string, number>;
  total: number;
  waiting: number;
  canAdd: boolean;
  onPick: (key: string) => void;
  onNew: () => void;
  onMenu: (groupId: string) => void;
}) {
  const { t } = useTranslation();
  const options: ChoiceOption<string>[] = [
    { key: ALL_GROUPS, label: `${t("common.all")} · ${total}`, attrs: { "data-area-filter": "all" } },
    ...groups.map((group) => ({ key: group.id, label: `${group.name} · ${counts.get(group.id) ?? 0}`, attrs: { "data-area-filter": "group", "data-area-group": group.id } })),
    ...(waiting > 0 ? [{ key: WAITING_FILTER, label: `${t("tc.file.waiting")} · ${waiting}`, attrs: { "data-area-filter": "waiting" } }] : []),
  ];
  const activeGroup = groups.find((group) => group.id === active);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="area-filters">
      <ChoiceGroup<string> variant="pill" ariaLabel={t("tf.chip.aria")} value={active} onChange={onPick} options={options} className="min-w-0" />
      {canAdd && (
        <Button type="button" variant="ghost" size="sm" onClick={onNew} className="h-11 gap-1.5 md:h-9" data-area-folder-new="">
          <FolderPlus size={16} aria-hidden />
          {t("tf.chip.newGroup")}
        </Button>
      )}
      {activeGroup && (
        <button type="button" onClick={() => onMenu(activeGroup.id)} aria-label={t("tf.folder.menu")} data-area-folder-menu="" className="grid h-11 w-11 shrink-0 place-items-center rounded-sm text-text-secondary hover:bg-surface-soft md:h-9 md:w-9">
          <MoreVertical size={20} aria-hidden />
        </button>
      )}
    </div>
  );
}

export const ALL_GROUPS = "all";
export const WAITING_FILTER = "waiting";

/** Renk seçici (grup renkleri = Space renkleri). */
function ColorPicker({ value, onChange, disabled }: { value: SpaceColor; onChange: (color: SpaceColor) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <SwatchGroup<SpaceColor>
      ariaLabel={t("spaces.notes.color")}
      value={value}
      disabled={disabled}
      onChange={onChange}
      options={SPACE_COLORS.map((color) => ({ key: color, label: t(`spaces.color.${color}` as TranslationKey), className: SPACE_COLOR_CLASS[color].dot, attrs: { "data-group-color": color } }))}
    />
  );
}

/** "Yeni grup" penceresi: ekranın ORTASINDA (telefonda da), ad + renk. */
export function NewGroupDialog({ onClose, onCreated }: { onClose: () => void; onCreated?: (group: SpaceGroup) => void }) {
  const { t } = useTranslation();
  const { space, groups, setGroups, userId } = useSpaceContext();
  const [name, setName] = useState("");
  const [color, setColor] = useState<SpaceColor>("primary");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !userId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const group = await createSpaceGroup(space.id, name, userId, groups.length, color);
      setGroups((list) => [...list, group]);
      onCreated?.(group);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("spaces.error.generic"));
      setBusy(false);
    }
  };
  return (
    <Modal onClose={busy ? () => undefined : onClose} labelledBy="new-group-title" overLayers centered>
      <form onSubmit={(event) => void submit(event)} className="w-full max-w-sm space-y-4 rounded-lg card-flat p-5" data-testid="new-group-form">
        <div className="space-y-1">
          <h2 id="new-group-title" className="font-display text-h3 font-bold text-text">
            {t("tf.new.title")}
          </h2>
          <p className="text-small text-text-secondary">{t("tf.new.hint")}</p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="new-group-name" className="text-label font-semibold text-text">
            {t("spaces.groups.nameLabel")}
          </label>
          <input id="new-group-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={SPACE_GROUP_NAME_MAX} placeholder={t("spaces.groups.newPlaceholder")} className={cn(fieldInputClassName, "h-12")} data-new-group-name="" />
        </div>
        <div className="space-y-1.5">
          <span className="text-label font-semibold text-text">{t("spaces.notes.color")}</span>
          <ColorPicker value={color} onChange={setColor} disabled={busy} />
        </div>
        <FormError message={error} />
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-12 flex-1" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" className="h-12 flex-1" disabled={busy || !name.trim()} data-new-group-create="">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : t("tf.new.create")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Grup ⋮ menüsü: yeniden adlandır, renk, öğeleri seç, grubu sil (öğeler silinmez). */
export function GroupMenuDialog({
  group,
  count,
  onClose,
  onSelect,
  onDeleted,
}: {
  group: SpaceGroup;
  count: number;
  onClose: () => void;
  onSelect: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const { setGroups, setItems, caps } = useSpaceContext();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(group.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("spaces.error.generic"));
    } finally {
      setBusy(false);
    }
  };
  const rename = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    void run(async () => {
      const updated = await updateSpaceGroup(group.id, { name });
      setGroups((list) => list.map((entry) => (entry.id === group.id ? updated : entry)));
      setRenaming(false);
    });
  };
  const recolor = (color: SpaceColor) =>
    void run(async () => {
      const updated = await updateSpaceGroup(group.id, { color });
      setGroups((list) => list.map((entry) => (entry.id === group.id ? updated : entry)));
    });
  const remove = () =>
    void run(async () => {
      await deleteSpaceGroup(group.id);
      setGroups((list) => list.filter((entry) => entry.id !== group.id));
      // Sunucu `on delete set null`: öğeler gruptan çıkar, silinmez.
      setItems((list) => list.map((item) => (item.groupId === group.id ? { ...item, groupId: null } : item)));
      onDeleted();
    });

  const row = (key: string, icon: ReactNode, label: string, hint: string | null, onClick: () => void, danger = false) => (
    <li key={key}>
      <button type="button" onClick={onClick} disabled={busy} data-group-menu-item={key} className={cn("flex min-h-14 w-full items-center gap-4 rounded-sm px-2 text-left text-body font-semibold hover:bg-surface-soft disabled:opacity-50", danger ? "text-danger hover:bg-danger-soft" : "text-text")}>
        <span aria-hidden className="shrink-0">
          {icon}
        </span>
        <span className="min-w-0">
          <span className="block">{label}</span>
          {hint && <span className="block text-small font-normal text-text-muted">{hint}</span>}
        </span>
      </button>
    </li>
  );

  if (confirmDelete) {
    return (
      <ConfirmDialog
        id="group-delete"
        title={t("spaces.groups.deleteTitle", { name: group.name })}
        body={t("spaces.groups.deleteBody")}
        confirmLabel={t("spaces.groups.deleteConfirm")}
        danger
        busy={busy}
        error={error}
        overLayers
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    );
  }

  return (
    <SpaceDialog title={group.name} eyebrow={t("spaces.groups.count", { count })} onClose={onClose} busy={busy} formTestId="group-menu">
      <div className="space-y-2" data-testid="group-menu-body">
        {renaming ? (
          <form onSubmit={rename} className="flex gap-2" data-group-rename-form="">
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={SPACE_GROUP_NAME_MAX} aria-label={t("spaces.groups.nameLabel")} className={cn(fieldInputClassName, "h-12 min-w-0 flex-1")} data-group-rename-input="" />
            <Button type="submit" className="h-12" disabled={busy || !name.trim()}>
              {t("common.save")}
            </Button>
          </form>
        ) : (
          <ul className="-mx-1">
            {caps.edit && row("rename", <Pencil size={24} />, t("tf.folder.rename"), null, () => setRenaming(true))}
            {caps.edit && (
              <li className="flex items-start gap-4 px-2 py-3" data-group-menu-item="color">
                <Palette size={24} aria-hidden className="mt-0.5 shrink-0 text-text" />
                <div className="min-w-0 space-y-3">
                  <span className="block text-body font-semibold text-text">{t("spaces.notes.color")}</span>
                  <ColorPicker value={group.color} onChange={recolor} disabled={busy} />
                </div>
              </li>
            )}
            {row("select", <ListChecks size={24} />, t("tf.folder.select"), null, onSelect)}
            {caps.edit && <li aria-hidden className="my-1 h-px bg-border-soft" />}
            {caps.edit && row("delete", <Trash2 size={24} />, t("tf.folder.delete"), t("tf.folder.deleteHint"), () => setConfirmDelete(true), true)}
          </ul>
        )}
        <FormError message={error} />
      </div>
    </SpaceDialog>
  );
}

export interface BarAction {
  key: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  tone?: "primary" | "danger";
  disabled?: boolean;
}

/** Seçim kipinin alt çubuğu: sayı + Tümünü seç + eylemler (mockup G4 / G3-5). Eylemler etiketli düğmelerdir. */
export function SelectionBar({ count, allSelected, onAll, onClose, actions }: { count: number; allSelected: boolean; onAll: () => void; onClose: () => void; actions: BarAction[] }) {
  const { t } = useTranslation();
  return (
    <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 pt-2 md:bottom-4" data-testid="area-select-bar" data-keyboard-hide="">
      <div className="mx-auto max-w-xl space-y-2 rounded-lg card-flat p-2.5 shadow-pop">
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={onClose} aria-label={t("tf.select.close")} className="grid h-10 w-10 shrink-0 place-items-center rounded-sm text-text-secondary hover:bg-surface-soft" data-select-close="">
            <span aria-hidden className="text-h3 leading-none">
              ×
            </span>
          </button>
          <span className="min-w-0 flex-1 truncate text-small font-semibold text-text" data-select-count="" aria-live="polite">
            {t("tf.select.count", { count })}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={onAll} data-select-all="">
            {t(allSelected ? "tf.select.none" : "tf.select.all")}
          </Button>
        </div>
        <div className="flex gap-1.5" role="toolbar" aria-label={t("tf.select.actions")}>
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              onClick={action.onClick}
              disabled={action.disabled}
              data-select-action={action.key}
              className={cn(
                "flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg border px-1 text-caption font-semibold transition-colors disabled:opacity-50",
                action.tone === "primary" ? "border-primary bg-primary text-primary-foreground" : action.tone === "danger" ? "border-border-soft bg-surface text-danger hover:bg-danger-soft" : "border-border-soft bg-surface text-text hover:bg-surface-soft",
              )}
            >
              <span aria-hidden>{action.icon}</span>
              <span className="max-w-full truncate">{action.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Etkin grup süzgeci silinen/olmayan bir gruba işaret ediyorsa Tümü'ne döner. */
export function useValidFolder(nav: GroupNav, groups: SpaceGroup[], setNav: (nav: GroupNav) => void) {
  useEffect(() => {
    if (nav.folder && !groups.some((group) => group.id === nav.folder)) setNav({ folder: null });
  }, [nav, groups, setNav]);
}
