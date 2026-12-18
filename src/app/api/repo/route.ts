// Public, cached view of the QrioSera training repository used by the model page and
// external dashboards. Counts, commit messages and the top-level tree only — no tokens.

import { CORS_HEADERS, corsPreflight, jsonOk } from "@/lib/http";
import { getRepoSnapshot, TRAINING_REPO } from "@/lib/github";

export const revalidate = 600;

export function OPTIONS() {
  return corsPreflight();
}

export async function GET() {
  const snapshot = await getRepoSnapshot(TRAINING_REPO, 10);
  return jsonOk(
    {
      object: "repository",
      repo: `${snapshot.repo.owner}/${snapshot.repo.name}`,
      live: snapshot.live,
      fetched_at: snapshot.fetchedAt,
      overview: snapshot.overview,
      commits: snapshot.commits.map((commit) => ({
        sha: commit.sha,
        short_sha: commit.shortSha,
        title: commit.title,
        author: commit.login ?? commit.author,
        date: commit.date,
        url: commit.url,
      })),
      entries: snapshot.entries,
    },
    {
      headers: {
        ...CORS_HEADERS,
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
      },
    },
  );
}
