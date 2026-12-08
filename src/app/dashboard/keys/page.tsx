// API keys page; data is fetched on the server and mutations live in KeysManager.

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { ApiKeyView } from "@/lib/dto";
import { listApiKeys } from "@/lib/keys";
import { KeysManager } from "@/components/dashboard/KeysManager";

export const metadata: Metadata = { title: "API keys" };

export default async function KeysPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/keys");

  const params = await searchParams;
  const rawNew = Array.isArray(params.new) ? params.new[0] : params.new;
  const autoOpen = rawNew === "1" || rawNew === "true";

  const db = await getDb();
  const all = await listApiKeys(db, user.id);
  const initialKeys: ApiKeyView[] = all;

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow">Console · API keys</p>
          <h1 className="mt-2.5 font-serif text-[32px] leading-[1.08] tracking-[-0.026em] text-ink sm:text-[38px]">
            API keys
          </h1>
          <p className="mt-2 max-w-2xl text-[14px] leading-[1.7] text-ink-soft">
            Keys authenticate requests to <code className="font-mono text-[12.5px] text-ink">POST /v1/generations</code>{" "}
            and <code className="font-mono text-[12.5px] text-ink">POST /v1/tokenize</code>. Each secret is displayed
            once when you create it, and only a hash is kept on our side.
          </p>
        </div>
        <Link href="/docs/authentication" className="btn btn-outline h-9 px-4 text-[13px]">
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          Authentication guide
        </Link>
      </header>

      <KeysManager initialKeys={initialKeys} autoOpen={autoOpen} />
    </div>
  );
}
