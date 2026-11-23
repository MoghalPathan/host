# Roadmap

The beta is deliberately small. These are the known gaps, roughly in priority order.

## Account

- Password reset and email verification.
- Session listing and remote sign-out.
- Optional 2FA.

## Keys and access

- Per-key scopes, expiry dates and IP allowlists.
- Organization/team accounts and role-based access.
- Key rotation without deleting history.

## Usage

- CSV/JSON export of request logs.
- Billing or paid quotas.
- Alerting when the daily quota is close.

## Model

- Streaming responses (the upstream currently returns a full completion).
- More models and a model picker.
- Per-request seed for reproducible sampling, if the upstream supports it.

## Operations

- Hosted Turso by default, with automated backups.
- Structured server logs and metrics.
- A public status history rather than a point-in-time probe.

The current scope is intentionally a complete, honest developer platform for one small model — not a general-purpose AI gateway.
