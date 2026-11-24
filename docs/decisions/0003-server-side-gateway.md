# 0003 — Proxy the model through a server-side gateway

**Status:** accepted

## Context

The upstream inference server is a separate host. Exposing it directly would leak its address, bypass platform limits and make error handling inconsistent.

## Decision

All generations go through `src/lib/gateway.ts`. The browser and public API callers only see this platform.

## Consequences

- Keys, quotas and usage logs are enforced in one place.
- The upstream contract can change behind the gateway.
- The gateway must translate errors and normalize the response.
- The platform is now on the critical path for latency and must handle upstream outages honestly.
