// Training guide: train QrioSera-1 from scratch, run the inference server and point this
// platform at it. Commands mirror the public MoghalPathan/QrioSera README.

import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { CodeBlock } from "@/components/CodeBlock";
import { Callout, NextLinks, PageHead } from "@/components/docs/DocsBits";
import { formatNumber } from "@/lib/format";
import { LIMITS, MODEL } from "@/lib/model-info";

export const metadata: Metadata = {
  title: "Train it yourself",
  description:
    "Train QrioSera-1 from scratch: install the training repository, prepare TinyStories data, train the 29.4M-parameter model, generate a story, serve the FastAPI inference API and connect QrioSera Platform to it.",
};

export default function TrainingPage() {
  const clone = `git clone ${MODEL.repoUrl}.git
cd QrioSera`;

  const setup = `python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt`;

  const prepare = `python -m qriosera.data`;

  const train = `python scripts/train.py --out checkpoints --max_iters 5000`;

  const generate = `python -m qriosera.generate \\
  --ckpt checkpoints/best.pt \\
  --prompt "Once upon a time"`;

  const serve = `uvicorn serve.app:app --host 127.0.0.1 --port 8000`;

  const health = `curl http://127.0.0.1:8000/health`;

  const healthResponse = JSON.stringify({ status: "ok", parameters: MODEL.params }, null, 2);

  const generateRequest = `curl -X POST http://127.0.0.1:8000/generate \\
  -H "Content-Type: application/json" \\
  -d '{"prompt":"Once upon a time","max_new_tokens":120}'`;

  const generateResponse = `{
  "text": "Once upon a time there was a little girl named Lily. ...",
  "tokens": 84
}`;

  const connect = `QRIOSERA_UPSTREAM_URL=http://127.0.0.1:8000
# Restart the platform process after changing the environment variable.`;

  return (
    <>
      <PageHead
        eyebrow="Documentation · Training"
        title="Train it yourself."
        lead="QrioSera-1 is small enough to train and serve on your own hardware. This guide walks through the exact steps from the public training repository: install, prepare TinyStories, train the model, generate a story, run the FastAPI server and point QrioSera Platform at it."
      />

      <Callout tone="info" title="Everything is Apache-2.0">
        The training code, tokenizer and weights are open. You can retrain the model, run the inference server
        locally, or skip training and use the published{" "}
        <a href={MODEL.weightsUrl} target="_blank" rel="noreferrer noopener">
          Hugging Face weights
        </a>
        .
      </Callout>

      <h2 id="what-you-need">What you need</h2>
      <ul>
        <li>
          <strong>Python 3.10 or later.</strong>
        </li>
        <li>
          <strong>A GPU is strongly recommended.</strong> Training runs on CUDA when available and falls back to CPU
          otherwise, which is much slower. The published QrioSera-1 run used a single free Colab T4 for{" "}
          {formatNumber(MODEL.trainSteps)} steps (about {MODEL.trainTime.replace("~", "")}).
        </li>
        <li>
          <strong>An internet connection.</strong> The data preparation step downloads TinyStories from Hugging Face,
          and the inference server downloads the pretrained weights if no local checkpoint is present.
        </li>
      </ul>

      <h2 id="setup">1. Clone and install</h2>
      <p>
        Start from the{" "}
        <a href={MODEL.repoUrl} target="_blank" rel="noreferrer noopener">
          MoghalPathan/QrioSera repository
        </a>{" "}
        <ArrowUpRight className="inline h-3.5 w-3.5 text-muted" aria-hidden="true" />
        , create a virtual environment and install the dependencies from <code>requirements.txt</code>.
      </p>
      <CodeBlock code={clone} lang="bash" filename="Terminal" />
      <CodeBlock code={setup} lang="bash" filename="Terminal" />
      <p>
        On Windows PowerShell, activate the environment with <code>.venv\Scripts\Activate.ps1</code> instead of{" "}
        <code>source .venv/bin/activate</code>.
      </p>

      <h2 id="prepare-data">2. Prepare TinyStories and the tokenizer</h2>
      <p>
        QrioSera-1 was trained on {formatNumber(MODEL.trainStories)} TinyStories with a byte-level BPE tokenizer of{" "}
        {formatNumber(MODEL.vocab)} tokens ({formatNumber(MODEL.merges)} merges). One command downloads the dataset,
        tokenizes it and trains the tokenizer:
      </p>
      <CodeBlock code={prepare} lang="bash" filename="Terminal" />
      <p>
        This writes <code>data/train.bin</code>, <code>data/val.bin</code> and the tokenizer files under{" "}
        <code>tokenizer/</code>. The download can take a while depending on your connection.
      </p>

      <h2 id="train">3. Train the model</h2>
      <p>
        Training is a small, handwritten decoder-only GPT (pre-norm blocks, causal self-attention, GELU MLP, tied
        embeddings) optimized with AdamW, cosine learning-rate decay and mixed precision. Checkpoints go to{" "}
        <code>checkpoints/</code>.
      </p>
      <CodeBlock code={train} lang="bash" filename="Terminal" />
      <p>
        The reference configuration is {MODEL.layers} layers, {MODEL.heads} heads, an embedding width of{" "}
        {MODEL.dModel} and a {MODEL.context}-token context — {formatNumber(MODEL.params)} parameters. That run reached a
        validation loss of {MODEL.valLoss}. The same codebase also trains a 10.3M-parameter variant.
      </p>

      <h2 id="generate">4. Generate a story from the CLI</h2>
      <p>Once training finishes, continue a prompt from the best checkpoint:</p>
      <CodeBlock code={generate} lang="bash" filename="Terminal" />
      <p>
        Optional flags mirror the API defaults: <code>--max_new_tokens</code> ({LIMITS.defaultMaxNewTokens}),{" "}
        <code>--temperature</code> ({LIMITS.defaultTemperature}) and <code>--top_k</code> ({LIMITS.defaultTopK}). A
        story checkpoint is best at simple children’s stories, not instructions or chat.
      </p>

      <h2 id="serve">5. Run the inference API</h2>
      <p>
        The FastAPI server exposes <code>GET /health</code> and <code>POST /generate</code> on CPU. Start it from the
        repository root:
      </p>
      <CodeBlock code={serve} lang="bash" filename="Terminal" />
      <p>
        The server loads <code>checkpoints/qriosera_30m.pt</code>. If that file is missing, it downloads the pretrained
        checkpoint from the Hugging Face repository on startup. Set <code>MODEL_PATH</code> to load a different local
        checkpoint (for example <code>checkpoints/best.pt</code>), and <code>TOK_DIR</code> if your tokenizer lives
        elsewhere.
      </p>
      <p>Check that it is up:</p>
      <CodeBlock code={health} lang="bash" filename="Terminal" />
      <CodeBlock code={healthResponse} lang="json" filename="200 OK · application/json" />
      <p>
        Then generate through the API. The raw server accepts <code>prompt</code> (1–{LIMITS.maxPromptChars}{" "}
        characters), <code>max_new_tokens</code> (1–{LIMITS.maxNewTokens}, default {LIMITS.defaultMaxNewTokens}),{" "}
        <code>temperature</code> ({LIMITS.minTemperature}–{LIMITS.maxTemperature}, default{" "}
        {LIMITS.defaultTemperature}) and <code>top_k</code> (1–{LIMITS.maxTopK}, default {LIMITS.defaultTopK}).
      </p>
      <CodeBlock code={generateRequest} lang="bash" filename="Terminal" />
      <CodeBlock code={generateResponse} lang="json" filename="200 OK · application/json" />
      <p>
        The server returns the decoded prompt plus continuation in <code>text</code> and the number of new tokens in{" "}
        <code>tokens</code>. QrioSera Platform calls this same endpoint, strips the echoed prompt and returns only the
        continuation from its own <code>POST /v1/generations</code> route.
      </p>

      <h2 id="connect-platform">6. Point QrioSera Platform at your server</h2>
      <p>
        The platform reaches its upstream through the <code>QRIOSERA_UPSTREAM_URL</code> environment variable. Set it
        to your local server and restart the platform; every new generation will use your checkpoint.
      </p>
      <CodeBlock code={connect} lang="bash" filename=".env.local" />
      <p>
        The gateway sends <code>POST /generate</code> and probes <code>GET /health</code> on that base URL. In
        production this site uses <code>http://127.0.0.1:7860</code> over loopback; if you leave the variable unset,
        the platform defaults to <code>https://qriosera.duckdns.org</code>.
      </p>

      <Callout tone="warn" title="Checkpoint compatibility">
        Keep the platform’s stricter public contract in mind when swapping models: the upstream response must include
        string <code>text</code> and numeric <code>tokens</code> fields, and requests are validated against the
        published limits before they reach your server.
      </Callout>

      <h2 id="pretrained">Rather use the published weights?</h2>
      <p>
        You do not have to train from scratch to self-host QrioSera-1. The 29.4M-parameter checkpoint and tokenizer are
        on{" "}
        <a href={MODEL.weightsUrl} target="_blank" rel="noreferrer noopener">
          Hugging Face
        </a>{" "}
        <ArrowUpRight className="inline h-3.5 w-3.5 text-muted" aria-hidden="true" />
        , and the inference server fetches the checkpoint automatically when{" "}
        <code>checkpoints/qriosera_30m.pt</code> is not present. The training data is{" "}
        <a href={MODEL.datasetUrl} target="_blank" rel="noreferrer noopener">
          TinyStories
        </a>{" "}
        (Eldan &amp; Li, 2023).
      </p>

      <NextLinks
        links={[
          {
            href: "/model",
            title: "Model & training repository",
            blurb: "Architecture, pipeline and the live GitHub repository behind QrioSera-1.",
          },
          {
            href: "/docs/models",
            title: "Models & model card",
            blurb: "Specs, training details, limitations and license of QrioSera-1.",
          },
          {
            href: "/docs/generations",
            title: "Generate text",
            blurb: "Every parameter and response field of the platform's POST /v1/generations.",
          },
          {
            href: "/docs/examples",
            title: "Examples",
            blurb: "Copy-paste Python, Node.js and cURL clients for the hosted API.",
          },
        ]}
      />
    </>
  );
}
