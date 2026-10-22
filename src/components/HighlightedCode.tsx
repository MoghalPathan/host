import type { ReactNode } from "react";
import { TOKEN_CLASS, tokenizeCode, type CodeLang } from "@/lib/highlight";

/** Pure (server or client) highlighted code fragment. Wrap in <pre><code>. */
export function HighlightedCode({ code, lang = "bash" }: { code: string; lang?: CodeLang }): ReactNode {
  const tokens = tokenizeCode(code, lang);
  return (
    <>
      {tokens.map((token, i) => (
        <span key={i} className={TOKEN_CLASS[token.kind]}>
          {token.text}
        </span>
      ))}
    </>
  );
}
