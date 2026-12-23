// Showcase listing and publishing: official starter flags, ownership checks and token recounts.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { AuthUser } from "../src/lib/dto";
import { dbRun } from "../src/lib/db";
import { LIMITS } from "../src/lib/model-info";
import {
  createShowcaseItem,
  deleteShowcaseItem,
  listShowcase,
  SHOWCASE_MAX_PER_USER,
  SHOWCASE_OFFICIAL_AUTHOR,
  SHOWCASE_OFFICIAL_USER_ID,
} from "../src/lib/showcase";
import { countTokens } from "../src/lib/tokenizer";
import { createTestDb, seedUser, type TestDb } from "./helpers";

let ctx: TestDb;

before(async () => {
  ctx = await createTestDb();
});

after(() => ctx.cleanup());

async function insertRaw(item: {
  id: string;
  userId: string;
  author: string;
  title: string;
  prompt: string;
  continuation: string;
  createdAt: number;
}): Promise<void> {
  await dbRun(
    ctx.db,
    `INSERT INTO showcase (id, user_id, author_name, title, prompt, continuation, params_json,
                           prompt_tokens, completion_tokens, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.userId,
      item.author,
      item.title,
      item.prompt,
      item.continuation,
      JSON.stringify({ max_new_tokens: 100, temperature: 0.8, top_k: 40 }),
      countTokens(item.prompt),
      countTokens(item.continuation),
      item.createdAt,
    ],
  );
}

describe("listShowcase", () => {
  it("flags official examples, orders newest first and never exposes user_id", async () => {
    const userId = await seedUser(ctx.db, "usr_showcase_list", "showcase-list@example.com");
    await insertRaw({
      id: "pub_official_test",
      userId: SHOWCASE_OFFICIAL_USER_ID,
      author: SHOWCASE_OFFICIAL_AUTHOR,
      title: "Official starter",
      prompt: "Once upon a time,",
      continuation: " a small robot waved.",
      createdAt: 1_000,
    });
    await insertRaw({
      id: "pub_user_test",
      userId,
      author: "Ada",
      title: "Community story",
      prompt: "One day,",
      continuation: " a dragon sneezed.",
      createdAt: 2_000,
    });

    const anonymous = await listShowcase(ctx.db, null);
    const official = anonymous.find((item) => item.id === "pub_official_test");
    const community = anonymous.find((item) => item.id === "pub_user_test");
    assert.ok(official);
    assert.ok(community);
    assert.ok(anonymous.indexOf(community) < anonymous.indexOf(official));
    assert.equal(official.official, true);
    assert.equal(official.mine, false);
    assert.equal(official.author_name, "QrioSera");
    assert.equal(community.official, false);
    assert.equal(community.mine, false);
    assert.equal("user_id" in community, false);

    const signedIn = await listShowcase(ctx.db, userId);
    assert.equal(signedIn.find((item) => item.id === "pub_user_test")?.mine, true);
    assert.equal(signedIn.find((item) => item.id === "pub_official_test")?.mine, false);
  });

  it("caps the requested limit between 1 and 100", async () => {
    assert.equal((await listShowcase(ctx.db, null, 1)).length, 1);
    assert.ok((await listShowcase(ctx.db, null, 0)).length >= 1);
    assert.ok((await listShowcase(ctx.db, null, 5_000)).length <= 100);
  });
});

describe("createShowcaseItem", () => {
  it("publishes a community story with clamped params and recomputed token counts", async () => {
    const userId = await seedUser(ctx.db, "usr_showcase_create", "showcase-create@example.com");
    const user: AuthUser = { id: userId, email: "showcase-create@example.com", name: "  Ada   Lovelace ", created_at: 1 };
    const prompt = "Once upon a time, a tiny robot";
    const continuation = " found a red balloon and smiled.";
    const item = await createShowcaseItem(ctx.db, user, {
      title: "  A   tiny   tale ",
      prompt,
      continuation,
      params: { max_new_tokens: 9_999, temperature: 9, top_k: 0 },
    });

    assert.equal(item.title, "A tiny tale");
    assert.equal(item.author_name, "Ada   Lovelace");
    assert.equal(item.official, false);
    assert.equal(item.mine, true);
    assert.equal(item.prompt_tokens, countTokens(prompt));
    assert.equal(item.completion_tokens, countTokens(continuation));
    assert.equal(item.params.max_new_tokens, LIMITS.maxNewTokens);
    assert.equal(item.params.temperature, LIMITS.maxTemperature);
    assert.equal(item.params.top_k, LIMITS.minTopK);

    const listed = await listShowcase(ctx.db, userId, 100);
    const found = listed.find((entry) => entry.id === item.id);
    assert.ok(found);
    assert.equal(found.official, false);
    assert.equal(found.mine, true);
  });

  it("derives a title from the prompt when none is sent", async () => {
    const userId = await seedUser(ctx.db, "usr_showcase_title", "showcase-title@example.com");
    const user: AuthUser = { id: userId, email: "showcase-title@example.com", name: "Grace", created_at: 1 };
    const prompt = "   A very long opening line that should be trimmed down into a sensible default title for the gallery.  ";
    const item = await createShowcaseItem(ctx.db, user, { prompt, continuation: " It continued." });
    assert.ok(item.title.length <= 58);
    assert.match(item.title, /…$/);
    assert.ok(prompt.trimStart().startsWith(item.title.slice(0, -1).trimEnd()));
  });

  it("enforces the per-account publishing cap", async () => {
    const userId = await seedUser(ctx.db, "usr_showcase_cap", "showcase-cap@example.com");
    const user: AuthUser = { id: userId, email: "showcase-cap@example.com", name: "Cap", created_at: 1 };
    for (let index = 0; index < SHOWCASE_MAX_PER_USER; index++) {
      await insertRaw({
        id: `pub_cap_${index}`,
        userId,
        author: "Cap",
        title: `Story ${index}`,
        prompt: "Once upon a time,",
        continuation: " something happened.",
        createdAt: 10_000 + index,
      });
    }
    await assert.rejects(
      () => createShowcaseItem(ctx.db, user, { prompt: "One more time,", continuation: " it did not fit." }),
      (err: unknown) =>
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: unknown }).code === "showcase_limit_reached",
    );
  });
});

describe("deleteShowcaseItem", () => {
  it("removes only the owner's story, never an official example", async () => {
    const userId = await seedUser(ctx.db, "usr_showcase_delete", "showcase-delete@example.com");
    await insertRaw({
      id: "pub_official_keep",
      userId: SHOWCASE_OFFICIAL_USER_ID,
      author: SHOWCASE_OFFICIAL_AUTHOR,
      title: "Official to keep",
      prompt: "Once upon a time,",
      continuation: " the robot stayed.",
      createdAt: 3_000,
    });
    await insertRaw({
      id: "pub_owned_delete",
      userId,
      author: "Owner",
      title: "Owned",
      prompt: "One day,",
      continuation: " it vanished.",
      createdAt: 4_000,
    });

    assert.equal(await deleteShowcaseItem(ctx.db, userId, "pub_official_keep"), false);
    assert.equal(await deleteShowcaseItem(ctx.db, "usr_someone_else", "pub_owned_delete"), false);
    assert.equal(await deleteShowcaseItem(ctx.db, userId, "pub_owned_delete"), true);
    const remaining = await listShowcase(ctx.db, null, 100);
    assert.equal(remaining.some((item) => item.id === "pub_owned_delete"), false);
    assert.equal(remaining.some((item) => item.id === "pub_official_keep"), true);
  });
});
