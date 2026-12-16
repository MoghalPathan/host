# 0013 - Key rotation, account lifecycle and CSV export

**Status:** accepted

## Context

Beta users could create and revoke keys but had no way to replace a leaked secret without changing key identity, could not rename themselves or delete their data, and could not take usage logs with them.

## Decision

- **Rotate**: `POST /api/keys/:id/rotate` generates a new 192-bit secret for the same key id, replaces `prefix`, `last4` and `key_hash`, clears `last_used_at` and returns the new secret once. The old secret fails immediately. Revoked keys cannot be rotated (`400 key_revoked`). Rotation does not count toward the 10-key limit.
- **Account settings**: `PATCH /api/account` handles `{ action: "profile", name }` and `{ action: "password", current_password, new_password }`. A password change verifies the current password, rejects an unchanged password and deletes every other session for the user while keeping the current one. `DELETE /api/account` requires the current password and removes showcase stories, request logs, API keys, sessions and the user row.
- **CSV export**: `GET /api/usage/export?days=7|14|30|90` returns up to 5,000 request-log rows for the signed-in account, using the same `source IN ('api','playground')` and `status != 429` filters as the usage page. Free-text cells are quoted and values beginning with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with `'`.

## Consequences

- Rotating is a safe alternative to revoke + create when apps should keep the same key id and history.
- Changing a password signs out other sessions; there is still no email-based reset.
- Deletion is immediate and irreversible; the email becomes available again.
- Exported CSV opens safely in spreadsheets by default.
