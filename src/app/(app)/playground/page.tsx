// Authenticated playground entry point; passes the user's active keys to the client.

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { ApiKeyView } from "@/lib/dto";
import { listApiKeys } from "@/lib/keys";
import { PlaygroundClient } from "@/components/playground/PlaygroundClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Playground",
  description: "Try QrioSera-1 in your browser: tune output length, temperature and top-k, generate stories and track runs against your API keys.",
};

export default async function PlaygroundPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/playground");

  const db = await getDb();
  const all = await listApiKeys(db, user.id);
  const keys: ApiKeyView[] = all.filter((k) => k.revoked_at === null);

  return <PlaygroundClient user={user} keys={keys} />;
}
