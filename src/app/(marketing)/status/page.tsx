// Mission Control: public status page covering platform checks, upstream health and aggregate stats.

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getDb } from "@/lib/db";
import type { PlatformStats } from "@/lib/dto";
import { getPublicPlatformStats } from "@/lib/usage";
import { MissionControl } from "@/components/status/MissionControl";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mission Control",
  description:
    "Live QrioSera Platform status: web console and API checks, QrioSera-1 inference server health, aggregate usage telemetry and published limits.",
};

const EMPTY_STATS: PlatformStats = {
  total_requests: 0,
  successful_generations: 0,
  completion_tokens: 0,
  avg_latency_ms: null,
  requests_24h: 0,
  first_request_at: null,
};

export default async function StatusPage() {
  let initialStats = EMPTY_STATS;
  try {
    const db = await getDb();
    initialStats = await getPublicPlatformStats(db);
  } catch {
    initialStats = EMPTY_STATS;
  }

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-stars opacity-40" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_40%_at_80%_0%,rgba(90,130,220,0.14),transparent_70%)]"
        aria-hidden="true"
      />
      <div className="wrap relative py-14 sm:py-20">
        <header className="mb-10 border-b border-white/10 pb-8">
          <p className="eyebrow">Mission Control</p>
          <h1 className="mt-4 font-serif text-[clamp(2.8rem,7vw,5.4rem)] leading-[0.86] tracking-[0.005em] text-ink">
            Systems in flight.
          </h1>
          <p className="mt-5 max-w-2xl text-[16px] leading-[1.75] text-ink-soft">
            A live view of the platform, the QrioSera-1 inference server behind it and aggregate usage counters. Every
            check below is measured when this page loads — there is no synthetic uptime number.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href="/showcase" className="btn btn-outline h-9 px-4">
              Browse the showcase
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link href="/docs/rate-limits" className="btn btn-ghost h-9 px-3">
              Rate limits
            </Link>
          </div>
        </header>

        <MissionControl initialStats={initialStats} />
      </div>
    </div>
  );
}
