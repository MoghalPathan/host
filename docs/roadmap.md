# Roadmap

The beta is deliberately small. These are the known gaps, roughly in priority order.

## Account

- Email-based password reset and email verification (needs an email provider).
- Email change.
- Passkeys/WebAuthn as an alternative second factor.
- "Sign out everywhere" from a lost device is covered by the active-session list; add a notification when a new device signs in.

## Keys and access

- Per-key scopes, expiry dates and IP allowlists.
- Organization/team accounts and role-based access.
- Per-key expiry dates and usage alerts.

## Usage

- JSON export and scheduled exports.
- Billing or paid quotas.
- Alerting when the daily quota is close.

## Model

- Streaming responses (the upstream currently returns a full completion).
- More models and a model picker.
- Per-request seed for reproducible sampling, if the upstream supports it.

## Operations

- Hosted Turso by default or off-host backup copies (the host already keeps 14 days of local daily backups).
- Structured server logs and metrics.
- A public status history rather than a point-in-time probe.

## Showcase

- A moderator review queue UI on top of the existing report/moderation hooks (and an optional auto-hide threshold).
- Editing a published story instead of removing and republishing.
- Filters by model/settings.

The current scope is intentionally a complete, honest developer platform for one small model — not a general-purpose AI gateway.
