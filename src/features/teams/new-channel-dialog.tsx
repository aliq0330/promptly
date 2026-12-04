"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { fieldLabelClassName, Input, Select } from "@/components/ui/field";
import { SpaceDialog } from "@/features/spaces/space-modals";
import { useTranslation } from "@/lib/i18n/language-provider";
import { createTeamChannel, listTeamSpaces, type AccessEntry, type TeamActionError, type TeamSpaceRow } from "@/lib/supabase/teams";
import { AccessEditor } from "./admin/access-editor";

type ChannelMode = "open" | "private" | "space";

/** Yeni kanal penceresi (docs/history/353-*; Sohbet sekmesi kalkınca Ekip bilgisindeki "Kanal ekle" bunu sohbet ekranında açar, docs/history/488-*). */
export function NewChannelDialog({ teamId, onClose, onCreated }: { teamId: string; onClose: () => void; onCreated: (name: string) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<ChannelMode>("open");
  const [space, setSpace] = useState("");
  const [spaces, setSpaces] = useState<TeamSpaceRow[]>([]);
  const [posting, setPosting] = useState<"members" | "admins">("members");
  const [notify, setNotify] = useState<"all" | "mentions" | "none">("mentions");
  const [entries, setEntries] = useState<AccessEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listTeamSpaces(teamId, 0).then((page) => setSpaces(page.items.filter((s) => !s.isLibrary)), () => undefined);
  }, [teamId]);

  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!slug) {
      setError(t("tm.error.channel_invalid"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createTeamChannel(teamId, { name: slug, description: description.trim(), mode, space: mode === "space" ? space || null : null, posting, notify, entries: mode === "private" ? entries : [] });
      onCreated(slug);
    } catch (e) {
      setError((e as TeamActionError).message);
      setBusy(false);
    }
  };

  return (
    <SpaceDialog
      title={t("tm.chat.newChannel")}
      onClose={onClose}
      busy={busy}
      wide
      onSubmit={(event) => void submit(event)}
      formTestId="team-new-channel-form"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={busy || !slug || (mode === "space" && !space)}>
            {t("tm.chat.createChannel")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="channel-name" className={fieldLabelClassName}>
            {t("tm.chat.channelName")}
          </label>
          <Input id="channel-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" placeholder="tasarim" />
          {slug && <p className="mt-1 text-caption text-text-muted">#{slug}</p>}
        </div>
        <div>
          <label htmlFor="channel-desc" className={fieldLabelClassName}>
            {t("tm.chat.channelDescription")}
          </label>
          <Input id="channel-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} />
        </div>
        <div>
          <span className={fieldLabelClassName}>{t("tm.chat.whoJoins")}</span>
          <ChoiceGroup<ChannelMode>
            ariaLabel={t("tm.chat.whoJoins")}
            variant="segmented"
            showHint
            value={mode}
            onChange={setMode}
            options={[
              { key: "open", label: t("tm.chat.mode.open"), hint: t("tm.chat.mode.openHint") },
              { key: "private", label: t("tm.chat.mode.private"), hint: t("tm.chat.mode.privateHint") },
            ]}
          />
        </div>
        {mode === "space" && (
          <Select value={space} onChange={(e) => setSpace(e.target.value)} aria-label={t("tm.chat.pickSpace")}>
            <option value="">{t("tm.chat.pickSpace")}</option>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </Select>
        )}
        {mode === "private" && <AccessEditor teamId={teamId} entries={entries} onChange={setEntries} levels={false} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className={fieldLabelClassName}>{t("tm.chat.posting")}</span>
            <ChoiceGroup<"members" | "admins"> ariaLabel={t("tm.chat.posting")} variant="segmented" value={posting} onChange={setPosting} options={[{ key: "members", label: t("tm.chat.posting.members") }, { key: "admins", label: t("tm.chat.posting.admins") }]} />
          </div>
          <div>
            <span className={fieldLabelClassName}>{t("tm.chat.notify")}</span>
            <ChoiceGroup<"all" | "mentions" | "none"> ariaLabel={t("tm.chat.notify")} variant="segmented" value={notify} onChange={setNotify} options={[{ key: "all", label: t("tm.chat.notify.all") }, { key: "mentions", label: t("tm.chat.notify.mentions") }, { key: "none", label: t("tm.chat.notify.none") }]} />
          </div>
        </div>
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
      </div>
    </SpaceDialog>
  );
}

