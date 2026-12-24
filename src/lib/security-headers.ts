// Baseline response security headers shared by the Next.js proxy and, at the public edge,
// deploy/Caddyfile. The CSP is deliberately static rather than nonce-based: Next.js emits
// inline hydration scripts on prerendered pages and React uses inline style attributes, so
// 'unsafe-inline' is required for scripts and styles; everything else stays locked to 'self'.
// See docs/decisions/0016-static-csp.md. A test asserts the Caddyfile keeps the same policy.

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "media-src 'self'",
  "worker-src 'self' blob:",
].join("; ");

/** Development also needs eval (React refresh) and a websocket for HMR. */
export const CONTENT_SECURITY_POLICY_DEV = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' ws: wss:",
  "manifest-src 'self'",
  "media-src 'self'",
  "worker-src 'self' blob:",
].join("; ");

export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

export function contentSecurityPolicy(development = false): string {
  return development ? CONTENT_SECURITY_POLICY_DEV : CONTENT_SECURITY_POLICY;
}
