# TraceStack

A developer-first, multi-tenant observability platform focused on capturing production errors, deterministic issue grouping, stack trace inspection, and structured root-cause investigations.

## Architecture Overview

TraceStack is built as a modular monolithic application with strict layer boundaries:

- **Presentation Layer (`src/features/`, `src/components/`)**: React 19 + TypeScript + Tailwind CSS v4 + Framer Motion (`motion/react`), supporting light/dark material themes and responsive desktop/mobile workflows.
- **API Layer (`src/server/routes/v1.ts`)**: Versioned Express `/api/v1/*` handlers enforcing request parsing, session/API-key authentication, workspace membership authorization, Zod validation, and structured error serialization (`{ error: { code, message, details?, requestId } }`).
- **Business Logic Layer (`src/server/services/`, `src/server/ingestion/`, `src/server/security/`)**: Tenant context resolution (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`), SHA-256 API key hashing, bounded credential redaction, stack trace parsing, deterministic SHA-256 fingerprinting, atomic issue grouping, and structured investigations.
- **Database Layer (`src/server/db/client.ts`)**: Persistent SQLite database (`node:sqlite` in WAL mode with `PRAGMA foreign_keys = ON`) and query-aligned composite indexes.

## Multi-Tenancy & Security Decisions

- **Strict Tenant Isolation**: Every workspace operation verifies active `memberships` and role permissions server-side. Tenant-owned queries (`projects`, `api_keys`, `error_groups`, `log_events`, `investigations`, `activity_records`) always scope by `workspace_id`.
- **Separate Authentication Mechanisms**: Dashboard users authenticate with HMAC-SHA256 signed session tokens held in memory; ingestion clients authenticate exclusively with `ts_live_...` project ingestion keys stored as SHA-256 hashes (`key_hash`). Plaintext keys are shown only once at creation or rotation.
- **Redaction Limits**: Prior to persistence, the ingestion pipeline redacts sensitive keys (`password`, `secret`, `token`, `api_key`, `authorization`, `cookie`, etc.) and common bearer/key token patterns up to object depth 6. Unstructured free-text PII outside known credential patterns is not guaranteed to be detected.

## Ingestion Contract (`POST /api/v1/ingest`)

- **Headers**: `X-TraceStack-Key: ts_live_...` (or `Authorization: Bearer ts_live_...`)
- **Payload**: Single event object or `{ "events": [...] }` batch (max 50 events, 256KB max body size).
- **Idempotency & Retries**: Ingestion does not guarantee exactly-once delivery. Retries with the same error payload deterministically map to the same `ErrorGroup` via `(project_id, fingerprint)` and increment `occurrence_count`.

## Running Locally & Testing

```bash
npm install
npm run dev      # Starts Express + Vite server on port 3000
npm run lint     # TypeScript strict check
npm test         # Runs Vitest unit, integration & multi-tenant security suite
npm run build    # Production frontend bundle
```
