// Account settings page: profile, password and account deletion live in SettingsClient.

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SettingsClient } from "@/components/dashboard/SettingsClient";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/settings");

  return (
    <div className="space-y-7">
      <header>
        <p className="eyebrow">Console · Settings</p>
        <h1 className="mt-3 font-serif text-[38px] leading-[0.95] tracking-[0.01em] text-ink sm:text-[46px]">Settings</h1>
        <p className="mt-2 max-w-2xl text-[14px] leading-[1.7] text-ink-soft">
          Manage how your account is identified, change your password, or close the account and remove its data. API keys
          are managed separately on the{" "}
          <a href="/dashboard/keys" className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent">
            API keys
          </a>
          {" "}page.
        </p>
      </header>

      <SettingsClient user={user} />
    </div>
  );
}
