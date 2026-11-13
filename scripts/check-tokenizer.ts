// Parity check: compares the TypeScript tokenizer with reference vectors produced by
// the original Python tokenizer (tools: qriosera.tokenizer.load_tokenizer(...)._tokenizer.encode).
// Usage: npx tsx scripts/check-tokenizer.ts <reference.json>
import fs from "node:fs";
import { encode, decode, countTokens } from "../src/lib/tokenizer";

const refPath = process.argv[2];
if (!refPath) {
  console.error("usage: tsx scripts/check-tokenizer.ts <reference.json>");
  process.exit(2);
}
const ref = JSON.parse(fs.readFileSync(refPath, "utf8")) as Array<{ text: string; ids: number[]; tokens: string[]; decoded: string }>;

let fails = 0;
for (const row of ref) {
  const got = encode(row.text);
  const okIds = JSON.stringify(got.ids) === JSON.stringify(row.ids);
  const okToks = JSON.stringify(got.tokens) === JSON.stringify(row.tokens);
  const okDec = decode(row.ids) === row.decoded;
  const okCount = countTokens(row.text) === row.ids.length;
  if (!okIds || !okToks || !okDec || !okCount) {
    fails++;
    console.log("MISMATCH", JSON.stringify(row.text.slice(0, 70)));
    if (!okIds) console.log("  ids py:", row.ids.join(","), "\n  ids ts:", got.ids.join(","));
    if (!okToks) console.log("  tok py:", row.tokens.join("|"), "\n  tok ts:", got.tokens.join("|"));
    if (!okDec) console.log("  dec py:", JSON.stringify(row.decoded), "ts:", JSON.stringify(decode(row.ids)));
  }
}
console.log(`${ref.length - fails}/${ref.length} tokenizer vectors match`);
process.exit(fails ? 1 : 0);
