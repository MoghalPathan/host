// Copies the QrioSera byte-level BPE tokenizer into the platform as JSON modules.
// Usage: node scripts/import-tokenizer.mjs "C:/Desktop/QrioSera/tokenizer"
import fs from "node:fs";
import path from "node:path";

const src = process.argv[2] || "C:/Desktop/QrioSera/tokenizer";
const outDir = path.join(process.cwd(), "src", "lib", "tokenizer");
fs.mkdirSync(outDir, { recursive: true });

const vocab = JSON.parse(fs.readFileSync(path.join(src, "vocab.json"), "utf8"));
const mergesRaw = fs.readFileSync(path.join(src, "merges.txt"), "utf8");
const merges = mergesRaw
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l.length > 0 && !l.startsWith("#version"));

fs.writeFileSync(path.join(outDir, "vocab.json"), JSON.stringify(vocab), "utf8");
fs.writeFileSync(path.join(outDir, "merges.json"), JSON.stringify(merges), "utf8");
console.log(`vocab entries: ${Object.keys(vocab).length}, merges: ${merges.length}`);
