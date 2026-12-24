# Authentication

Accounts are email + password, with optional TOTP two-factor authentication. There is no third-party auth service, email-based password reset or email change yet.

## Password hashing

`src/lib/auth.ts` uses Node's `scrypt` with `N=16384`, `r=8`, `p=1`, a 16-byte random salt and a 64-byte derived key. The stored format is:

`scrypt$16384$8$1$<salt base64url>$<hash base64url>`

Verification parses the parameters, derives the key and compares with `timingSafeEqual`.

## Sessions

A login creates 32 random bytes encoded as base64url. The cookie holds the raw token; the `sessions` table stores only its SHA-256 hash. Sessions expire after 30 days and are deleted on logout.

Each session also gets a public `session_id` (`ses_` + 24 hex) and a sanitized `user_agent` label (control characters collapsed to spaces, capped at 200 characters, never trusted for authentication). The raw token and its hash are never returned by the API.

The cookie is named `qs_session`, is `httpOnly`, `sameSite=lax`, `path=/`, and is marked `Secure` only when the request arrived over HTTPS (`x-forwarded-proto` or the request URL). That keeps localhost usable without weakening production.

## Two-factor authentication (TOTP)

`src/lib/totp.ts` implements RFC 6238 TOTP (SHA-1, 6 digits, 30-second steps, ±1 step window) plus one-time recovery codes; `src/lib/two-factor.ts` owns enrollment and login verification.

- **Enrollment** is two steps. `POST /api/account/2fa/setup` with `{ password }` generates a 160-bit base32 secret, stores it AES-256-GCM encrypted in `users.totp_secret` (`totp_enabled_at` stays `NULL`) and returns `{ secret, otpauth_uri, qr_data_url }` (the QR code is a PNG data URL rendered by the `qrcode` package). `POST /api/account/2fa/confirm` with `{ code }` checks a live code, sets `totp_enabled_at` and returns ten recovery codes shown once. Confirming does not consume the time step, so the current code also works for an immediate sign-in.
- **Secret encryption** uses AES-256-GCM with a key derived from `TOTP_ENCRYPTION_KEY` (`sha256("qriosera-totp-secret-v1:" + material)`), falling back to `DEMO_RATE_SALT`, then `SESSION_SECRET`, then a development default. Stored values look like `v1:<iv>:<tag>:<ciphertext>` (base64url). Rotating the key makes existing secrets undecryptable; those accounts can sign in with a recovery code, then turn 2FA off with their password and re-enroll.
- **Recovery codes** are ten `XXXX-XXXX-XXXX` strings drawn from a 30-symbol alphabet without `I`, `L`, `O`, `0` or `1`. Only the SHA-256 hex of the normalized 12-character code is stored in `user_recovery_codes`; input is case-insensitive and separators are ignored. Consumption is an atomic `UPDATE ... SET used_at = ? WHERE ... AND used_at IS NULL`, so a code works once. Regenerating replaces all codes; disabling deletes them.
- **Login** verifies the password first. If 2FA is on and no `code` was sent, the response is `200 { two_factor_required: true }` and no session or cookie is created. With `code`, a 6-digit value is verified as TOTP (must be after `totp_last_step`, which is claimed atomically with `UPDATE ... WHERE totp_last_step IS NULL OR totp_last_step < ?`) and anything else is tried as a recovery code. Wrong codes return `401 invalid_verification_code` and count against the per-account TOTP budget (`5 / 15 min`, then `429 too_many_attempts`, checked before verification); a valid code clears that budget. The TOTP replay guard starts at the first signed-in verification.
- **Re-auth** for setup, disable and recovery-code rotation uses `verifyAccountPassword`, sharing the per-account wrong-password budget (`5 / 15 min`) with password change and deletion.
- **UI**: `/dashboard/settings` shows 2FA status, the enrollment QR code and manual key, the one-time recovery codes with a copy button, and controls to regenerate codes or turn 2FA off. `/login` adds a verification-code step when the server answers `two_factor_required`.

## Active sessions

- `GET /api/account/sessions` returns `{ sessions }` newest first: `id` (public `session_id`), `created_at`, `expires_at`, `user_agent` and `current`. Expired sessions are excluded.
- `DELETE /api/account/sessions/:id` revokes a session owned by the caller and returns `{ ok: true, current }`. Revoking the current session also clears the `qs_session` cookie. Unknown or foreign ids are `404 session_not_found`.
- `POST /api/account/sessions/revoke-others` signs out every session except the caller's and returns `{ ok: true, revoked }`.
- Password changes already revoke every other session; account deletion revokes all of them through cascade.

## Routes

| Route | Behavior |
| --- | --- |
| `POST /api/auth/signup` | Validate name/email/password, create user + session (with user agent), set cookie. |
| `POST /api/auth/login` | Normalize email, verify scrypt hash, check 2FA (`code` → TOTP or recovery code), create session with user agent. Unknown emails still run a dummy hash to equalize timing. |
| `POST /api/auth/logout` | Delete the current session row and clear the cookie. |
| `GET /api/auth/me` | Always `200` with `{ authenticated, user }`; anonymous is a valid state, not an error. |
| `PATCH /api/account` | `{ action: "profile", name }` renames the account (1–60 chars); `{ action: "password", current_password, new_password }` changes the password. |
| `DELETE /api/account` | Requires the current password in `{ password }`; deletes the account and all its data, then clears the cookie. |
| `GET /api/account/sessions` | List active sessions (current flagged). |
| `DELETE /api/account/sessions/:id` | Revoke one owned session. |
| `POST /api/account/sessions/revoke-others` | Revoke every session except the current one. |
| `POST /api/account/2fa/setup` | `{ password }` → pending secret, otpauth URI and QR data URL. `409 totp_already_enabled` if already on. |
| `POST /api/account/2fa/confirm` | `{ code }` → enables 2FA and returns ten recovery codes once. |
| `POST /api/account/2fa/disable` | `{ password }` → turns 2FA off and deletes secret and recovery codes. |
| `POST /api/account/2fa/recovery-codes` | `{ password }` → replaces all recovery codes and returns the new ones once. |

Protected pages call `getCurrentUser()` / `getCurrentSession()` on the server and redirect to `/login?next=…`. Dashboard APIs use `requireSession()` and return `401 not_authenticated`.

## Account settings

- **Name** (`updateAccountName`): trimmed and whitespace-collapsed, 1–60 characters. The new name is used for the dashboard and as the author snapshot for future showcase stories; existing stories keep the name they were published under.
- **Password** (`changeAccountPassword`): verifies the current password (wrong one is `401 invalid_current_password`), rejects the same password (`400 password_unchanged`), hashes the new one with the same scrypt format and deletes every other session row for the user while keeping the current session.
- **Delete** (`deleteAccount`): verifies the password (`401 invalid_current_password`), then deletes the account's rate-limit buckets and user row in one batch; foreign-key cascades remove the user's showcase stories (and reports), request logs, API keys, recovery codes and sessions. Every session is invalid afterwards and the email becomes available again.
- **Active sessions**: the settings page lists unexpired sessions from `listUserSessions` and lets the account sign out one session or all other sessions (see above).
- **Two-factor authentication**: enrollment, confirmation, recovery codes, disabling and login verification are described above; the settings page wraps the four `/api/account/2fa/*` endpoints.

## Invariants

- Never log or return password hashes, raw session tokens, `token_hash` values or plaintext TOTP secrets/recovery codes after their one-time reveal.
- TOTP secrets are only stored encrypted; recovery codes only as SHA-256 hashes; a TOTP time step and a recovery code can each be consumed once.
- The `?next=` target is used for navigation only; it is not a place to pass secrets.
- Changing password hashing parameters requires a migration strategy; the parser currently expects the exact stored format.
