// Request identifiers shared by the proxy and route helpers.

import { randomBytes } from "node:crypto";

export const REQUEST_ID_HEADER = "x-request-id";

/** Accepts client-supplied ids only when they are short, bounded and header-safe. */
export const REQUEST_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{7,63}$/;

export function newRequestId(prefix = "req"): string {
  return `${prefix}_${randomBytes(12).toString("hex")}`;
}

/** Returns a safe request id, reusing a caller-provided one when valid or generating a fresh one. */
export function resolveRequestId(supplied: string | null | undefined, prefix = "req"): string {
  if (supplied && REQUEST_ID_RE.test(supplied)) return supplied;
  return newRequestId(prefix);
}
