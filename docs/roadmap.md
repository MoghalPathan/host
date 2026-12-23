# Roadmap

The beta is deliberately small. These are the known gaps, roughly in priority order.

## Account

- Password reset and email verification.
- Session listing and remote sign-out (password changes already sign out other sessions).
- Email change.
- Optional 2FA.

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

- Reporting and moderation tools.
- Editing a published story instead of removing and republishing.
- Filters by model/settings.

The current scope is intentionally a complete, honest developer platform for one small model — not a general-purpose AI gateway.
