"use client";

// Shared signup/login form with client-side validation and inline API errors.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CircleAlert, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import type { ApiErrorBody } from "@/lib/dto";

const SAMPLE_PROMPT = "One day, a little girl named Mia found a shiny red ball in the garden.";
const SAMPLE_TEXT =
  ' She was very happy. She showed the ball to her mom. Her mom said, "That\'s a pretty ball, Mia! Let\'s play with it."';

export function AuthScreen({ mode, nextPath }: { mode: "login" | "signup"; nextPath: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Second login step for accounts with two-factor authentication enabled.
  const [totpRequired, setTotpRequired] = useState(false);
  const [code, setCode] = useState("");

  const isSignup = mode === "signup";
  const switchHref = `${isSignup ? "/login" : "/signup"}${
    nextPath !== "/dashboard" ? `?next=${encodeURIComponent(nextPath)}` : ""
  }`;

  const eyebrow = isSignup ? "Create account" : totpRequired ? "Two-factor check" : "Welcome back";
  const heading = isSignup ? "Start building with QrioSera-1." : totpRequired ? "Confirm it’s you." : "Sign in to your console.";
  const subheading = isSignup
    ? "Free during beta. Create API keys, run the model in the playground and watch your usage."
    : totpRequired
      ? `Enter the 6-digit code from your authenticator app for ${email.trim() || "your account"}, or use one of your recovery codes.`
      : "Manage your API keys, usage and playground runs.";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setError(null);

    const cleanName = name.trim().replace(/\s+/g, " ");
    const cleanEmail = email.trim().toLowerCase();
    if (isSignup && cleanName.length === 0) {
      setError("Enter your name so we know what to call you.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (isSignup && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!isSignup && !totpRequired && password.length === 0) {
      setError("Enter your password.");
      return;
    }
    if (totpRequired && code.trim().length === 0) {
      setError("Enter the 6-digit code from your authenticator app or a recovery code.");
      return;
    }

    setPending(true);
    try {
      const payload = isSignup
        ? { name: cleanName, email: cleanEmail, password }
        : totpRequired
          ? { email: cleanEmail, password, code: code.trim() }
          : { email: cleanEmail, password };
      const res = await fetch(isSignup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as
        | (ApiErrorBody & { two_factor_required?: boolean; user?: unknown })
        | null;
      if (!res.ok) {
        setError(data?.error?.message || "Something went wrong. Please try again.");
        setPending(false);
        return;
      }
      if (!isSignup && data?.two_factor_required) {
        setTotpRequired(true);
        setCode("");
        setPending(false);
        return;
      }
      router.replace(nextPath);
      router.refresh();
    } catch {
      setError("Couldn’t reach the server. Check your connection and try again.");
      setPending(false);
    }
  }

  return (
    <div className="wrap grid flex-1 items-stretch gap-10 py-10 sm:py-14 lg:grid-cols-[1fr_1fr] lg:gap-14 lg:py-16">
      {/* Form */}
      <div className="flex items-center justify-center">
        <div className="w-full max-w-[400px] animate-fade-up">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-4 font-serif text-[40px] leading-[0.94] tracking-[0.01em] text-ink uppercase sm:text-[50px]">
            {heading}
          </h1>
          <p className="mt-3 text-[15px] leading-[1.65] text-muted">{subheading}</p>

          <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[2px] border border-bad/25 bg-bad-soft px-3.5 py-3 text-[13.5px] leading-relaxed text-bad"
              >
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}

            {totpRequired ? (
              <div>
                <label htmlFor="auth-code" className="label">
                  Verification code
                </label>
                <input
                  id="auth-code"
                  name="code"
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456 or recovery code"
                  maxLength={24}
                  className="input font-mono tracking-[0.08em]"
                  required
                />
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                  Lost your authenticator? Enter one of the recovery codes you saved when you turned on two-factor
                  authentication.
                </p>
              </div>
            ) : (
              <>
                {isSignup ? (
                  <div>
                    <label htmlFor="auth-name" className="label">
                      Name
                    </label>
                    <input
                      id="auth-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      autoFocus
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ada Lovelace"
                      maxLength={60}
                      className="input"
                      required
                    />
                  </div>
                ) : null}

                <div>
                  <label htmlFor="auth-email" className="label">
                    Email
                  </label>
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    autoFocus={!isSignup}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    maxLength={254}
                    className="input"
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="auth-password" className="label">
                      Password
                    </label>
                    {isSignup ? <span className="mb-1.5 text-[11.5px] text-muted">8+ characters</span> : null}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={isSignup ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isSignup ? "At least 8 characters" : "Your password"}
                      maxLength={200}
                      className="input pr-11"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[2px] text-muted transition hover:bg-white/[0.06] hover:text-ink"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </>
            )}

            <button type="submit" disabled={pending} className="btn btn-accent h-12 w-full">
              {pending ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {isSignup ? "Creating your account…" : totpRequired ? "Verifying…" : "Signing in…"}
                </>
              ) : (
                <>
                  {isSignup ? "Create free account" : totpRequired ? "Verify and sign in" : "Sign in"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>

            {totpRequired ? (
              <button
                type="button"
                onClick={() => {
                  setTotpRequired(false);
                  setCode("");
                  setPassword("");
                  setError(null);
                }}
                disabled={pending}
                className="block w-full cursor-pointer text-center text-[12.5px] text-muted underline decoration-white/20 underline-offset-4 transition hover:text-ink disabled:cursor-not-allowed"
              >
                Use a different account or password
              </button>
            ) : null}
          </form>

          {totpRequired ? null : (
            <p className="mt-6 text-center text-[13.5px] text-muted">
              {isSignup ? "Already have an account? " : "New to QrioSera? "}
              <Link
                href={switchHref}
                className="font-medium text-white underline decoration-white/30 underline-offset-4 transition hover:decoration-white"
              >
                {isSignup ? "Sign in" : "Create a free account"}
              </Link>
            </p>
          )}

          {isSignup ? (
            <p className="mt-4 text-center text-[12px] leading-relaxed text-muted-2">
              No credit card. By creating an account you agree to use the hosted beta within its published limits.
            </p>
          ) : null}
        </div>
      </div>

      {/* Editorial panel */}
      <aside className="relative hidden overflow-hidden rounded-[2px] border border-white/10 bg-black p-8 text-night-text lg:flex lg:flex-col lg:justify-between xl:p-10">
        <div className="pointer-events-none absolute inset-0 bg-stars opacity-70" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-0 qs-rings opacity-30" aria-hidden="true" />
        <div className="qs-horizon !bottom-[-150%]" aria-hidden="true" />
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_75%_10%,rgba(90,130,220,0.18),transparent_70%)]"
          aria-hidden="true"
        />

        <div className="relative flex items-center justify-between">
          <span className="inline-flex items-center gap-2 rounded-[2px] border border-white/15 bg-white/[0.04] px-3 py-1.5 font-mono text-[10.5px] tracking-[0.14em] text-white/65 uppercase">
            <LogoMark onDark className="h-4 w-4" />
            QrioSera-1 · live sample
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-night-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-good animate-soft-pulse" aria-hidden="true" />
            200 OK
          </span>
        </div>

        <div className="relative my-10">
          <p className="font-mono text-[10.5px] tracking-[0.2em] text-white/50 uppercase">response.text</p>
          <p className="mt-4 font-serif text-[24px] leading-[1.55] text-white xl:text-[27px]">
            <span className="text-night-muted">{SAMPLE_PROMPT}</span>
            {SAMPLE_TEXT}
            <span
              className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.16em] animate-blink bg-night-blue"
              aria-hidden="true"
            />
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono text-[11px] text-night-muted">
            <span>usage.prompt_tokens 17</span>
            <span>usage.completion_tokens 32</span>
            <span>finish_reason length</span>
          </div>
        </div>

        <div className="relative">
          <p className="max-w-md text-[14.5px] leading-[1.7] text-white/65">
            Keys, usage logs, limits and a playground — everything you need to call the model from your own apps,
            without standing up a GPU.
          </p>
          <div className="mt-6 grid grid-cols-3 gap-px overflow-hidden rounded-[2px] border border-white/10 bg-white/10">
            {[
              ["29.4M", "parameters"],
              ["20 / min", "free requests"],
              ["Apache-2.0", "open weights"],
            ].map(([value, label]) => (
              <div key={label} className="bg-black/80 px-4 py-3.5 backdrop-blur">
                <p className="font-display text-[24px] leading-none font-semibold tracking-[0.02em] text-white">{value}</p>
                <p className="mt-1.5 font-mono text-[9.5px] tracking-[0.18em] text-white/60 uppercase">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
