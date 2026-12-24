// Single source of truth for the model card, public limits and outbound links.
// Safe for both server and client imports; update here before changing docs or validation.

// Single source of truth for the QrioSera-1 model card, platform limits and links.
// Safe to import from both server and client code (no server-only dependencies).

export const MODEL = {
  id: "qriosera-1",
  name: "QrioSera-1",
  family: "QrioSera",
  ownedBy: "qriosera",
  tagline: "A 29.4M-parameter story model, trained from scratch.",
  description:
    "A small GPT-style language model trained from scratch on 500,000 TinyStories. Give it the first line of a story and it writes the rest.",
  params: 29_430_784,
  layers: 8,
  heads: 8,
  dModel: 512,
  dFF: 2048,
  context: 256,
  vocab: 8000,
  merges: 7742,
  valLoss: 1.78,
  trainStories: 500_000,
  trainSteps: 5000,
  gpu: "Colab T4",
  trainTime: "~30 minutes",
  dropout: 0.1,
  license: "Apache-2.0",
  dataset: "TinyStories (Eldan & Li, 2023)",
  datasetUrl: "https://huggingface.co/datasets/roneneldan/TinyStories",
  repoUrl: "https://github.com/MoghalPathan/QrioSera",
  weightsUrl: "https://huggingface.co/MoghalPathan/QrioSera-1",
  upstreamUrl: "https://qriosera.duckdns.org",
} as const;

export const SITE = {
  name: "QrioSera",
  product: "QrioSera Platform",
  title: "QrioSera Platform — The developer API for QrioSera-1",
  description:
    "Call QrioSera-1, a 29.4M-parameter story model trained from scratch, from your own apps. API keys, a live playground, real usage logs and honest limits — free during beta.",
  fallbackOrigin: "https://qriosera.duckdns.org",
  author: "Naved Korabu",
  email: "navedmoghalpathan@proton.me",
  portfolioUrl: "https://navedkorabu.vercel.app",
  githubUrl: "https://github.com/MoghalPathan",
  /** Platform source (this app). The training repo is MODEL.repoUrl. */
  platformRepoUrl: "https://github.com/MoghalPathan/host",
} as const;

export const LIMITS = {
  /** Characters (unicode code points), same as the upstream Pydantic max_length. */
  maxPromptChars: 500,
  maxNewTokens: 300,
  defaultMaxNewTokens: 200,
  minTemperature: 0.1,
  maxTemperature: 1.5,
  defaultTemperature: 0.8,
  minTopK: 1,
  maxTopK: 200,
  defaultTopK: 40,
  /** Free tier, enforced per API key / per account. */
  requestsPerMinute: 20,
  requestsPerDay: 2000,
  maxActiveKeys: 10,
  /** Local tokenizer calls are cheap but CPU-bound; separate per-key bucket, not generation quota. */
  tokenizePerMinute: 120,
  /** Upstream generation timeout. Serverless functions are capped at 120 s. */
  requestTimeoutMs: 100_000,
  demo: {
    maxPromptChars: 260,
    maxNewTokens: 80,
    defaultNewTokens: 64,
    requests: 6,
    windowMs: 5 * 60_000,
  },
} as const;

export const KEY_PREFIX = "qs_live_";
/** Length of the stored, human-readable key prefix, e.g. `qs_live_Ab3d`. */
export const KEY_PREFIX_LEN = KEY_PREFIX.length + 4;
