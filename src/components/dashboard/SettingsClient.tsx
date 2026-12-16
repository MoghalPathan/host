"use client";

// Account settings: display name, password change and password-confirmed account deletion.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  LockKeyhole,
  Trash2,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react";
import type { ApiErrorBody, AuthUser } from "@/lib/dto";
import { cx, formatDate } from "@/lib/format";

function errorOf(data: unknown, fallback: string): string {
  const body = data as ApiErrorBody | null;
  return body?.error?.message || fallback;
}

function errorCodeOf(data: unknown): string | null {
  const body = data as ApiErrorBody | null;
  return body?.error?.code ?? null;
}

export function SettingsClient({ user }: { user: AuthUser }) {
  const router = useRouter();

  // Profile
  const [name, setName] = useState(user.name);
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameNotice, setNameNotice] = useState<string | null>(null);

  // Password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  // Delete account
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!deleteOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !deleting) setDeleteOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [deleteOpen, deleting]);

  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingName) return;
    setNameError(null);
    setNameNotice(null);
    const clean = name.trim().replace(/\s+/g, " ");
    if (clean.length === 0) {
      setNameError("Enter your name.");
      return;
    }
    if (Array.from(clean).length > 60) {
      setNameError("Name must be 60 characters or fewer.");
      return;
    }
    if (clean === user.name) {
      setNameNotice("That’s already your current name.");
      return;
    }
    setSavingName(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "profile", name: clean }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setNameError(errorOf(data, `Could not save your name (HTTP ${res.status}).`));
        setSavingName(false);
        return;
      }
      const updated = (data as { user?: AuthUser } | null)?.user;
      if (updated) setName(updated.name);
      setNameNotice("Name updated. It appears on the dashboard and on any showcase stories you publish.");
      setSavingName(false);
      router.refresh();
    } catch {
      setNameError("Couldn’t reach the server. Check your connection and try again.");
      setSavingName(false);
    }
  }

  async function savePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingPassword) return;
    setPasswordError(null);
    setPasswordNotice(null);
    if (currentPassword.length === 0) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords don’t match.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("Choose a password that differs from the current one.");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "password",
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const code = errorCodeOf(data);
        const message = errorOf(data, `Could not change your password (HTTP ${res.status}).`);
        setPasswordError(code === "invalid_current_password" ? "Current password is incorrect." : message);
        setSavingPassword(false);
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNotice("Password changed. Every other session on your account was signed out — this one stays signed in.");
      setSavingPassword(false);
    } catch {
      setPasswordError("Couldn’t reach the server. Check your connection and try again.");
      setSavingPassword(false);
    }
  }

  async function deleteAccount(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (deleting) return;
    setDeleteError(null);
    if (deletePassword.length === 0) {
      setDeleteError("Enter your password to confirm.");
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: deletePassword }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setDeleteError(errorOf(data, `Could not delete the account (HTTP ${res.status}).`));
        setDeleting(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setDeleteError("Couldn’t reach the server. Check your connection and try again.");
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Profile */}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-line px-5 py-4">
          <UserRound className="h-4 w-4 text-muted" aria-hidden="true" />
          <div>
            <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
              Profile
            </h2>
            <p className="mt-1 text-[12px] text-muted">How your account is identified in the console.</p>
          </div>
        </div>

        <form onSubmit={saveProfile} className="space-y-5 px-5 py-5 sm:px-6 sm:py-6" noValidate>
          {nameNotice ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-[2px] border border-good/25 bg-good-soft px-3.5 py-3 text-[13px] leading-relaxed text-good"
            >
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{nameNotice}</span>
            </div>
          ) : null}
          {nameError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[2px] border border-bad/25 bg-bad-soft px-3.5 py-3 text-[13px] leading-relaxed text-bad"
            >
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{nameError}</span>
            </div>
          ) : null}

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-name" className="label">
                Display name
              </label>
              <input
                id="settings-name"
                type="text"
                autoComplete="name"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={savingName}
                className="input"
              />
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                Shown in the sidebar and credited on showcase stories you publish.
              </p>
            </div>
            <div>
              <label htmlFor="settings-email" className="label">
                Email
              </label>
              <input
                id="settings-email"
                type="email"
                value={user.email}
                readOnly
                disabled
                className="input cursor-not-allowed opacity-60"
              />
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                Used to sign in. Changing your email isn’t supported yet. Member since {formatDate(user.created_at)}.
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={savingName} className="btn btn-accent h-10 px-5">
              {savingName ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                "Save name"
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Password */}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-line px-5 py-4">
          <LockKeyhole className="h-4 w-4 text-muted" aria-hidden="true" />
          <div>
            <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
              Password
            </h2>
            <p className="mt-1 text-[12px] text-muted">
              Changing your password signs out every other session on your account.
            </p>
          </div>
        </div>

        <form onSubmit={savePassword} className="space-y-5 px-5 py-5 sm:px-6 sm:py-6" noValidate>
          {passwordNotice ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-[2px] border border-good/25 bg-good-soft px-3.5 py-3 text-[13px] leading-relaxed text-good"
            >
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{passwordNotice}</span>
            </div>
          ) : null}
          {passwordError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[2px] border border-bad/25 bg-bad-soft px-3.5 py-3 text-[13px] leading-relaxed text-bad"
            >
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{passwordError}</span>
            </div>
          ) : null}

          <div className="max-w-md">
            <label htmlFor="settings-current-password" className="label">
              Current password
            </label>
            <input
              id="settings-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              disabled={savingPassword}
              className="input"
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-new-password" className="label">
                New password
              </label>
              <input
                id="settings-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={savingPassword}
                placeholder="At least 8 characters"
                className="input"
              />
            </div>
            <div>
              <label htmlFor="settings-confirm-password" className="label">
                Confirm new password
              </label>
              <input
                id="settings-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={savingPassword}
                className="input"
              />
            </div>
          </div>

          <p className="flex items-start gap-2 text-[12px] leading-relaxed text-muted">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-2" aria-hidden="true" />
            There is no password reset by email yet — keep this password somewhere safe. API keys are separate and are
            managed on{" "}
            <Link
              href="/dashboard/keys"
              className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
            >
              API keys
            </Link>
            .
          </p>

          <div className="flex justify-end">
            <button type="submit" disabled={savingPassword} className="btn btn-accent h-10 px-5">
              {savingPassword ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Changing…
                </>
              ) : (
                "Change password"
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Danger zone */}
      <section className="overflow-hidden rounded-[2px] border border-bad/25 bg-bad-soft/30">
        <div className="px-5 py-5 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:px-6">
          <div>
            <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-bad uppercase">
              Delete account
            </h2>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
              Permanently removes your account, all API keys, every other session, your request logs and usage history,
              and any showcase stories you published. This cannot be undone.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeletePassword("");
              setDeleteError(null);
              setDeleteOpen(true);
            }}
            className="btn btn-danger mt-4 h-10 shrink-0 px-4 sm:mt-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete account…
          </button>
        </div>
      </section>

      {/* Delete modal */}
      {deleteOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <button
            type="button"
            aria-label="Close delete dialog"
            onClick={() => (deleting ? undefined : setDeleteOpen(false))}
            className="absolute inset-0 cursor-default bg-black/75 backdrop-blur-[2px]"
          />
          <form
            onSubmit={deleteAccount}
            className="relative max-h-[92vh] w-full max-w-md animate-fade-up overflow-y-auto rounded-[2px] border border-bad/30 bg-panel p-6 shadow-[var(--shadow-float)]"
            noValidate
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-[2px] bg-bad-soft text-bad">
                <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                disabled={deleting}
                aria-label="Close"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] text-muted transition hover:bg-white/[0.06] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <h2 id="delete-account-title" className="mt-4 font-serif text-[28px] leading-[1.05] tracking-[0.01em] text-ink">
              Delete this account for good?
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
              This is immediate and irreversible. Everything tied to{" "}
              <span className="font-medium text-ink">{user.email}</span> is removed:
            </p>
            <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-ink-soft">
              {[
                "All API keys stop working at once",
                "Request logs, usage history and charts are deleted",
                "Showcase stories you published are removed",
                "Every session is signed out",
              ].map((item) => (
                <li key={item} className="flex gap-2.5">
                  <span className="mt-[9px] h-1 w-1.5 shrink-0 bg-bad/70" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>

            <label htmlFor="delete-password" className="label mt-5">
              Confirm with your password
            </label>
            <input
              id="delete-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              disabled={deleting}
              className="input"
            />

            {deleteError ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-[2px] border border-bad/25 bg-bad-soft px-3.5 py-3 text-[13px] leading-relaxed text-bad"
              >
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{deleteError}</span>
              </div>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                disabled={deleting}
                className={cx("btn btn-outline h-10 px-4")}
              >
                Keep my account
              </button>
              <button type="submit" disabled={deleting} className="btn btn-danger h-10 px-5">
                {deleting ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Deleting…
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete forever
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
