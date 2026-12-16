# Authentication

Accounts are email + password. There is no third-party auth service, email-based password reset or email change yet.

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
| `PATCH /api/account` | `{ action: "profile", name }` renames the account (1–60 chars); `{ action: "password", current_password, new_password }` changes the password. |
| `DELETE /api/account` | Requires the current password in `{ password }`; deletes the account and all its data, then clears the cookie. |

Protected pages call `getCurrentUser()` on the server and redirect to `/login?next=…`. Dashboard APIs use `requireSession()` and return `401 not_authenticated`.

## Account settings

- **Name** (`updateAccountName`): trimmed and whitespace-collapsed, 1–60 characters. The new name is used for the dashboard and as the author snapshot for future showcase stories; existing stories keep the name they were published under.
- **Password** (`changeAccountPassword`): verifies the current password (wrong one is `401 invalid_current_password`), rejects the same password (`400 password_unchanged`), hashes the new one with the same scrypt format and deletes every other session row for the user while keeping the current session.
- **Delete** (`deleteAccount`): verifies the password (`401 invalid_current_password`), then deletes the user's showcase stories, request logs, API keys, sessions and users row. Every session is invalid afterwards and the email becomes available again.

## Invariants

- Never log or return password hashes or raw session tokens.
- The `?next=` target is used for navigation only; it is not a place to pass secrets.
- Changing password hashing parameters requires a migration strategy; the parser currently expects the exact stored format.
