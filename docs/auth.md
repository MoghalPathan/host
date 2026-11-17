# Authentication

Accounts are email + password. There is no third-party auth service and no password reset flow yet.

## Password hashing

`src/lib/auth.ts` uses Node's `scrypt` with `N=16384`, `r=8`, `p=1`, a 16-byte random salt and a 64-byte derived key. The stored format is:

`scrypt$16384$8$1$<salt base64url>$<hash base64url>`

Verification parses the parameters, derives the key and compares with `timingSafeEqual`.

## Sessions

A login creates 32 random bytes encoded as base64url. The cookie holds the raw token; the `sessions` table stores only its SHA-256 hash. Sessions expire after 30 days and are deleted on logout.

The cookie is named `qs_session`, is `httpOnly`, `sameSite=lax`, `path=/`, and is marked `Secure` only when the request arrived over HTTPS (`x-forwarded-proto` or the request URL). That keeps localhost usable without weakening production.

## Routes

| Route | Behavior |
| --- | --- |
| `POST /api/auth/signup` | Validate name/email/password, create user + session, set cookie. |
| `POST /api/auth/login` | Normalize email, verify scrypt hash, create session. Unknown emails still run a dummy hash to equalize timing. |
| `POST /api/auth/logout` | Delete the current session row and clear the cookie. |
| `GET /api/auth/me` | Always `200` with `{ authenticated, user }`; anonymous is a valid state, not an error. |

Protected pages call `getCurrentUser()` on the server and redirect to `/login?next=…`. Dashboard APIs use `requireSession()` and return `401 not_authenticated`.

## Invariants

- Never log or return password hashes or raw session tokens.
- The `?next=` target is used for navigation only; it is not a place to pass secrets.
- Changing password hashing parameters requires a migration strategy; the parser currently expects the exact stored format.
