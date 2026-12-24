# 0017 — TOTP two-factor, public session ids and token-gated showcase moderation

**Status:** accepted

## Context

Accounts had only a password, sessions were invisible to their owner (only logout or a password change could end one), and Showcase stories could not be reported or hidden without direct database access. The beta has no email provider, no moderator role system and no users table columns for device or second-factor state; adding them must be migration-safe for the live production database (schema v2, real users) and free-tier only.

## Decision

- **TOTP (RFC 6238) as the second factor**, implemented in `src/lib/totp.ts` (base32, HOTP/TOTP, ±1 30-second step window, otpauth URI, recovery codes, AES-256-GCM encryption) and `src/lib/two-factor.ts`. This needs no external service or SMS/email cost.
  - Secrets are stored encrypted at rest as `v1:<iv>:<tag>:<ciphertext>` (base64url) with a key derived from `TOTP_ENCRYPTION_KEY`, falling back to `DEMO_RATE_SALT`, then `SESSION_SECRET`, so existing deployments get encryption without a new mandatory secret; rotating the key is a documented recovery-code path.
  - A consumed 30-second step is claimed with `UPDATE users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)`, preventing replay without a per-code table. Confirming enrollment deliberately does not consume the step (`totp_last_step = NULL`) so the code currently on screen still works for an immediate first sign-in.
  - Ten recovery codes (`XXXX-XXXX-XXXX`, 30-symbol unambiguous alphabet) are stored as unsalted SHA-256 hex of the normalized 12 characters (≈59 bits of entropy) in `user_recovery_codes`; each is consumed with a conditional `UPDATE ... WHERE used_at IS NULL`. Plaintext is shown once on confirm or rotation.
  - `POST /api/auth/login` verifies the password first, then answers `200 { two_factor_required: true }` without a cookie when a code is missing. Wrong codes share a per-account failure budget (`5 / 15 min`, `429 too_many_attempts`) checked before verification. All management routes require the current password through the existing wrong-password budget.
  - Login also verifies whether the account has 2FA on via `isTwoFactorEnabled` before creating a session, so no partial session is minted between password and code.
- **Public session ids**: `sessions.session_id` (`ses_` + 24 hex, unique) and `sessions.user_agent` (control characters stripped, ≤ 200 characters) are added in v3. The raw cookie token and `token_hash` are never exposed; listing returns `id` (the public `session_id`), timestamps, label and a computed `current` flag. Revocation is ownership-scoped; revoking the current session clears the cookie. Existing v2 sessions are backfilled with random ids during migration.
- **Showcase moderation without roles**:
  - `showcase.hidden_at` / `hidden_reason` hide a story from public listings while `listShowcase` still returns it (flagged `hidden: true`) to its owner; hidden rows keep counting toward the 25-story cap.
  - Any visitor may report via `POST /api/showcase/:id/report`; reports are stored in `showcase_reports` with `reporter_hash` being `user:<id>` for signed-in callers or a salted IP hash otherwise, de-duplicated per reporter while open, rate-limited to `10 / hour / IP` and refused for official starter stories.
  - Moderation is an operator-only hook, `POST /api/showcase/:id/moderate`, gated by `x-moderation-token` compared with `timingSafeEqual` against `MODERATION_TOKEN` (`503 moderation_unconfigured` when unset, `401 invalid_moderation_token` when wrong). Actions are `hide`, `unhide` and `dismiss_reports`; hiding resolves open reports as `hidden`, dismissing resolves them as `dismissed`. There is no automatic hide threshold and no moderator UI.
- **Schema v3** (`two_factor_sessions_moderation`): new columns on `users`, `sessions` and `showcase`, new `user_recovery_codes` and `showcase_reports` tables, and indexes. Fresh databases record versions `2` and `3`; v1 databases apply v2 + v3 in the existing single legacy transaction; v2 databases upgrade in one transaction (`migrateV2ToV3`) with `session_id` backfill and a `PRAGMA foreign_key_check` before recording version `3`.

## Consequences

- No external dependency beyond the `qrcode` npm package used server-side to render the enrollment PNG data URL.
- Users who lose both their authenticator and recovery codes cannot sign in; there is no email recovery path yet, so recovery-code storage is emphasized in the UI.
- Moderators can act with a curl call or a future admin UI without a role column; rotating `MODERATION_TOKEN` is immediate (read per request) and does not require a schema change.
- Hidden stories remain in the database for audit/owner visibility; there is no moderator audit log beyond `showcase_reports.resolution`/`resolved_at` and `hidden_at`/`hidden_reason`.
- Existing sessions survive the v2 → v3 migration with fresh public ids; the session list will show `NULL` device labels for sessions created before v0.5.0.
