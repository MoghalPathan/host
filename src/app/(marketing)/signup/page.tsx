import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/site";
import { AuthScreen } from "@/components/auth/AuthScreen";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Create a free QrioSera Platform account to get an API key for QrioSera-1.",
};

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const nextPath = safeNextPath(rawNext, "/dashboard");
  const user = await getCurrentUser();
  if (user) redirect(nextPath);
  return <AuthScreen mode="signup" nextPath={nextPath} />;
}
