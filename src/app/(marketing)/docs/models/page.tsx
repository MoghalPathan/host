// Model catalog and full QrioSera-1 model card.

import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { CodeBlock } from "@/components/CodeBlock";
import { Callout, EndpointBadge, NextLinks, PageHead } from "@/components/docs/DocsBits";
import { formatCompact, formatNumber } from "@/lib/format";
import { LIMITS, MODEL } from "@/lib/model-info";
import { getBaseUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Models & model card",
  description:
    "QrioSera-1 model card: 29.4M-parameter GPT-style story model trained from scratch on TinyStories, with specs, training details and limitations.",
};

export default async function ModelsPage() {
  const baseUrl = await getBaseUrl();

  const modelsExample = `curl ${baseUrl}/v1/models`;

  const modelsResponse = JSON.stringify(
    {
      object: "list",
      data: [
        {
          id: MODEL.id,
          object: "model",
          created: 1735689600,
          owned_by: MODEL.ownedBy,
          name: MODEL.name,
          description: MODEL.description,
          license: MODEL.license,
          parameters: MODEL.params,
          context_window: MODEL.context,
          vocab_size: MODEL.vocab,
          max_output_tokens: LIMITS.maxNewTokens,
          max_prompt_characters: LIMITS.maxPromptChars,
          endpoints: ["/v1/generations", "/v1/tokenize"],
        },
      ],
    },
    null,
    2,
  );

  return (
    <>
      <PageHead
        eyebrow="Documentation · Models"
        title="Models"
        lead="QrioSera Platform currently serves one model: QrioSera-1, a small GPT-style language model trained from scratch to continue simple children’s stories. Here is the API catalog entry and the full model card."
      />

      <EndpointBadge method="GET" path="/v1/models" />
      <p>
        <strong>Authentication:</strong> none — this endpoint is public. It lists what is servable right now, with
        limits and capabilities.
      </p>

      <CodeBlock code={modelsExample} lang="bash" filename="Terminal" />
      <CodeBlock code={modelsResponse} lang="json" filename="200 OK · application/json" />

      <h2 id="available">Available models</h2>
      <div className="table-wrap scroll-thin">
        <table>
        <thead>
          <tr>
            <th>Model id</th>
            <th>Parameters</th>
            <th>Context</th>
            <th>Max output</th>
            <th>Best for</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>qriosera-1</code>
            </td>
            <td className="font-mono text-[12.5px]">{formatCompact(MODEL.params)}</td>
            <td className="font-mono text-[12.5px]">{MODEL.context} tokens</td>
            <td className="font-mono text-[12.5px]">{LIMITS.maxNewTokens} tokens</td>
            <td>Continuing simple children’s stories</td>
          </tr>
        </tbody>
        </table>
      </div>

      <h2 id="model-card">Model card — QrioSera-1</h2>
      <p>
        QrioSera-1 is a decoder-only transformer language model implemented and trained from scratch in PyTorch. It
        follows a clean, minimal GPT design: pre-norm transformer blocks, GELU feed-forward layers, learned positional
        embeddings, tied input/output embeddings and a byte-level BPE tokenizer trained alongside it.
      </p>

      <div className="table-wrap scroll-thin">
        <table>
        <thead>
          <tr>
            <th>Property</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Architecture</td>
            <td>Decoder-only GPT (pre-norm, LayerNorm, GELU MLP, tied lm_head)</td>
          </tr>
          <tr>
            <td>Parameters</td>
            <td className="font-mono text-[12.5px]">{formatNumber(MODEL.params)}</td>
          </tr>
          <tr>
            <td>Layers / heads</td>
            <td className="font-mono text-[12.5px]">
              {MODEL.layers} blocks · {MODEL.heads} heads
            </td>
          </tr>
          <tr>
            <td>Embedding dimension</td>
            <td className="font-mono text-[12.5px]">{MODEL.dModel}</td>
          </tr>
          <tr>
            <td>Context window</td>
            <td className="font-mono text-[12.5px]">{MODEL.context} tokens (block size)</td>
          </tr>
          <tr>
            <td>Tokenizer</td>
            <td className="font-mono text-[12.5px]">
              Byte-level BPE · {formatNumber(MODEL.vocab)} tokens · {formatNumber(MODEL.merges)} merges
            </td>
          </tr>
          <tr>
            <td>Training data</td>
            <td>
              {formatNumber(MODEL.trainStories)} stories from TinyStories (Eldan &amp; Li, 2023)
            </td>
          </tr>
          <tr>
            <td>Training</td>
            <td>
              {formatNumber(MODEL.trainSteps)} steps · single {MODEL.gpu} · {MODEL.trainTime}
            </td>
          </tr>
          <tr>
            <td>Validation loss</td>
            <td className="font-mono text-[12.5px]">1.78 (10.3M variant: 1.94)</td>
          </tr>
          <tr>
            <td>Checkpoint</td>
            <td>~118 MB on disk · CPU inference in this deployment</td>
          </tr>
          <tr>
            <td>License</td>
            <td>Apache-2.0 (code and weights)</td>
          </tr>
        </tbody>
        </table>
      </div>

      <h3>Training details</h3>
      <ul>
        <li>
          <strong>Objective:</strong> standard next-token prediction with cross-entropy loss. Each training example is
          a TinyStories story terminated by <code>&lt;eos&gt;</code>, packed into fixed {MODEL.context}-token blocks.
        </li>
        <li>
          <strong>Tokenizer:</strong> a byte-level BPE tokenizer with an {formatNumber(MODEL.vocab)}-token vocabulary
          ({formatNumber(MODEL.merges)} merges) trained on TinyStories. The model’s context window is counted in these
          tokens.
        </li>
        <li>
          <strong>Scale:</strong> a {formatCompact(MODEL.params)}-parameter configuration trained in {MODEL.trainTime}{" "}
          on a free Colab T4 for {formatNumber(MODEL.trainSteps)} steps, reaching a validation loss of {MODEL.valLoss}.
          The same codebase trains a 10.3M-parameter variant.
        </li>
        <li>
          <strong>Serving:</strong> the upstream FastAPI server loads the checkpoint on CPU, serializes generation with
          a lock and exposes <code>POST /generate</code>. QrioSera Platform validates requests, enforces keys and
          limits, and proxies to that server.
        </li>
      </ul>

      <h2 id="limitations">Limitations</h2>
      <Callout tone="warn" title="Read this before building on QrioSera-1">
        QrioSera-1 is a tiny, openly developed research model. It is impressive for its size on{" "}
        <em>simple children’s stories</em> — and unsuitable for almost everything else. Design your product around that
        strength.
      </Callout>
      <ul>
        <li>
          <strong>Stories only, not instructions.</strong> It continues text. Prompts like “write a poem about” or
          “explain” are treated as story openings and produce rambling continuations.
        </li>
        <li>
          <strong>No world knowledge or reasoning.</strong> Expect invented names, inconsistent characters, wonky
          grammar and plot drift — especially with high temperature or long outputs.
        </li>
        <li>
          <strong>Short memory.</strong> The model only ever sees the last {MODEL.context} tokens of the prompt plus
          what it has written. Longer prompts are accepted, but older tokens are ignored during generation.
        </li>
        <li>
          <strong>English-centric.</strong> Training data is English. Other languages are tokenized as bytes and rarely
          produce coherent text.
        </li>
        <li>
          <strong>No safety tuning or moderation.</strong> The base model was not fine-tuned with RLHF or safety
          filters. Apply your own moderation and product constraints.
        </li>
        <li>
          <strong>Not for high-stakes use.</strong> Don’t use outputs for factual, medical, legal, financial or
          safety-critical decisions. No uptime SLA is offered during the beta.
        </li>
      </ul>

      <h2 id="license">License and links</h2>
      <p>
        QrioSera-1’s code and weights are released under the{" "}
        <a href="https://www.apache.org/licenses/LICENSE-2.0" target="_blank" rel="noreferrer noopener">
          Apache-2.0 license
        </a>
        . You can inspect, run, modify and redistribute them, or self-host the model without platform limits.
      </p>
      <ul>
        <li>
          <a href={MODEL.repoUrl} target="_blank" rel="noreferrer noopener">
            Source code, training script and inference server on GitHub
          </a>{" "}
          <ArrowUpRight className="inline h-3.5 w-3.5 text-muted" aria-hidden="true" />
        </li>
        <li>
          <a href={MODEL.weightsUrl} target="_blank" rel="noreferrer noopener">
            Checkpoint and tokenizer on Hugging Face
          </a>{" "}
          <ArrowUpRight className="inline h-3.5 w-3.5 text-muted" aria-hidden="true" />
        </li>
        <li>
          <a href={MODEL.datasetUrl} target="_blank" rel="noreferrer noopener">
            TinyStories dataset on Hugging Face
          </a>{" "}
          <ArrowUpRight className="inline h-3.5 w-3.5 text-muted" aria-hidden="true" />
        </li>
        <li>
          <a href="https://arxiv.org/abs/2305.07759" target="_blank" rel="noreferrer noopener">
            TinyStories: How Small Can Language Models Be and Still Speak Coherent English? (Eldan &amp; Li, 2023)
          </a>{" "}
          <ArrowUpRight className="inline h-3.5 w-3.5 text-muted" aria-hidden="true" />
        </li>
      </ul>

      <NextLinks
        links={[
          {
            href: "/docs/generations",
            title: "Generate text",
            blurb: "Call the model with POST /v1/generations and read its response.",
          },
          {
            href: "/docs/rate-limits",
            title: "Rate limits",
            blurb: "The free beta limits and how to handle 429 responses.",
          },
          {
            href: "/playground",
            title: "Try the playground",
            blurb: "Experiment with temperature, top-k and output length in your browser.",
          },
          {
            href: "/docs/examples",
            title: "Examples",
            blurb: "Copy-paste Python and JavaScript clients with retries.",
          },
          {
            href: "/docs/training",
            title: "Train it yourself",
            blurb: "Train the model from scratch, run the inference server and connect the platform.",
          },
        ]}
      />
    </>
  );
}
