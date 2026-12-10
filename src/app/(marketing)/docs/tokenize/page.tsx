// Reference for POST /v1/tokenize and the byte-level BPE tokenizer.

import type { Metadata } from "next";
import { CodeBlock } from "@/components/CodeBlock";
import { Callout, EndpointBadge, FieldTable, NextLinks, PageHead } from "@/components/docs/DocsBits";
import { formatNumber } from "@/lib/format";
import { MODEL } from "@/lib/model-info";
import { getBaseUrl } from "@/lib/site";
import { encode } from "@/lib/tokenizer";

export const metadata: Metadata = {
  title: "Tokenize text — API reference",
  description:
    "Tokenize text with the exact byte-level BPE tokenizer QrioSera-1 was trained with, using POST /v1/tokenize.",
};

export default async function TokenizePage() {
  const baseUrl = await getBaseUrl();
  const sampleText = "Once upon a time, a little robot named Pip";
  const encoded = encode(sampleText);

  const requestExample = `curl ${baseUrl}/v1/tokenize \\
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"text": "Once upon a time, a little robot named Pip"}'`;

  const responseExample = JSON.stringify(
    {
      object: "token_list",
      model: MODEL.id,
      count: encoded.ids.length,
      ids: encoded.ids,
      tokens: encoded.tokens,
    },
    null,
    2,
  );

  return (
    <>
      <PageHead
        eyebrow="Documentation · API reference"
        title="Tokenize text"
        lead="Token counts drive your output length, context window and usage bill — so QrioSera doesn’t approximate them. This endpoint runs the exact byte-level BPE tokenizer the model was trained with, in-process, in milliseconds."
      />

      <EndpointBadge method="POST" path="/v1/tokenize" />
      <p>
        <strong>Authentication:</strong> Bearer API key · <strong>Content-Type:</strong>{" "}
        <code>application/json</code> · <strong>Body limit:</strong> 64 KB
      </p>
      <p>
        Tokenization is local (no GPU or upstream call) and does <strong>not</strong> count against generation rate
        limits or usage logs.
      </p>

      <h2 id="request">Request</h2>
      <CodeBlock code={requestExample} lang="bash" filename="Terminal" />

      <FieldTable
        rows={[
          {
            name: "text",
            type: "string",
            description:
              "Text to tokenize. May be empty (returns count 0) and up to 10,000 Unicode code points. There is no truncation — longer input returns 400 invalid_value.",
          },
        ]}
      />

      <h2 id="response">Response</h2>
      <p>
        For <code>{sampleText}</code> the endpoint returns:
      </p>
      <CodeBlock code={responseExample} lang="json" filename="200 OK · application/json" />

      <FieldTable
        rows={[
          {
            name: "object",
            type: "string",
            description: (
              <>
                Always <code>token_list</code>.
              </>
            ),
          },
          {
            name: "model",
            type: "string",
            description: (
              <>
                Always <code>qriosera-1</code>.
              </>
            ),
          },
          { name: "count", type: "integer", description: "Number of tokens — equal to ids.length." },
          {
            name: "ids",
            type: "integer[]",
            description:
              "Token ids in order. The vocabulary has 8,000 entries: id 0 is <pad> and id 1 is <eos>; byte-level BPE tokens occupy the rest.",
          },
          {
            name: "tokens",
            type: "string[]",
            description:
              "Human-readable token strings aligned with ids. Spaces are shown as Ġ (U+0120) because the tokenizer maps every byte to a printable character before merging; don’t send these strings back to the API — send raw text.",
          },
        ]}
      />

      <h2 id="how-it-works">How the tokenizer works</h2>
      <ul>
        <li>
          <strong>Byte-level BPE.</strong> Text is converted to UTF-8 bytes, each byte is mapped to a printable Unicode
          character, and the result is merged using {formatNumber(MODEL.merges)} learned merge rules into a vocabulary
          of {formatNumber(MODEL.vocab)} tokens. Any text — including emoji, code and rare characters — can be encoded.
        </li>
        <li>
          <strong>No surprises for unusual characters.</strong> A character outside the training distribution simply
          becomes several byte tokens; token counts for emoji and symbols will be higher than for plain English.
        </li>
        <li>
          <strong>GPT-2-style pre-tokenization.</strong> Contractions and runs of letters, numbers, punctuation and
          whitespace are split before merging, exactly as in the original tokenizer used for training.
        </li>
        <li>
          <strong>No special-token parsing.</strong> Strings like <code>&lt;eos&gt;</code> are tokenized as ordinary
          characters; you cannot inject control tokens through the prompt.
        </li>
      </ul>

      <Callout tone="info" title="When to use it">
        Use <code>/v1/tokenize</code> in your tests to check how long prompts or expected outputs will be, to explain
        your usage numbers, or to teach how tokenization works. The generation endpoint counts tokens for you
        automatically — you never need to send token ids.
      </Callout>

      <NextLinks
        links={[
          {
            href: "/docs/generations",
            title: "Generate text",
            blurb: "Continue a prompt and get exact token usage back.",
          },
          {
            href: "/docs/models",
            title: "Models & model card",
            blurb: "Context window, vocabulary, training details and limitations.",
          },
        ]}
      />
    </>
  );
}
