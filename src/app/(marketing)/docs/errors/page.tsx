// Error taxonomy: status codes, stable error codes and retry guidance.

import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/CodeBlock";
import { Callout, NextLinks, PageHead } from "@/components/docs/DocsBits";
import { LIMITS } from "@/lib/model-info";

export const metadata: Metadata = {
  title: "Errors",
  description:
    "QrioSera API error format, HTTP status codes, machine-readable error codes and retry guidance.",
};

export default function ErrorsPage() {
  const errorShape = `{
  "error": {
    "message": "max_new_tokens must be between 1 and 300 (got 500).",
    "type": "invalid_request_error",
    "code": "invalid_value",
    "param": "max_new_tokens"
  }
}`;

  return (
    <>
      <PageHead
        eyebrow="Documentation · API reference"
        title="Errors"
        lead="Every failure — from a typo in a parameter name to an unreachable model server — uses one JSON error shape with a stable machine-readable code, so your retry and alerting logic never has to parse prose."
      />

      <h2 id="shape">Error shape</h2>
      <CodeBlock code={errorShape} lang="json" filename="400 Bad Request · application/json" />
      <ul>
        <li>
          <code>error.message</code> — human-readable explanation. Wording may change; don’t match on it.
        </li>
        <li>
          <code>error.type</code> — broad category: <code>invalid_request_error</code>,{" "}
          <code>authentication_error</code>, <code>rate_limit_error</code>, <code>upstream_error</code> or{" "}
          <code>api_error</code>.
        </li>
        <li>
          <code>error.code</code> — stable, machine-readable code (see tables below). Branch on this.
        </li>
        <li>
          <code>error.param</code> — present on validation errors; names the field that needs fixing (for example{" "}
          <code>prompt</code> or <code>max_new_tokens</code>).
        </li>
      </ul>
      <p>
        Error responses also carry an <code>x-request-id</code> header. For generation failures it equals the
        generation id; include it when reporting a problem.
      </p>

      <h2 id="status-codes">HTTP status codes</h2>
      <div className="table-wrap scroll-thin">
        <table>
        <thead>
          <tr>
            <th>Status</th>
            <th>Type</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="font-mono text-[12.5px]">400</td>
            <td>
              <code>invalid_request_error</code>
            </td>
            <td>Malformed JSON, missing or invalid parameters, or a request body that isn’t a JSON object.</td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">401</td>
            <td>
              <code>authentication_error</code>
            </td>
            <td>Missing or invalid API key. Never retry unchanged — fix the header or create a new key.</td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">404</td>
            <td>
              <code>invalid_request_error</code>
            </td>
            <td>
              Unknown API path (returned by the edge proxy) or a resource not found (for example revoking an unknown
              key id).
            </td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">405</td>
            <td>
              <code>invalid_request_error</code>
            </td>
            <td>
              Method not allowed for this path. The response includes an <code>Allow</code> header listing valid
              methods.
            </td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">409</td>
            <td>
              <code>invalid_request_error</code>
            </td>
            <td>
              Conflict — an account with this email already exists, or a key was changed by another request (
              <code>key_conflict</code>).
            </td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">411</td>
            <td>
              <code>invalid_request_error</code>
            </td>
            <td>
              Request body was sent chunked (<code>Transfer-Encoding: chunked</code>) without a{" "}
              <code>Content-Length</code>. Send a fixed-length JSON body.
            </td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">413</td>
            <td>
              <code>invalid_request_error</code>
            </td>
            <td>
              Request body is larger than the route cap: 32 KB for generations, playground, demo and auth; 64 KB for
              tokenize; 16 KB for showcase publishing; 8 KB for account and key management.
            </td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">415</td>
            <td>
              <code>invalid_request_error</code>
            </td>
            <td>
              A non-empty body was sent without <code>Content-Type: application/json</code> (or{" "}
              <code>application/*+json</code>).
            </td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">429</td>
            <td>
              <code>rate_limit_error</code>
            </td>
            <td>
              A rate limit or quota was exceeded. Honour <code>Retry-After</code>.
            </td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">500</td>
            <td>
              <code>api_error</code>
            </td>
            <td>Unexpected error inside the platform. Safe to retry once or twice with backoff.</td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">502</td>
            <td>
              <code>upstream_error</code>
            </td>
            <td>The model server was unreachable, returned an error, or sent an unreadable response.</td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">503</td>
            <td>
              <code>upstream_error</code>
            </td>
            <td>The model server is busy (it answered 429/503). Back off and retry.</td>
          </tr>
          <tr>
            <td className="font-mono text-[12.5px]">504</td>
            <td>
              <code>upstream_error</code>
            </td>
            <td>
              The model server did not finish within {Math.round(LIMITS.requestTimeoutMs / 1000)} seconds. Try a shorter{" "}
              <code>max_new_tokens</code>.
            </td>
          </tr>
        </tbody>
        </table>
      </div>

      <h2 id="api-codes">API error codes</h2>
      <p>Codes returned by the public <code>/v1</code> endpoints:</p>
      <div className="table-wrap scroll-thin">
        <table>
        <thead>
          <tr>
            <th>Code</th>
            <th>Status</th>
            <th>What it means</th>
            <th>What to do</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>missing_required_parameter</code>
            </td>
            <td>400</td>
            <td>
              <code>prompt</code> was not provided.
            </td>
            <td>Add the field.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_type</code>
            </td>
            <td>400</td>
            <td>Wrong JSON type — e.g. a string where a number is required, or a non-string prompt/text.</td>
            <td>Check the <code>param</code> field and send the right type.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_value</code>
            </td>
            <td>400</td>
            <td>
              Value out of range or empty: prompt over {LIMITS.maxPromptChars} characters, blank prompt,{" "}
              <code>max_new_tokens</code> outside 1–{LIMITS.maxNewTokens}, <code>temperature</code> outside{" "}
              {LIMITS.minTemperature}–{LIMITS.maxTemperature}, <code>top_k</code> outside 1–{LIMITS.maxTopK}, or tokenize
              text over 10,000 characters.
            </td>
            <td>Clamp the value to the documented range.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_request</code>
            </td>
            <td>400</td>
            <td>The request body is not a JSON object (array, string, number…).</td>
            <td>Send an object such as <code>{`{"prompt": "..."}`}</code>.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_json</code>
            </td>
            <td>400</td>
            <td>The body was empty or not valid JSON.</td>
            <td>Fix serialization and send <code>Content-Type: application/json</code>.</td>
          </tr>
          <tr>
            <td>
              <code>payload_too_large</code>
            </td>
            <td>413</td>
            <td>Body exceeds the size cap (32 KB for generations, 64 KB for tokenize).</td>
            <td>Shorten the payload.</td>
          </tr>
          <tr>
            <td>
              <code>unsupported_media_type</code>
            </td>
            <td>415</td>
            <td>The body was not sent as JSON.</td>
            <td>
              Send <code>Content-Type: application/json</code>.
            </td>
          </tr>
          <tr>
            <td>
              <code>length_required</code>
            </td>
            <td>411</td>
            <td>The body was sent chunked without a <code>Content-Length</code>.</td>
            <td>Send a fixed-length body.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_content_length</code>
            </td>
            <td>400</td>
            <td>The <code>Content-Length</code> header is not a non-negative integer.</td>
            <td>Fix the header.</td>
          </tr>
          <tr>
            <td>
              <code>method_not_allowed</code>
            </td>
            <td>405</td>
            <td>This route does not accept the HTTP method.</td>
            <td>
              Use a method from the <code>Allow</code> header.
            </td>
          </tr>
          <tr>
            <td>
              <code>not_found</code>
            </td>
            <td>404</td>
            <td>No API endpoint matches this path.</td>
            <td>Check the path against the documentation.</td>
          </tr>
          <tr>
            <td>
              <code>missing_api_key</code>
            </td>
            <td>401</td>
            <td>No <code>Authorization</code> header on an authenticated endpoint.</td>
            <td>
              Send <code>Authorization: Bearer qs_live_…</code>.
            </td>
          </tr>
          <tr>
            <td>
              <code>invalid_api_key</code>
            </td>
            <td>401</td>
            <td>The key is malformed, unknown or has been revoked.</td>
            <td>Check the key or create a new one in the dashboard.</td>
          </tr>
          <tr>
            <td>
              <code>rate_limit_exceeded</code>
            </td>
            <td>429</td>
            <td>
              The key (or account) used its {LIMITS.requestsPerMinute} generation requests (or{" "}
              {LIMITS.tokenizePerMinute} tokenize requests) in the last 60 seconds.
            </td>
            <td>
              Sleep for <code>Retry-After</code> seconds.
            </td>
          </tr>
          <tr>
            <td>
              <code>daily_quota_exceeded</code>
            </td>
            <td>429</td>
            <td>
              The account used its {LIMITS.requestsPerDay.toLocaleString("en-US")} requests in the last 24 hours.
            </td>
            <td>Wait for the window to roll, or self-host the weights.</td>
          </tr>
          <tr>
            <td>
              <code>upstream_timeout</code>
            </td>
            <td>504</td>
            <td>The inference server didn’t respond within {Math.round(LIMITS.requestTimeoutMs / 1000)} seconds.</td>
            <td>Retry with fewer <code>max_new_tokens</code>.</td>
          </tr>
          <tr>
            <td>
              <code>upstream_unreachable</code>
            </td>
            <td>502</td>
            <td>The gateway could not connect to the model server.</td>
            <td>Retry with backoff; check <code>/api/status</code>.</td>
          </tr>
          <tr>
            <td>
              <code>upstream_busy</code>
            </td>
            <td>503</td>
            <td>The model server reported that it is busy.</td>
            <td>Retry after a short backoff.</td>
          </tr>
          <tr>
            <td>
              <code>upstream_rejected</code>
            </td>
            <td>502</td>
            <td>The model server rejected the parameters (unexpected — the gateway validates first).</td>
            <td>Retry once; report it if it persists.</td>
          </tr>
          <tr>
            <td>
              <code>upstream_error</code>
            </td>
            <td>502</td>
            <td>The model server returned an unexpected HTTP status.</td>
            <td>Retry with backoff.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_upstream_response</code>
            </td>
            <td>502</td>
            <td>The model server’s response was not the expected JSON shape.</td>
            <td>Retry; report it with the <code>x-request-id</code> if it persists.</td>
          </tr>
          <tr>
            <td>
              <code>internal_error</code>
            </td>
            <td>500</td>
            <td>Something unexpected failed inside the platform.</td>
            <td>Retry once or twice with backoff.</td>
          </tr>
        </tbody>
        </table>
      </div>

      <h2 id="console-codes">Console &amp; account codes</h2>
      <p>
        The dashboard and Playground use the same error shape. These codes never appear on the public <code>/v1</code>{" "}
        endpoints:
      </p>
      <div className="table-wrap scroll-thin">
        <table>
        <thead>
          <tr>
            <th>Code</th>
            <th>Status</th>
            <th>Where</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>not_authenticated</code>
            </td>
            <td>401</td>
            <td>Dashboard API called without a valid session cookie.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_credentials</code>
            </td>
            <td>401</td>
            <td>Sign-in with a wrong email or password.</td>
          </tr>
          <tr>
            <td>
              <code>email_taken</code>, <code>invalid_email</code>, <code>weak_password</code>, <code>invalid_name</code>
            </td>
            <td>400 / 409</td>
            <td>Account creation validation.</td>
          </tr>
          <tr>
            <td>
              <code>key_limit_reached</code>
            </td>
            <td>400</td>
            <td>Creating an 11th active API key; revoke one first.</td>
          </tr>
          <tr>
            <td>
              <code>key_not_found</code>
            </td>
            <td>404</td>
            <td>Revoking, rotating or deleting a key that doesn’t exist on your account.</td>
          </tr>
          <tr>
            <td>
              <code>key_not_revoked</code>
            </td>
            <td>400</td>
            <td>Deleting a key before revoking it.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_key</code>
            </td>
            <td>400</td>
            <td>Playground request selected a revoked key or one owned by another account.</td>
          </tr>
          <tr>
            <td>
              <code>demo_rate_limit_exceeded</code>
            </td>
            <td>429</td>
            <td>The public landing-page demo used its {LIMITS.demo.requests} tries for the current 5 minutes.</td>
          </tr>
          <tr>
            <td>
              <code>key_revoked</code>
            </td>
            <td>400</td>
            <td>Rotating a key that has already been revoked.</td>
          </tr>
          <tr>
            <td>
              <code>key_conflict</code>
            </td>
            <td>409</td>
            <td>Another request rotated or revoked the key first; reload and try again.</td>
          </tr>
          <tr>
            <td>
              <code>too_many_attempts</code>
            </td>
            <td>429</td>
            <td>
              Too many failed sign-ins (per IP or per email), wrong current passwords (per account) or wrong
              two-factor verification codes (per account). Honour <code>Retry-After</code>.
            </td>
          </tr>
          <tr>
            <td>
              <code>invalid_verification_code</code>
            </td>
            <td>401 / 400</td>
            <td>
              Sign-in with a wrong TOTP or recovery code (<code>401</code>), or 2FA confirmation with a code that
              didn’t match (<code>400</code>).
            </td>
          </tr>
          <tr>
            <td>
              <code>totp_already_enabled</code>, <code>totp_not_started</code>,{" "}
              <code>totp_setup_expired</code>, <code>totp_not_enabled</code>
            </td>
            <td>409 / 400</td>
            <td>
              Two-factor state mismatch: starting setup or confirming when 2FA is already on, confirming without a
              pending setup, an unreadable expired pending secret, or rotating recovery codes while 2FA is off.
            </td>
          </tr>
          <tr>
            <td>
              <code>session_not_found</code>
            </td>
            <td>404</td>
            <td>Revoking a session that is already gone or belongs to another account.</td>
          </tr>
          <tr>
            <td>
              <code>cannot_report_official</code>, <code>showcase_hidden</code>, <code>invalid_report_reason</code>
            </td>
            <td>400</td>
            <td>
              Reporting an official starter story or a story that is already hidden, or sending a report reason that
              is missing or over 300 characters.
            </td>
          </tr>
          <tr>
            <td>
              <code>report_rate_limited</code>
            </td>
            <td>429</td>
            <td>More than 10 showcase reports from this IP in an hour. Honour <code>Retry-After</code>.</td>
          </tr>
          <tr>
            <td>
              <code>moderation_unconfigured</code>, <code>invalid_moderation_token</code>
            </td>
            <td>503 / 401</td>
            <td>
              The moderation hook is disabled (no <code>MODERATION_TOKEN</code> configured) or the{" "}
              <code>x-moderation-token</code> header is missing or wrong.
            </td>
          </tr>
          <tr>
            <td>
              <code>invalid_reason</code>
            </td>
            <td>400</td>
            <td>A moderator note sent with hide is over 200 characters.</td>
          </tr>
          <tr>
            <td>
              <code>signup_rate_limited</code>
            </td>
            <td>429</td>
            <td>More than 5 accounts were created from this IP in the last hour.</td>
          </tr>
          <tr>
            <td>
              <code>protected_account</code>
            </td>
            <td>400</td>
            <td>The reserved official account cannot be modified or deleted.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_body</code>, <code>invalid_action</code>
            </td>
            <td>400</td>
            <td>A console request sent a malformed body, an account update used an action other than <code>profile</code> or <code>password</code>, or a moderation request used an action other than <code>hide</code>, <code>unhide</code> or <code>dismiss_reports</code>.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_current_password</code>
            </td>
            <td>401</td>
            <td>Changing the password, deleting the account or managing two-factor authentication with the wrong current password.</td>
          </tr>
          <tr>
            <td>
              <code>password_unchanged</code>
            </td>
            <td>400</td>
            <td>The new password is the same as the current one.</td>
          </tr>
          <tr>
            <td>
              <code>showcase_limit_reached</code>
            </td>
            <td>400</td>
            <td>The account already has 25 published showcase stories.</td>
          </tr>
          <tr>
            <td>
              <code>invalid_prompt</code>, <code>prompt_too_long</code>, <code>invalid_continuation</code>,{" "}
              <code>continuation_too_long</code>, <code>invalid_title</code>
            </td>
            <td>400</td>
            <td>A showcase publish request was missing text or exceeded the prompt, continuation or title limits.</td>
          </tr>
          <tr>
            <td>
              <code>showcase_not_found</code>
            </td>
            <td>404</td>
            <td>Removing, reporting or moderating a showcase story that does not exist (or, for removal, belongs to another account).</td>
          </tr>
        </tbody>
        </table>
      </div>

      <h2 id="retries">Retrying safely</h2>
      <ul>
        <li>
          <strong>Retry</strong> <code>429</code>, <code>500</code>, <code>502</code>, <code>503</code> and{" "}
          <code>504</code> with exponential backoff and jitter. For <code>429</code>, always wait at least{" "}
          <code>Retry-After</code> seconds; for <code>daily_quota_exceeded</code>, stop retrying until the window rolls.
        </li>
        <li>
          <strong>Don’t retry</strong> <code>400</code>, <code>401</code>, <code>405</code>, <code>409</code>,{" "}
          <code>411</code>, <code>413</code>, <code>415</code> or <code>422</code> unchanged — the same request will
          fail the same way. Fix the payload, headers or the key first.
        </li>
        <li>
          <strong>Generation is not idempotent.</strong> Sampling is random, so a retried request produces a different
          story even with identical parameters.
        </li>
        <li>
          <strong>Report with context.</strong> Open an issue on{" "}
          <a href="https://github.com/MoghalPathan/QrioSera/issues" target="_blank" rel="noreferrer noopener">
            GitHub
          </a>{" "}
          with the <code>x-request-id</code>, timestamp, error code and request body (never include your full API key).
        </li>
      </ul>

      <Callout tone="info" title="Debugging checklist">
        <code>401</code>? Check for a trailing newline or missing <code>Bearer </code> prefix. <code>400</code>? Read{" "}
        <code>error.param</code>. <code>502</code>/<code>504</code>? Check the live status on{" "}
        <Link href="/docs/rate-limits">the rate limits page</Link> or at <code>/api/status</code>, then retry with a
        smaller <code>max_new_tokens</code>.
      </Callout>

      <NextLinks
        links={[
          {
            href: "/docs/examples",
            title: "Examples",
            blurb: "Python and Node.js clients that already handle rate limits.",
          },
          {
            href: "/docs/rate-limits",
            title: "Rate limits",
            blurb: "Limits, headers and the 429 body in detail.",
          },
        ]}
      />
    </>
  );
}
