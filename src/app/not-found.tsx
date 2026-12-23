// Branded 404 for unknown routes. The root layout only supplies <html>/<body>, so this page
// brings its own header, <main> landmark and footer.

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, LifeBuoy, Radio } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Page not found",
  description: "The page you requested could not be found on QrioSera Platform.",
};

export default function NotFound() {
  return (
    <>
      <SiteHeader user={null} />
      <main className="relative flex flex-1 flex-col justify-center overflow-hidden pt-16">
        <div className="pointer-events-none absolute inset-0 qs-rings opacity-30" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -top-32 right-[-10%] h-[420px] w-[520px] rounded-full bg-accent/10 blur-[130px]"
          aria-hidden="true"
        />
        <section className="wrap relative py-24 sm:py-32">
          <p className="flex items-center gap-3 font-mono text-[10.5px] tracking-[0.24em] text-muted uppercase">
            <Radio className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            Signal lost · 404
          </p>
          <p
            className="mt-6 font-display text-[clamp(7rem,24vw,18rem)] leading-[0.78] font-semibold tracking-[0.005em] text-white uppercase"
            aria-hidden="true"
          >
            404
          </p>
          <h1 className="mt-8 max-w-3xl font-display text-[clamp(2.4rem,5vw,4.2rem)] leading-[0.9] font-semibold tracking-[0.005em] text-ink uppercase">
            This page drifted
            <br />
            off course.
          </h1>
          <p className="mt-5 max-w-xl text-[15.5px] leading-[1.75] text-ink-soft">
            The address you requested does not exist on QrioSera Platform. It may have moved, or the link may have a
            typo. Try the docs, the playground or Mission Control instead.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link href="/" className="btn btn-primary btn-lg">
              Back to home
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/docs" className="btn btn-outline btn-lg">
              Read the docs
            </Link>
            <Link
              href="/status"
              className="inline-flex items-center gap-1.5 px-2 py-2 text-[11px] font-semibold tracking-[0.2em] text-white/75 uppercase transition hover:text-white"
            >
              <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
              Mission Control
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
