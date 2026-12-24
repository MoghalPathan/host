# QrioSera Platform — engineering handbook

These documents explain how the platform is put together and why the important decisions were made. They are written for someone reading the code for the first time.

## Start here

1. [Architecture](./architecture.md) — the layers and a request from browser to model.
2. [Database](./database.md) — the schema (v3), tables and their lifecycle.
3. [Auth](./auth.md) and [API keys](./api-keys.md) — accounts and credentials.
4. [Gateway](./gateway.md) — validation, upstream calls and error mapping.
5. [Rate limits](./rate-limits.md) and [Usage](./usage.md) — quotas and the dashboard.

## Feature guides

- [HTTP API](./http-api.md)
- [Playground](./playground.md) (including Showcase publishing)
- [Mission Control, Showcase and account lifecycle](./features.md) — public status telemetry, opt-in stories with reporting and moderation hooks, key rotation, account settings (2FA, active sessions), CSV export and the command palette
- [Frontend](./frontend.md)
- [Design system](./design-system.md)
- [Accessibility](./accessibility.md)
- [Tokenizer](./tokenizer.md)

## Operations

- [Testing](./testing.md)
- [Deployment](./deployment.md)
- [Security](./security.md)
- [Performance](./performance.md)
- [Observability](./observability.md)

## Context

- [Roadmap](./roadmap.md)
- [Glossary](./glossary.md)
- [Decision records](./decisions/)

The public documentation lives in `src/app/(marketing)/docs/` and is generated from the same constants as the API. This folder is the maintainer's view.
