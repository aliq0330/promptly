"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera } from "@/components/icons/camera";
import { X } from "@/components/icons/x";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { INTEREST_OPTION_LABELS, INTEREST_OPTIONS } from "@/features/profile/interest-options";
import { useAuth } from "@/features/auth/auth-provider";
import { useOwnProfile } from "@/features/auth/own-profile-provider";
import { useTranslation } from "@/lib/i18n/language-provider";
import {
  normalizeUsername,
  usernameCanFinish,
  usernameFormat,
  usernameStatus,
  usernameSuggestions,
  USERNAME_MAX,
  type UsernameCheck,
} from "@/lib/first-run-setup";
import { isUsernameTaken, updateOwnProfile, updateOwnUsername, uploadAvatar } from "@/lib/supabase/profiles";
import { imageSourceProblem } from "@/lib/image-processing";
import { cn, profileHref } from "@/lib/utils";
import { usePhoneDuplicateClass } from "@/components/layout/phone-title";

const BIO_MAX_LENGTH = 200;
const DISPLAY_NAME_MAX_LENGTH = 40;
const USERNAME_CHECK_DELAY_MS = 350;

/**
 * Real, working profile editor — edits the signed-in user's real `profiles`
 * row (`updateOwnProfile`) and, if a new photo was picked, really uploads
 * it to the `avatars` Storage bucket (Bölüm 20): genuinely persisted,
 * visible to every visitor. The username is editable here too (same
 * `updateOwnUsername` + live availability check as Ayarlar → Hesap and the
 * first-run setup); it is saved first so a taken name fails before any upload.
 */
export default function EditProfilePage() {
  const { t } = useTranslation();
  const duplicate = usePhoneDuplicateClass(t("profile.editProfileHeading"));
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { profile: ownProfile, loading: ownProfileLoading, setProfile: setOwnProfile } = useOwnProfile();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameCheck, setUsernameCheck] = useState<UsernameCheck>("idle");
  const [bio, setBio] = useState("");
  const [website, setWebsite] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [synced, setSynced] = useState(false);

  // The form's `useState`s above start empty, before the real profile has
  // necessarily finished loading — this effect seeds the form the first
  // time it becomes available.
  useEffect(() => {
    if (!ownProfile || synced) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time seed of the form from the real profile once it loads, not a cascading update
    setDisplayName(ownProfile.displayName);
    setUsername(ownProfile.username);
    setBio(ownProfile.bio ?? "");
    setWebsite(ownProfile.website ?? "");
    setInterests(ownProfile.interests ?? []);
    setAvatarUrl(ownProfile.avatarUrl);
    setSynced(true);
  }, [ownProfile, synced]);

  const currentUsername = ownProfile?.username ?? "";

  // Canlı "alınmış mı?" (gecikmeli). Biçim yerelde denetlenir; kişinin kendi adı sorgulanmaz.
  useEffect(() => {
    if (!user || usernameFormat(username) !== "valid" || username === currentUsername) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sorgulanacak bir şey yok: denetimi sıfırla
      setUsernameCheck("idle");
      return;
    }
    setUsernameCheck("checking");
    let cancelled = false;
    const timer = setTimeout(() => {
      isUsernameTaken(username, user.id)
        .then((taken) => {
          if (!cancelled) setUsernameCheck(taken ? "taken" : "free");
        })
        .catch((err: unknown) => {
          console.error("edit-profile isUsernameTaken", err);
          if (!cancelled) setUsernameCheck("error");
        });
    }, USERNAME_CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, currentUsername, user]);

  const usernameState = usernameStatus(username, usernameCheck, currentUsername);
  const usernameMessage = useMemo(() => {
    switch (usernameState) {
      case "empty":
        return { tone: "hint" as const, text: t("firstRun.usernameHint") };
      case "short":
        return { tone: "bad" as const, text: t("firstRun.usernameShort") };
      case "invalid":
        return { tone: "bad" as const, text: t("firstRun.usernameInvalid") };
      case "checking":
        return { tone: "hint" as const, text: t("firstRun.usernameChecking") };
      case "taken": {
        const [a, b] = usernameSuggestions(username);
        return { tone: "bad" as const, text: t("firstRun.usernameTaken", { name: `@${username}`, a, b }) };
      }
      default:
        return username === currentUsername
          ? { tone: "hint" as const, text: t("profile.usernameChangeHint") }
          : { tone: "good" as const, text: t("firstRun.usernameAvailable", { name: `@${username}` }) };
    }
  }, [usernameState, username, currentUsername, t]);

  async function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    // A heavy photo is fine (shrunk automatically on upload); only an absurdly large file is turned away.
    const heavy = imageSourceProblem(file);
    if (heavy) {
      setAvatarError(heavy);
      event.target.value = "";
      return;
    }
    setAvatarUrl(URL.createObjectURL(file));
    setAvatarFile(file);
    setAvatarError(null);
  }

  function toggleInterest(interest: string) {
    setInterests((prev) =>
      prev.includes(interest) ? prev.filter((item) => item !== interest) : [...prev, interest],
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setNameError(t("profile.displayNameEmptyError"));
      return;
    }
    setNameError(null);
    if (!user || !ownProfile) return;
    const usernameChanged = username !== ownProfile.username;
    if (usernameChanged && !usernameCanFinish(usernameState)) return;

    setSaveError(null);
    setIsSaving(true);
    try {
      // Kullanıcı adı önce: alınmışsa görsel yüklenmeden hata verir.
      if (usernameChanged) await updateOwnUsername(user.id, username);
      let uploadedAvatarUrl: string | null | undefined;
      if (avatarFile) {
        uploadedAvatarUrl = await uploadAvatar(user.id, avatarFile);
      } else if (avatarUrl === null) {
        uploadedAvatarUrl = null;
      }
      const updated = await updateOwnProfile(user.id, {
        displayName: trimmedName,
        bio: bio.trim() || null,
        website: website.trim() || null,
        interests,
        avatarUrl: uploadedAvatarUrl,
      });
      setOwnProfile(updated);
      router.push(profileHref(updated));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t("profile.saveFailed"));
      setIsSaving(false);
    }
  }

  if (authLoading || (user && ownProfileLoading)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center text-small text-text-muted">{t("common.loading")}</div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{t("auth.loginRequiredTitle")}</h1>
        <p className="mb-4 text-small text-text-muted">{t("profile.loginRequiredToEditBody")}</p>
        <Link
          href="/login"
          className="inline-flex h-9 items-center rounded-sm bg-primary px-4 text-small font-medium text-primary-foreground hover:bg-primary-dark"
        >
          {t("common.login")}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-3 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
      <h1 className={cn("mb-1 text-h1 font-bold text-text", duplicate)}>{t("profile.editProfileHeading")}</h1>
      <p className="mb-6 text-small text-text-muted">
        {t("profile.editProfileHint")}
      </p>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="flex items-center gap-4">
          <Avatar src={avatarUrl} alt={displayName || t("profile.you")} size={80} />
          <div className="space-y-1.5">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-9 items-center gap-1.5 rounded-sm border border-border bg-transparent px-3 text-small font-medium text-text transition-colors hover:bg-accent-surface"
              >
                <Camera size={16} />
                {t("profile.changePhoto")}
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarUrl(null);
                    setAvatarFile(null);
                  }}
                  className="flex h-9 items-center gap-1.5 rounded-sm px-2 text-small font-medium text-text-muted transition-colors hover:text-text"
                >
                  <X size={16} />
                  {t("common.remove")}
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarChange}
              className="hidden"
            />
            {avatarError && <p className="text-caption text-danger">{avatarError}</p>}
          </div>
        </div>

        <div>
          <label htmlFor="edit-username" className="mb-1.5 block text-small font-medium text-text">
            {t("profile.usernameLabel")}
          </label>
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-small text-text-muted">
              @
            </span>
            <input
              id="edit-username"
              type="text"
              value={username}
              onChange={(event) => {
                setSaveError(null);
                setUsername(normalizeUsername(event.target.value));
              }}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={USERNAME_MAX}
              aria-invalid={usernameMessage.tone === "bad"}
              aria-describedby="edit-username-status"
              className={cn(
                "h-10 w-full rounded-sm border bg-background pl-7 pr-3 text-small text-text",
                usernameMessage.tone === "bad" ? "border-danger" : "border-border",
              )}
            />
          </div>
          <p
            id="edit-username-status"
            role="status"
            className={cn(
              "mt-1 text-caption",
              usernameMessage.tone === "bad" ? "text-danger" : usernameMessage.tone === "good" ? "text-success" : "text-text-muted",
            )}
          >
            {usernameMessage.text}
          </p>
        </div>

        <div>
          <label htmlFor="edit-display-name" className="mb-1.5 block text-small font-medium text-text">
            {t("profile.displayNameLabel")}
          </label>
          <input
            id="edit-display-name"
            type="text"
            required
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            className={cn(
              "h-10 w-full rounded-sm border bg-background px-3 text-small text-text",
              nameError ? "border-danger" : "border-border",
            )}
          />
          {nameError && <p className="mt-1 text-caption text-danger">{nameError}</p>}
        </div>

        <div>
          <label htmlFor="edit-bio" className="mb-1.5 flex items-center justify-between text-small font-medium text-text">
            {t("profile.bioLabel")}
            <span className="text-caption font-normal text-text-muted">
              {bio.length}/{BIO_MAX_LENGTH}
            </span>
          </label>
          <textarea
            id="edit-bio"
            rows={3}
            maxLength={BIO_MAX_LENGTH}
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            placeholder={t("profile.bioPlaceholder")}
            className="w-full resize-none rounded-sm card-inset px-3 py-2 text-small text-text placeholder:text-text-muted shadow-xs transition-colors duration-200 ease-soft hover:border-border-strong focus:border-primary/60"
          />
        </div>

        <div>
          <label htmlFor="edit-website" className="mb-1.5 block text-small font-medium text-text">
            {t("profile.websiteLabel")} <span className="text-text-muted">({t("common.optional")})</span>
          </label>
          <input
            id="edit-website"
            type="text"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
            placeholder={t("profile.websitePlaceholder")}
            className="h-10 w-full rounded-sm card-inset px-3 text-small text-text placeholder:text-text-muted shadow-xs transition-colors duration-200 ease-soft hover:border-border-strong focus:border-primary/60"
          />
        </div>

        <div>
          <label className="mb-2 block text-small font-medium text-text">{t("profile.creativeInterests")}</label>
          <div className="flex flex-wrap gap-1.5">
            {INTEREST_OPTIONS.map((interest) => {
              const active = interests.includes(interest);
              return (
                <button
                  key={interest}
                  type="button"
                  onClick={() => toggleInterest(interest)}
                  className={cn(
                    "min-h-9 rounded-sm border px-3 py-1 text-small font-medium transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface text-text-muted hover:text-text",
                  )}
                >
                  {t(INTEREST_OPTION_LABELS[interest])}
                </button>
              );
            })}
          </div>
        </div>

        {saveError && <p className="text-small text-danger">{saveError}</p>}

        <div className="flex gap-2 pt-2">
          <Button type="submit" disabled={isSaving || !usernameCanFinish(usernameState)}>
            {isSaving ? t("common.saving") : t("common.save")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.push(ownProfile ? profileHref(ownProfile) : "/")}
          >
            {t("common.cancelAction")}
          </Button>
        </div>
      </form>
    </div>
  );
}
