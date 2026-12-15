import { getCurrentUser } from "@/lib/auth";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

/** Public marketing + docs layout: sticky header and dark footer. */
export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <>
      <SiteHeader user={user} />
      <main className="flex flex-1 flex-col pt-16">{children}</main>
      <SiteFooter />
    </>
  );
}
