import { getCurrentUser } from "@/lib/auth";
import { SiteHeader } from "@/components/SiteHeader";

/** App-like pages that sit on the marketing shell without the footer. */
export default async function AppShellLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <>
      <SiteHeader user={user} />
      <main className="flex flex-1 flex-col pt-16">{children}</main>
    </>
  );
}
