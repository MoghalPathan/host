// Minimal tokenizer for the code blocks; returns spans rather than HTML.
// This keeps highlighting dependency-free and safe to render with React.

// Tiny dependency-free syntax highlighter used by the dark code blocks.
// Not a full parser — just enough tokenization to make cURL, JSON, Python and JS
// samples pleasant to read.

export type CodeLang = "bash" | "json" | "python" | "js";

export type TokenKind = "plain" | "comment" | "string" | "number" | "keyword" | "key" | "flag" | "fn" | "punct";

export interface Token {
  text: string;
  kind: TokenKind;
}

const KEYWORDS: Record<Exclude<CodeLang, "json">, Set<string>> = {
  bash: new Set(["curl", "export", "echo", "python", "python3", "node", "npm", "npx"]),
  python: new Set([
    "import", "from", "as", "def", "return", "if", "elif", "else", "for", "while", "in", "not", "and", "or",
    "try", "except", "finally", "raise", "with", "class", "True", "False", "None", "lambda", "pass", "break",
    "continue", "yield", "async", "await", "is",
  ]),
  js: new Set([
    "const", "let", "var", "await", "async", "function", "return", "if", "else", "for", "of", "in", "new",
    "import", "from", "export", "default", "try", "catch", "finally", "throw", "typeof", "instanceof", "class",
    "extends", "true", "false", "null", "undefined", "interface", "type", "as", "void",
  ]),
};

const PATTERNS: Record<Exclude<CodeLang, "json">, RegExp> = {
  // Order matters: comments, then strings, then numbers/keywords/calls.
  bash: /#[^\n]*|"(?:\\.|[^"\\])*"|'[^']*'|(?<=\s)--?[A-Za-z][\w-]*|\b(?:curl|export|echo|python3?|node|npm|npx)\b|\b\d+(?:\.\d+)?\b|[|>]/g,
  python:
    /#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:import|from|as|def|return|if|elif|else|for|while|in|not|and|or|try|except|finally|raise|with|class|True|False|None|lambda|pass|break|continue|yield|async|await|is)\b|\b\d+(?:\.\d+)?\b|[A-Za-z_]\w*(?=\s*\()/g,
  js:
    /\/\/[^\n]*|\/\*[\s\S]*?\*\/|`(?:\\[\s\S]|[^`])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:const|let|var|await|async|function|return|if|else|for|of|in|new|import|from|export|default|try|catch|finally|throw|typeof|instanceof|class|extends|true|false|null|undefined|interface|type|as|void)\b|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*(?=\s*\()/g,
};

function classify(lang: Exclude<CodeLang, "json">, text: string): TokenKind {
  if (text.startsWith("#") || text.startsWith("//") || text.startsWith("/*")) return "comment";
  if (text.startsWith('"') || text.startsWith("'") || text.startsWith("`")) return "string";
  if (/^\d/.test(text)) return "number";
  if (KEYWORDS[lang].has(text)) return "keyword";
  if (lang === "bash" && text.startsWith("-")) return "flag";
  if (lang === "bash" && (text === "|" || text === ">")) return "punct";
  if (/^[A-Za-z_$]/.test(text)) return "fn";
  return "plain";
}

function tokenizeJson(code: string): Token[] {
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const out: Token[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    if (m.index > last) out.push({ text: code.slice(last, m.index), kind: "plain" });
    if (m[1] !== undefined) {
      if (m[2] !== undefined) {
        out.push({ text: m[1], kind: "key" });
        out.push({ text: m[2], kind: "punct" });
      } else {
        out.push({ text: m[1], kind: "string" });
      }
    } else if (m[0] === "true" || m[0] === "false" || m[0] === "null") {
      out.push({ text: m[0], kind: "keyword" });
    } else {
      out.push({ text: m[0], kind: "number" });
    }
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push({ text: code.slice(last), kind: "plain" });
  return out;
}

export function tokenizeCode(code: string, lang: CodeLang = "bash"): Token[] {
  if (lang === "json") return tokenizeJson(code);
  const re = new RegExp(PATTERNS[lang].source, "g");
  const out: Token[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if (m.index > last) out.push({ text: code.slice(last, m.index), kind: "plain" });
    out.push({ text: m[0], kind: classify(lang, m[0]) });
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push({ text: code.slice(last), kind: "plain" });
  return out;
}

/** Tailwind text colour per token kind, tuned for the dark `night` code surface. */
export const TOKEN_CLASS: Record<TokenKind, string> = {
  plain: "text-[#dde3ee]",
  comment: "text-[#6e7a8e] italic",
  string: "text-[#9ed8a9]",
  number: "text-[#f0b56b]",
  keyword: "text-[#93b4ff]",
  key: "text-[#8fc7ff]",
  flag: "text-[#e9b872]",
  fn: "text-[#f1d27c]",
  punct: "text-[#9aa5b8]",
};
