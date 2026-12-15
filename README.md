# Planboard

A domain-agnostic visual planning app. Plan a room, an outfit, or any other layout by arranging pieces inside zones on a board. The same data model and UI handle every domain; a domain is just configuration.

**Stack:** React + TypeScript (Vite) · Node + Express + TypeScript · PostgreSQL · JWT auth · Zod validation · Vitest + Supertest · GitHub Actions CI

## Quick start

Requires Node 20+ and either Docker or any local Postgres.

```bash
npm install
npm run db:up      # starts Postgres in Docker (skip if you have your own; set DATABASE_URL in .env)
npm run setup      # creates tables and seeds a demo account
npm run dev        # API on :4000, app on http://localhost:5173
```

Sign in with `demo@example.com` / `demo1234` (the login page has a button that fills these in).

```bash
npm test           # API + domain tests (needs the database running)
npm run build      # typecheck and build server and client
```

## How it works

```mermaid
erDiagram
  USER ||--o{ PROJECT : owns
  PROJECT ||--o{ BOARD : has
  BOARD ||--o{ ZONE : has
  ZONE ||--o{ ELEMENT : holds
  ELEMENT { text type  text label  jsonb metadata }
```

- **Extensible schema.** Domain-specific attributes live in `elements.metadata` (JSONB). `server/src/domains.ts` defines each domain: its starter zones, element types, and a Zod schema for metadata. Adding a domain means adding one entry there. No migration, no new tables, and the UI form fields are generated from the same config.
- **Multi-domain out of the box:** interior design (furniture, price, material) and outfit planning (season, formality, brand).
- **Ownership by construction.** Every lookup joins back to `projects.user_id`, so another user's rows return 404.
- **Suggestions.** `POST /api/boards/:id/suggest` uses Claude when `ANTHROPIC_API_KEY` is set (model via `ANTHROPIC_MODEL`) and falls back to built-in rules otherwise. Both paths are validated against the domain config before they reach the UI.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register`, `/api/auth/login` | Create account / sign in (returns JWT) |
| GET | `/api/domains` | Domain configs used to build the UI |
| GET, POST | `/api/projects` | List / create (creates a starter board and zones) |
| GET, DELETE | `/api/projects/:id` | Project with boards / delete |
| POST | `/api/projects/:id/boards` | Add a board |
| GET, DELETE | `/api/boards/:id` | Board with zones and elements / delete |
| POST | `/api/boards/:id/zones`, `/api/boards/:id/suggest` | Add a zone / get suggestions |
| PATCH, DELETE | `/api/zones/:id` | Move, resize, rename / delete |
| POST | `/api/zones/:id/elements` | Add an element (metadata validated per domain) |
| PATCH, DELETE | `/api/elements/:id` | Move, edit / delete |

## Project layout

```
server/  schema.sql, src/{app,domains,ai,services,auth,db}.ts, test/
client/  src/{App,Auth,Projects,ProjectPage,BoardView}.tsx
```

## Roadmap ideas

Drag elements between zones, real-time collaboration over WebSockets, image uploads, shareable read-only board links, deployment with Docker Compose.
