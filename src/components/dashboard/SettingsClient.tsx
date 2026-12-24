"use client";

// Account settings: display name, password change, two-factor authentication, active sessions
// and password-confirmed account deletion.

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Check,
  CircleAlert,
  CircleCheck,
  Copy,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Trash2,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react";
import type { ApiErrorBody, AuthUser, SessionView, TwoFactorStatus } from "@/lib/dto";
import { cx, formatDate, formatDateTime } from "@/lib/format";

function errorOf(data: unknown, fallback: string): string {
  const body = data as ApiErrorBody | null;
  return body?.error?.message || fallback;
}

function errorCodeOf(data: unknown): string | null {
  const body = data as ApiErrorBody | null;
  return body?.error?.code ?? null;
}

/** Friendly label for the stored User-Agent; the raw string stays available in a tooltip. */
function describeUserAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : /curl\//i.test(ua)
            ? "curl"
            : null;
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  const label = [browser, os].filter(Boolean).join(" · ");
  return label || ua.slice(0, 64);
}

interface TotpSetupData {
  secret: string;
  otpauth_uri: string;
  qr_data_url: string;
}

export function SettingsClient({
  user,
  initialSessions,
  initialTwoFactor,
}: {
  user: AuthUser;
  initialSessions: SessionView[];
  initialTwoFactor: TwoFactorStatus;
}) {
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

  // Two-factor authentication
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(initialTwoFactor.enabled);
  const [recoveryRemaining, setRecoveryRemaining] = useState(initialTwoFactor.recovery_codes_remaining);
  const [twoFactorPassword, setTwoFactorPassword] = useState("");
  const [twoFactorBusy, setTwoFactorBusy] = useState<"setup" | "confirm" | "disable" | "codes" | null>(null);
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);
  const [twoFactorNotice, setTwoFactorNotice] = useState<string | null>(null);
  const [setup, setSetup] = useState<TotpSetupData | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [revealedCodes, setRevealedCodes] = useState<string[] | null>(null);
  const [codesCopied, setCodesCopied] = useState(false);

  // Active sessions
  const [sessions, setSessions] = useState<SessionView[]>(initialSessions);
  const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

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

  async function startTwoFactor(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (twoFactorBusy) return;
    setTwoFactorError(null);
    setTwoFactorNotice(null);
    setRevealedCodes(null);
    if (twoFactorPassword.length === 0) {
      setTwoFactorError("Enter your password to continue.");
      return;
    }
    setTwoFactorBusy("setup");
    try {
      const res = await fetch("/api/account/2fa/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: twoFactorPassword }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const code = errorCodeOf(data);
        setTwoFactorError(
          code === "invalid_current_password"
            ? "Current password is incorrect."
            : errorOf(data, `Could not start two-factor setup (HTTP ${res.status}).`),
        );
        setTwoFactorBusy(null);
        return;
      }
      const next = data as TotpSetupData | null;
      if (!next?.qr_data_url || !next.secret) {
        setTwoFactorError("The server returned an unexpected setup response. Try again.");
        setTwoFactorBusy(null);
        return;
      }
      setSetup(next);
      setConfirmCode("");
      setTwoFactorPassword("");
      setTwoFactorBusy(null);
    } catch {
      setTwoFactorError("Couldn’t reach the server. Check your connection and try again.");
      setTwoFactorBusy(null);
    }
  }

  async function confirmTwoFactor(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (twoFactorBusy) return;
    setTwoFactorError(null);
    setTwoFactorNotice(null);
    const clean = confirmCode.trim();
    if (!/^\d{6}$/.test(clean.replace(/[\s-]/g, ""))) {
      setTwoFactorError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setTwoFactorBusy("confirm");
    try {
      const res = await fetch("/api/account/2fa/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: clean }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setTwoFactorError(errorOf(data, `Could not confirm the code (HTTP ${res.status}).`));
        setTwoFactorBusy(null);
        return;
      }
      const codes = (data as { recovery_codes?: string[] } | null)?.recovery_codes ?? [];
      setTwoFactorEnabled(true);
      setRecoveryRemaining(codes.length);
      setRevealedCodes(codes);
      setSetup(null);
      setConfirmCode("");
      setCodesCopied(false);
      setTwoFactorNotice("Two-factor authentication is on. Save your recovery codes — they are shown only once.");
      setTwoFactorBusy(null);
    } catch {
      setTwoFactorError("Couldn’t reach the server. Check your connection and try again.");
      setTwoFactorBusy(null);
    }
  }

  async function disableTwoFactor() {
    if (twoFactorBusy) return;
    setTwoFactorError(null);
    setTwoFactorNotice(null);
    if (twoFactorPassword.length === 0) {
      setTwoFactorError("Enter your password to turn off two-factor authentication.");
      return;
    }
    setTwoFactorBusy("disable");
    try {
      const res = await fetch("/api/account/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: twoFactorPassword }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const code = errorCodeOf(data);
        setTwoFactorError(
          code === "invalid_current_password"
            ? "Current password is incorrect."
            : errorOf(data, `Could not turn off two-factor authentication (HTTP ${res.status}).`),
        );
        setTwoFactorBusy(null);
        return;
      }
      setTwoFactorEnabled(false);
      setRecoveryRemaining(0);
      setRevealedCodes(null);
      setSetup(null);
      setTwoFactorPassword("");
      setCodesCopied(false);
      setTwoFactorNotice("Two-factor authentication is off. Sign-in codes are no longer required.");
      setTwoFactorBusy(null);
    } catch {
      setTwoFactorError("Couldn’t reach the server. Check your connection and try again.");
      setTwoFactorBusy(null);
    }
  }

  async function regenerateRecoveryCodes() {
    if (twoFactorBusy) return;
    setTwoFactorError(null);
    setTwoFactorNotice(null);
    if (twoFactorPassword.length === 0) {
      setTwoFactorError("Enter your password to generate new recovery codes.");
      return;
    }
    setTwoFactorBusy("codes");
    try {
      const res = await fetch("/api/account/2fa/recovery-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: twoFactorPassword }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const code = errorCodeOf(data);
        setTwoFactorError(
          code === "invalid_current_password"
            ? "Current password is incorrect."
            : errorOf(data, `Could not generate recovery codes (HTTP ${res.status}).`),
        );
        setTwoFactorBusy(null);
        return;
      }
      const codes = (data as { recovery_codes?: string[] } | null)?.recovery_codes ?? [];
      setRevealedCodes(codes);
      setRecoveryRemaining(codes.length);
      setTwoFactorPassword("");
      setCodesCopied(false);
      setTwoFactorNotice("New recovery codes generated. Your previous codes no longer work.");
      setTwoFactorBusy(null);
    } catch {
      setTwoFactorError("Couldn’t reach the server. Check your connection and try again.");
      setTwoFactorBusy(null);
    }
  }

  async function copyRecoveryCodes() {
    if (!revealedCodes) return;
    try {
      await navigator.clipboard.writeText(revealedCodes.join("\n"));
      setCodesCopied(true);
    } catch {
      setTwoFactorError("Couldn’t copy automatically. Select the codes and copy them manually.");
    }
  }

  async function revokeSession(target: SessionView) {
    if (sessionBusy) return;
    setSessionError(null);
    setSessionNotice(null);
    setSessionBusy(target.id);
    try {
      const res = await fetch(`/api/account/sessions/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok && res.status !== 404) {
        setSessionError(errorOf(data, `Could not sign out that session (HTTP ${res.status}).`));
        setSessionBusy(null);
        return;
      }
      const wasCurrent = target.current || (data as { current?: boolean } | null)?.current === true;
      if (wasCurrent) {
        router.replace("/login");
        router.refresh();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== target.id));
      setSessionNotice("Session signed out.");
      setSessionBusy(null);
    } catch {
      setSessionError("Couldn’t reach the server. Check your connection and try again.");
      setSessionBusy(null);
    }
  }

  async function revokeOtherSessions() {
    if (sessionBusy) return;
    setSessionError(null);
    setSessionNotice(null);
    setSessionBusy("others");
    try {
      const res = await fetch("/api/account/sessions/revoke-others", { method: "POST" });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setSessionError(errorOf(data, `Could not sign out other sessions (HTTP ${res.status}).`));
        setSessionBusy(null);
        return;
      }
      const revoked = Number((data as { revoked?: number } | null)?.revoked ?? 0);
      setSessions((prev) => prev.filter((s) => s.current));
      setSessionNotice(
        revoked === 0 ? "No other sessions were active." : `Signed out ${revoked} other session${revoked === 1 ? "" : "s"}.`,
      );
      setSessionBusy(null);
    } catch {
      setSessionError("Couldn’t reach the server. Check your connection and try again.");
      setSessionBusy(null);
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

      {/* Two-factor authentication */}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-line px-5 py-4">
          <ShieldCheck className="h-4 w-4 text-muted" aria-hidden="true" />
          <div>
            <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
              Two-factor authentication
            </h2>
            <p className="mt-1 text-[12px] text-muted">
              Require a 6-digit code from an authenticator app, or a one-time recovery code, when signing in.
            </p>
          </div>
        </div>

        <div className="space-y-5 px-5 py-5 sm:px-6 sm:py-6">
          {twoFactorNotice ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-[2px] border border-good/25 bg-good-soft px-3.5 py-3 text-[13px] leading-relaxed text-good"
            >
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{twoFactorNotice}</span>
            </div>
          ) : null}
          {twoFactorError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[2px] border border-bad/25 bg-bad-soft px-3.5 py-3 text-[13px] leading-relaxed text-bad"
            >
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{twoFactorError}</span>
            </div>
          ) : null}

          {revealedCodes ? (
            <div className="rounded-[2px] border border-good/30 bg-good-soft/50 p-4">
              <p className="font-mono text-[10.5px] tracking-[0.18em] text-good uppercase">Recovery codes · shown once</p>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
                Store these somewhere safe and offline. Each code signs in once if you lose access to your authenticator
                app.
              </p>
              <ul className="mt-4 grid grid-cols-2 gap-2 font-mono text-[13px] text-ink sm:grid-cols-3">
                {revealedCodes.map((item) => (
                  <li
                    key={item}
                    className="rounded-[2px] border border-line bg-panel px-2.5 py-2 text-center tracking-[0.08em]"
                  >
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copyRecoveryCodes}
                  className="btn btn-outline h-9 px-3.5 text-[12.5px]"
                >
                  {codesCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy codes
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRevealedCodes(null);
                    setCodesCopied(false);
                  }}
                  className="btn btn-outline h-9 px-3.5 text-[12.5px]"
                >
                  I’ve saved these codes
                </button>
              </div>
            </div>
          ) : null}

          {!twoFactorEnabled ? (
            !setup ? (
              <form onSubmit={startTwoFactor} className="space-y-4" noValidate>
                <p className="max-w-2xl text-[13px] leading-relaxed text-ink-soft">
                  Two-factor authentication is <span className="font-medium text-ink">off</span>. Confirm your password
                  to generate a secret and QR code for an authenticator app such as Google Authenticator, 1Password or
                  Aegis.
                </p>
                <div className="max-w-md">
                  <label htmlFor="settings-2fa-setup-password" className="label">
                    Current password
                  </label>
                  <input
                    id="settings-2fa-setup-password"
                    type="password"
                    autoComplete="current-password"
                    value={twoFactorPassword}
                    onChange={(e) => setTwoFactorPassword(e.target.value)}
                    disabled={twoFactorBusy !== null}
                    className="input"
                  />
                </div>
                <div className="flex justify-end">
                  <button type="submit" disabled={twoFactorBusy !== null} className="btn btn-accent h-10 px-5">
                    {twoFactorBusy === "setup" ? (
                      <>
                        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Preparing…
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        Set up authenticator
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={confirmTwoFactor} className="space-y-5" noValidate>
                <p className="text-[13px] leading-relaxed text-ink-soft">
                  Scan this QR code with your authenticator app, or enter the setup key manually. Then enter the 6-digit
                  code the app shows to finish.
                </p>
                <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                  <div className="shrink-0 self-start rounded-[2px] border border-line bg-white p-2.5">
                    <Image
                      src={setup.qr_data_url}
                      alt="QR code for your authenticator app"
                      width={208}
                      height={208}
                      unoptimized
                      className="h-[208px] w-[208px]"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-4">
                    <div>
                      <p className="label">Setup key</p>
                      <div className="flex items-center gap-2">
                        <code className="block min-w-0 flex-1 rounded-[2px] border border-line bg-night px-3 py-2.5 font-mono text-[12.5px] tracking-[0.08em] break-all whitespace-normal text-ink">
                          {setup.secret}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(setup.secret).catch(() => {});
                          }}
                          aria-label="Copy setup key"
                          className="btn btn-outline h-10 w-10 shrink-0 p-0"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="max-w-xs">
                      <label htmlFor="settings-2fa-code" className="label">
                        6-digit code
                      </label>
                      <input
                        id="settings-2fa-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={confirmCode}
                        onChange={(e) => setConfirmCode(e.target.value)}
                        placeholder="123456"
                        maxLength={12}
                        disabled={twoFactorBusy !== null}
                        className="input font-mono tracking-[0.12em]"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setSetup(null);
                      setConfirmCode("");
                      setTwoFactorError(null);
                    }}
                    disabled={twoFactorBusy !== null}
                    className="btn btn-outline h-10 px-4"
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={twoFactorBusy !== null} className="btn btn-accent h-10 px-5">
                    {twoFactorBusy === "confirm" ? (
                      <>
                        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Verifying…
                      </>
                    ) : (
                      "Verify and enable"
                    )}
                  </button>
                </div>
              </form>
            )
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] leading-relaxed text-ink-soft">
                <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-good/30 bg-good-soft px-2.5 py-1 font-mono text-[10.5px] tracking-[0.14em] text-good uppercase">
                  <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Enabled
                </span>
                <span>
                  {recoveryRemaining} recovery code{recoveryRemaining === 1 ? "" : "s"} remaining. Signing in requires a
                  code from your authenticator app or a recovery code.
                </span>
              </div>
              <div className="max-w-md">
                <label htmlFor="settings-2fa-manage-password" className="label">
                  Current password
                </label>
                <input
                  id="settings-2fa-manage-password"
                  type="password"
                  autoComplete="current-password"
                  value={twoFactorPassword}
                  onChange={(e) => setTwoFactorPassword(e.target.value)}
                  disabled={twoFactorBusy !== null}
                  className="input"
                />
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                  Required to regenerate recovery codes or turn two-factor authentication off.
                </p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={regenerateRecoveryCodes}
                  disabled={twoFactorBusy !== null}
                  className="btn btn-outline h-10 px-4"
                >
                  {twoFactorBusy === "codes" ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Generating…
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Regenerate recovery codes
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={disableTwoFactor}
                  disabled={twoFactorBusy !== null}
                  className="btn btn-danger h-10 px-4"
                >
                  {twoFactorBusy === "disable" ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Turning off…
                    </>
                  ) : (
                    <>
                      <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Turn off two-factor
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Active sessions */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <MonitorSmartphone className="h-4 w-4 text-muted" aria-hidden="true" />
            <div>
              <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
                Active sessions
              </h2>
              <p className="mt-1 text-[12px] text-muted">Browsers and devices currently signed in to this account.</p>
            </div>
          </div>
          {sessions.some((s) => !s.current) ? (
            <button
              type="button"
              onClick={revokeOtherSessions}
              disabled={sessionBusy !== null}
              className="btn btn-outline h-9 shrink-0 px-3.5 text-[12.5px]"
            >
              {sessionBusy === "others" ? (
                <>
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Signing out…
                </>
              ) : (
                "Sign out other sessions"
              )}
            </button>
          ) : null}
        </div>

        <div className="space-y-4 px-5 py-5 sm:px-6 sm:py-6">
          {sessionNotice ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-[2px] border border-good/25 bg-good-soft px-3.5 py-3 text-[13px] leading-relaxed text-good"
            >
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{sessionNotice}</span>
            </div>
          ) : null}
          {sessionError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[2px] border border-bad/25 bg-bad-soft px-3.5 py-3 text-[13px] leading-relaxed text-bad"
            >
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{sessionError}</span>
            </div>
          ) : null}

          {sessions.length === 0 ? (
            <p className="text-[13px] text-muted">No active sessions found. Refresh the page.</p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-[2px] border border-line">
              {sessions.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 bg-panel px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-ink">
                      <span className="truncate">{describeUserAgent(item.user_agent)}</span>
                      {item.current ? (
                        <span className="rounded-[2px] border border-accent/30 bg-accent-soft px-1.5 py-0.5 font-mono text-[9.5px] tracking-[0.14em] text-accent-deep uppercase">
                          This device
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 font-mono text-[10.5px] text-muted" title={item.user_agent ?? undefined}>
                      Signed in {formatDateTime(item.created_at)} · Expires {formatDate(item.expires_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => revokeSession(item)}
                    disabled={sessionBusy !== null}
                    className="btn btn-outline h-8 shrink-0 px-3 text-[12px]"
                  >
                    {sessionBusy === item.id ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Sign out
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11.5px] leading-relaxed text-muted">
            Changing your password signs out every other session automatically. Sessions also expire on their own after
            30 days.
          </p>
        </div>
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
