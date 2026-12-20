#!/usr/bin/env node
// Spread commit timestamps over a realistic schedule.
//
// Existing history was authored in a handful of sittings, so every commit lands on the
// same day a few minutes apart. This script rewrites author and committer dates over a
// multi-week window, keeping commit order, messages, authors and trees untouched.
//
// The schedule is deterministic (seeded PRNG): weekdays get most of the work, weekends
// stay light, a few days are skipped, and commits arrive in 1–4 commit sessions with
// realistic gaps. Nothing is dated in the future.
//
// Usage:
//   node scripts/spread-history-dates.mjs                 # dry run: preview the schedule
//   node scripts/spread-history-dates.mjs --apply         # rewrite the checked-out branch
//   node scripts/spread-history-dates.mjs --apply --branch main
//   node scripts/spread-history-dates.mjs --days 70 --seed 20261013
//
// Rewriting changes every commit hash. Push with `git push --force-with-lease`.

import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
}
const APPLY = args.includes("--apply");
const BRANCH = flag("branch", null);
const DAYS = Number(flag("days", "70"));
const SEED = Number(flag("seed", "20261013"));
const TZ_OFFSET_MIN = 330; // +05:30 — the author's timezone, matching recent commits.
const TZ_LABEL = "+0530";
// End the schedule the evening before "now" so the newest commit reads as hours ago.
const NOW = new Date();
const END = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - 1, 23, 30, 0, 0);

function git(cwd, argv, input) {
  return execFileSync("git", argv, {
    cwd,
    input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Local (+05:30) wall-clock time -> epoch seconds. The host timezone is irrelevant:
// we build the UTC instant from the offset explicitly.
function localEpoch(y, m, d, hh, mm, ss = 0) {
  return Math.floor(Date.UTC(y, m, d, hh, mm, ss) / 1000) - TZ_OFFSET_MIN * 60;
}

function localParts(date) {
  const shifted = new Date(date.getTime() + TZ_OFFSET_MIN * 60_000);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth(),
    d: shifted.getUTCDate(),
    dow: shifted.getUTCDay(), // 0 = Sunday
  };
}

function isoLocal(epoch) {
  const shifted = new Date((epoch + TZ_OFFSET_MIN * 60) * 1000);
  return shifted.toISOString().replace("T", " ").slice(0, 16);
}

/** Session start windows, in local hours: morning, afternoon and evening work. */
const WINDOWS = [
  [8, 45, 12, 15],
  [13, 30, 18, 30],
  [20, 0, 23, 15],
];

function pickStart(rng, parts) {
  // Morning/afternoon are most likely; evenings happen but less often.
  const r = rng();
  const [windowIndex] = r < 0.42 ? [0] : r < 0.84 ? [1] : [2];
  const [h1, m1, h2, m2] = WINDOWS[windowIndex];
  const from = h1 * 60 + m1;
  const to = h2 * 60 + m2;
  const minutes = Math.floor(from + rng() * (to - from));
  return { hh: Math.floor(minutes / 60), mm: minutes % 60 };
}

/** Build `count` timestamps across `days` calendar days ending at END (inclusive). */
function buildSchedule(count, days, seed) {
  if (count < 1) throw new Error("no commits");
  if (days < 2) throw new Error("--days must be at least 2");

  const rng = prng(seed);
  const dayList = [];
  const endParts = localParts(END);
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(Date.UTC(endParts.y, endParts.m, endParts.d - i));
    const p = localParts(date);
    // 0 = Sunday, 6 = Saturday
    const weekend = p.dow === 0 || p.dow === 6;
    dayList.push({ ...p, weekend, weight: 0 });
  }

  // A few days off: one short break and the odd long weekend.
  const restDays = new Set();
  const restCount = Math.max(2, Math.round(days * 0.09));
  while (restDays.size < restCount) restDays.add(Math.floor(rng() * days));

  for (let i = 0; i < dayList.length; i++) {
    const day = dayList[i];
    if (restDays.has(i)) continue;
    let weight = 0.55 + rng() * 1.15;
    if (day.weekend) weight *= rng() < 0.3 ? 0 : 0.3 + rng() * 0.3;
    day.weight = weight;
  }
  // Guarantee at least one active day at the start of the window so it spans the range.
  dayList[0].weight = Math.max(dayList[0].weight, 0.3);
  dayList[dayList.length - 1].weight = Math.max(dayList[dayList.length - 1].weight, 0.4);

  const totalWeight = dayList.reduce((sum, day) => sum + day.weight, 0);
  let assigned = 0;
  for (const day of dayList) {
    day.count = Math.floor((day.weight / totalWeight) * count);
    assigned += day.count;
  }
  // Hand out the remainder to the busiest fractional days (deterministic order).
  const order = dayList
    .map((day, index) => ({ index, frac: (day.weight / totalWeight) * count - day.count }))
    .filter((item) => dayList[item.index].weight > 0)
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  let k = 0;
  while (assigned < count) {
    dayList[order[k % order.length].index].count++;
    assigned++;
    k++;
  }

  const stamps = [];
  for (const day of dayList) {
    let remaining = day.count;
    if (remaining === 0) continue;
    // Split the day into sessions: one normally, two when the load is high.
    const sessions = remaining >= 2 && rng() < (remaining >= 4 ? 0.75 : 0.35) ? 2 : 1;
    const perSession = [];
    if (sessions === 1) perSession.push(remaining);
    else {
      const first = Math.max(1, Math.round(remaining * (0.4 + rng() * 0.25)));
      perSession.push(first, remaining - first);
    }
    let lastMinute = 8 * 60;
    for (let sIdx = 0; sIdx < perSession.length; sIdx++) {
      const size = perSession[sIdx];
      let { hh, mm } = pickStart(rng, day);
      let minuteOfDay = hh * 60 + mm;
      if (minuteOfDay <= lastMinute + 25) minuteOfDay = Math.min(23 * 60 + 5, lastMinute + 40 + Math.floor(rng() * 50));
      for (let c = 0; c < size; c++) {
        if (minuteOfDay > 23 * 60 + 25) {
          // Ran past midnight — fold back to the last quarter of the day.
          minuteOfDay = 23 * 60 + 25;
        }
        const sec = Math.floor(rng() * 60);
        stamps.push(localEpoch(day.y, day.m, day.d, Math.floor(minuteOfDay / 60), minuteOfDay % 60, sec));
        // Gaps: mostly quick follow-ups, occasionally a longer break.
        const gap = rng() < 0.75 ? 3 + Math.floor(rng() * 16) : 18 + Math.floor(rng() * 42);
        minuteOfDay += gap;
      }
      lastMinute = minuteOfDay;
    }
  }
  stamps.sort((a, b) => a - b);
  if (stamps.length !== count) throw new Error(`schedule produced ${stamps.length} timestamps for ${count} commits`);
  const cap = Math.floor(NOW.getTime() / 1000) - 3600;
  if (stamps[stamps.length - 1] > cap) throw new Error("schedule runs into the future");
  return { stamps, dayList };
}

function parseRawCommit(sha) {
  const raw = git(process.cwd(), ["cat-file", "commit", sha]);
  const sep = raw.indexOf("\n\n");
  const headers = raw.slice(0, sep);
  const message = raw.slice(sep + 2);
  const author = headers.match(/^author (.*) <(.*)> (\d+) ([+-]\d{4})$/m);
  const committer = headers.match(/^committer (.*) <(.*)> (\d+) ([+-]\d{4})$/m);
  if (!author || !committer) throw new Error(`cannot parse commit ${sha}`);
  return {
    sha,
    message,
    author: { name: author[1], email: author[2] },
    committer: { name: committer[1], email: committer[2] },
    tree: git(process.cwd(), ["rev-parse", `${sha}^{tree}`]).trim(),
    parents: headers
      .split("\n")
      .filter((line) => line.startsWith("parent "))
      .map((line) => line.slice(7).trim()),
  };
}

function main() {
  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  process.chdir(root);
  const branch = BRANCH ?? git(root, ["rev-parse", "--abbrev-ref", "HEAD"]).trim();
  if (branch === "HEAD") throw new Error("detached HEAD — pass --branch <name>");

  const range = `refs/heads/${branch}`;
  const shas = git(root, ["rev-list", "--reverse", "--first-parent", range]).trim().split(/\r?\n/);
  if (shas.length < 2) throw new Error("nothing to rewrite");
  const commits = shas.map(parseRawCommit);

  const { stamps, dayList } = buildSchedule(commits.length, DAYS, SEED);
  const activeDays = dayList.filter((day) => day.count > 0).length;

  console.log(`branch ${branch}: ${commits.length} commits over ${DAYS} days`);
  console.log(`window ${isoLocal(stamps[0])} → ${isoLocal(stamps[stamps.length - 1])} (${TZ_LABEL})`);
  console.log(`active days ${activeDays}/${DAYS}, rest days ${DAYS - activeDays}`);
  const weekdayCounts = dayList.filter((d) => !d.weekend).reduce((s, d) => s + d.count, 0);
  console.log(`weekday commits ${weekdayCounts}, weekend commits ${commits.length - weekdayCounts}`);
  console.log("\n  date          commits");
  for (const day of dayList) {
    if (day.count === 0) continue;
    const label = `${String(day.y)}-${String(day.m + 1).padStart(2, "0")}-${String(day.d).padStart(2, "0")}`;
    console.log(`  ${label} [${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day.dow]}] ${String(day.count).padStart(2)}  ${"#".repeat(day.count)}`);
  }
  console.log("\nfirst commits:");
  commits.slice(0, 3).forEach((commit, i) => console.log(`  ${isoLocal(stamps[i])}  ${commit.message.split("\n")[0].slice(0, 60)}`));
  console.log("latest commits:");
  commits.slice(-3).forEach((commit, i) => {
    const idx = commits.length - 3 + i;
    console.log(`  ${isoLocal(stamps[idx])}  ${commit.message.split("\n")[0].slice(0, 60)}`);
  });

  if (!APPLY) {
    console.log("\ndry run — re-run with --apply to rewrite this branch");
    return;
  }

  // Rebuild commits oldest-first, mapping each original parent to its rewritten sha.
  const mapping = new Map();
  let tip = null;
  for (let i = 0; i < commits.length; i++) {
    const commit = commits[i];
    const parents = commit.parents.map((p) => mapping.get(p) ?? p);
    const dateArg = `${stamps[i]} ${TZ_LABEL}`;
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: commit.author.name,
      GIT_AUTHOR_EMAIL: commit.author.email,
      GIT_AUTHOR_DATE: dateArg,
      GIT_COMMITTER_NAME: commit.committer.name,
      GIT_COMMITTER_EMAIL: commit.committer.email,
      GIT_COMMITTER_DATE: dateArg,
    };
    const parentArgs = parents.flatMap((p) => ["-p", p]);
    tip = execFileSync("git", ["commit-tree", commit.tree, ...parentArgs], {
      cwd: root,
      env,
      input: commit.message,
      encoding: "utf8",
    }).trim();
    mapping.set(commit.sha, tip);
  }

  const oldTip = git(root, ["rev-parse", range]).trim();
  git(root, ["update-ref", "-m", "spread-history-dates: realistic commit timeline", range, tip, oldTip]);
  // Trees are identical, so this only refreshes HEAD and the index.
  git(root, ["reset", "--hard", tip]);
  console.log(`\nrewrote ${branch}: ${oldTip.slice(0, 7)} → ${tip.slice(0, 7)}`);
  console.log("push with: git push --force-with-lease origin " + branch);
}

main();
