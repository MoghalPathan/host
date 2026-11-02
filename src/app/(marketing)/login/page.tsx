import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/site";
import { AuthScreen } from "@/components/auth/AuthScreen";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to the QrioSera Platform console to manage API keys, usage and playground runs.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const nextPath = safeNextPath(rawNext, "/dashboard");
  const user = await getCurrentUser();
  if (user) redirect(nextPath);
  return <AuthScreen mode="login" nextPath={nextPath} />;
}
