// Byte-level BPE tokenizer ported from the QrioSera-1 training code.
// The vocab/merges JSON files are the source of truth; scripts/check-tokenizer.ts verifies parity.

// Byte-level BPE tokenizer for QrioSera-1 (vocab 8,000).
//
// This is a faithful TypeScript port of the Hugging Face `ByteLevelBPETokenizer`
// that trained the model (vocab.json + merges.txt), so token counts reported by the
// platform match the counts the model actually sees. It is only used server-side.

import vocabJson from "./tokenizer/vocab.json";
import mergesJson from "./tokenizer/merges.json";

const ENCODER = vocabJson as Record<string, number>;
export const VOCAB_SIZE = Object.keys(ENCODER).length;

const ID_TO_TOKEN: string[] = [];
for (const [token, id] of Object.entries(ENCODER)) ID_TO_TOKEN[id] = token;

// Same pair-rank table as the original BPE model: "left right" -> merge order index.
const BPE_RANKS = new Map<string, number>();
(mergesJson as string[]).forEach((merge, index) => BPE_RANKS.set(merge, index));

// GPT-2 / ByteLevel pre-tokenization pattern (case-sensitive contractions, optional
// leading space, then letters / numbers / punctuation / whitespace runs).
const PRETOKEN_RE = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;

// bytes <-> unicode chars: "bytes to unicode" table from GPT-2. Reversible, maps every
// one of the 256 byte values to a printable unicode code point.
function buildByteTables() {
  const byteToChar: string[] = new Array(256);
  const charToByte = new Map<string, number>();
  const isDirect = (b: number) => (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || (b >= 174 && b <= 255);
  let extra = 0;
  for (let b = 0; b < 256; b++) {
    const code = isDirect(b) ? b : 256 + extra++;
    const ch = String.fromCharCode(code);
    byteToChar[b] = ch;
    charToByte.set(ch, b);
  }
  return { byteToChar, charToByte };
}

const { byteToChar: BYTE_TO_CHAR, charToByte: CHAR_TO_BYTE } = buildByteTables();
const UTF8_ENCODER = new TextEncoder();

function idOf(token: string): number {
  const id = ENCODER[token];
  if (id === undefined) throw new Error(`Tokenizer: unknown symbol ${JSON.stringify(token)}`);
  return id;
}

/** Runs the BPE merge loop on one pre-tokenized piece (already byte-mapped). */
function bpe(piece: string): number[] {
  let symbols: string[] = Array.from(piece);
  if (symbols.length > 1) {
    for (;;) {
      let bestRank = Infinity;
      let bestPair = "";
      for (let i = 0; i < symbols.length - 1; i++) {
        const pair = `${symbols[i]} ${symbols[i + 1]}`;
        const rank = BPE_RANKS.get(pair);
        if (rank !== undefined && rank < bestRank) {
          bestRank = rank;
          bestPair = pair;
        }
      }
      if (bestRank === Infinity) break;
      const [left, right] = bestPair.split(" ");
      const merged = left + right;
      const next: string[] = [];
      for (let i = 0; i < symbols.length; i++) {
        if (i < symbols.length - 1 && symbols[i] === left && symbols[i + 1] === right) {
          next.push(merged);
          i++;
        } else {
          next.push(symbols[i]);
        }
      }
      symbols = next;
      if (symbols.length === 1) break;
    }
  }
  return symbols.map(idOf);
}

function encodePiece(piece: string): number[] {
  const bytes = UTF8_ENCODER.encode(piece);
  let mapped = "";
  for (let i = 0; i < bytes.length; i++) mapped += BYTE_TO_CHAR[bytes[i]];
  return bpe(mapped);
}

export interface Tokenized {
  ids: number[];
  tokens: string[];
}

export function encode(text: string): Tokenized {
  const ids: number[] = [];
  const tokens: string[] = [];
  if (text.length === 0) return { ids, tokens };
  PRETOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PRETOKEN_RE.exec(text)) !== null) {
    if (match[0].length === 0) {
      PRETOKEN_RE.lastIndex++;
      continue;
    }
    for (const id of encodePiece(match[0])) {
      ids.push(id);
      tokens.push(ID_TO_TOKEN[id]);
    }
  }
  return { ids, tokens };
}

export function countTokens(text: string): number {
  return encode(text).ids.length;
}

const UTF8_DECODER = new TextDecoder("utf-8");

/** Decodes ids back to text (used by tests and the /v1/tokenize endpoint). */
export function decode(ids: number[]): string {
  const bytes: number[] = [];
  for (const id of ids) {
    const token = ID_TO_TOKEN[id];
    if (token === undefined) continue;
    for (const ch of token) {
      const b = CHAR_TO_BYTE.get(ch);
      if (b !== undefined) bytes.push(b);
    }
  }
  return UTF8_DECODER.decode(new Uint8Array(bytes));
}
