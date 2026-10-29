import { DocsSidebar } from "@/components/docs/DocsSidebar";

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="wrap flex-1 py-9 sm:py-12">
      <div className="flex flex-col gap-7 lg:flex-row lg:gap-12 xl:gap-16">
        <DocsSidebar />
        <article className="docs min-w-0 max-w-[780px] flex-1 animate-fade-up">{children}</article>
      </div>
    </div>
  );
}
