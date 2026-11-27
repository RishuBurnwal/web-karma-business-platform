# Web Karma — Business Data Platform

A full-stack dashboard for collecting, normalising, and exploring local-business data from multiple sources (Google Maps, Bing Maps). It replaces spreadsheet-based workflows with a typed, server-rendered web application backed by MySQL.

**Live application:** https://anuranjanv11.sg-host.com

---

## Overview

Web Karma ingests scraped business listings, reconciles duplicates across sources, and exposes the resulting canonical dataset through a paginated, filterable dashboard. Every screen is driven by live SQL — there is no mock or fallback data layer.

The app is a TanStack Start (React 19) application that runs as a Node server process. On shared hosting, a small PHP front controller proxies public HTTP traffic to that process; in local development, Vite serves the app directly.

---

## Features

**Data management**
- Canonical business records with per-record profile pages and editable fields
- Categories, localities (with population), countries, and source listings
- Combined Google / Yelp rating cells with review counts
- Server-side search, multi-column filters, allow-listed sorting, pagination, and page-size control
- CSV export that respects the active filter set
- Excel/CSV import with column mapping and a preview step

**Scraping pipeline**
- Scrape targets (source × category × locality work queue)
- Scrape runs with per-run outcomes and timing
- Immutable raw scrape records for provenance

**Data quality**
- Duplicate candidate review with side-by-side comparison
- Merge execution with a full audit trail
- Detected data issues grouped by entity

**Analytics**
- Run throughput, duration, and failure rates
- Growth trends for businesses, listings, and geographic coverage
- Target freshness by dimension

**Administration**
- Live SQL health check with table row counts
- User and role management
- Immutable activity log of privileged actions
- Persistent application settings, including password change

---

## Tech stack

| Layer | Technology |
|---|---|
| Framework | TanStack Start, TanStack Router, TanStack Query |
| UI | React 19, Tailwind CSS 4, shadcn/ui (Radix primitives), Lucide icons, Recharts |
| Forms & validation | React Hook Form, Zod |
| Data access | `mysql2` connection pool, parameterised SQL only |
| Build | Vite 8, Nitro |
| Runtime | Node.js 24 |
| Database | MySQL 8.4 |
| Testing | Playwright, axe-core |
| Hosting | SiteGround shared hosting (Node process + PHP proxy) |

---

## Architecture

```
Browser
  │  HTTPS
  ▼
public_html/index.php          ← PHP front controller (shared hosting only)
  │  curl proxy to 127.0.0.1:<port>
  ▼
TanStack Start server (Node)   ← server routes + SSR bundle
  ├── src/routes/**            ← pages and server functions
  ├── src/lib/auth.server.ts   ← session cookie + scrypt password hash
  └── src/mysql-api.ts         ← single data-access module (parameterised SQL)
        │
        ▼
      MySQL 8.4
```

Locally the proxy layer is skipped: Vite's dev server and the built Node server both listen directly on the configured host and port.

---

## Getting started

### Prerequisites

- Node.js 24 or newer
- npm 10 or newer
- MySQL 8.0+ (local instance or a reachable remote server)

### Install

```bash
npm install
```

### Configure

```bash
cp .env.example .env
```

Fill in the values in `.env`. At minimum you need `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `APP_USERNAME`, and `APP_PASSWORD`.

### Run in development

```bash
npm run dev
```

Open http://127.0.0.1:3000 and sign in with the credentials from `.env`.

The Vite dev server is pinned to port 3000 with `strictPort`, so it fails loudly instead of silently moving to another port.

### Build and run in production

```bash
npm run build
npm start
```

The build writes a self-contained server bundle to `.output/`. `npm start` runs it with Node's native `--env-file` loader, so the `.env` file is read at process start — not at build time.

---

## Environment variables

Copy `.env.example` and fill in real values. **Never commit `.env`.**

| Variable | Purpose |
|---|---|
| `MYSQL_HOST` | Database hostname or IP |
| `MYSQL_PORT` | Database port (default `3306`) |
| `MYSQL_DATABASE` | Schema name |
| `MYSQL_USER` | Database user |
| `MYSQL_PASSWORD` | Database password |
| `MYSQL_SSL` | SSL mode — `Required`, `Preferred`, or `Disabled` |
| `MYSQL_POOL_LIMIT` | Maximum pooled connections |
| `MYSQL_CONNECT_TIMEOUT` | Connection timeout in milliseconds |
| `APP_USERNAME` | Dashboard login username |
| `APP_PASSWORD` | Initial login password (replaced by `APP_PASSWORD_HASH` after the first password change) |
| `APP_PASSWORD_HASH` | scrypt hash written by the settings screen |
| `APP_COOKIE_SECURE` | Set to `true` when serving over HTTPS |
| `APP_SESSION_SECONDS` | Session lifetime in seconds |
| `APP_ORIGIN` | Public origin used for same-origin checks |
| `HOST` / `PORT` | Bind address and port for the Node server |
| `SSH_HOST` / `SSH_PORT` / `SSH_USER` | Optional deployment helper settings |
| `SSH_KEY_PATH` / `SSH_KEY_PASSPHRASE` | Optional private key location and passphrase |

The `SSH_*` variables are only read by local deployment scripts. They are never sent to the browser or bundled into the client build.

### Live test variables

The `tests/live` suite is skipped unless these are present:

| Variable | Purpose |
|---|---|
| `LIVE_TEST_USERNAME` | Dashboard login for the live suite |
| `LIVE_TEST_PASSWORD` | Password for the live suite |
| `LIVE_TEST_DB_HOST` | Expected database host reported by the health endpoint |
| `LIVE_TEST_DB_SCHEMA` | Expected schema name reported by the health endpoint |

---

## Project structure

```
├── database/mysql/
│   ├── web_karma_mysql_schema.sql     # core schema (documentation of the live structure)
│   └── dashboard_support.sql          # users, settings, activity, match tables
├── public/                            # static assets served as-is
├── scripts/
│   ├── verify_mysql.mjs               # connectivity + table-count check
│   ├── import_business_data.py        # Excel/CSV → MySQL importer
│   ├── _ssh_run.py                    # remote command helper (reads SSH_* from .env)
│   └── _upload_output.py              # SFTP upload of the built bundle
├── src/
│   ├── components/                    # shared UI, including the generic live table
│   ├── lib/                           # nav config, types, filters, auth, formatting
│   ├── routes/                        # file-based routes and server functions
│   ├── mysql-api.ts                   # SQL for every module and column
│   └── router.tsx                     # router bootstrap
├── tests/                             # Playwright suites (UI and live)
├── index.php                          # PHP proxy used on shared hosting
├── .htaccess                          # front controller + protected paths
├── main.py                            # one-command launcher
└── vite.config.ts
```

---

## Database

The schema lives in `database/mysql/`. Both files document the deployed structure — they are reference DDL, not a migration runner. Do not re-run them against an existing database.

**Core tables**

`countries`, `localities`, `categories`, `sources`, `businesses`, `business_public_ids`, `business_categories`, `source_listings`, `scrape_targets`, `scrape_runs`, `raw_scrape_records`, `business_merge_events`

**Dashboard support tables**

`dashboard_users`, `activity_logs`, `app_settings`, `business_match_candidates`, `data_issues`, `business_attributes`

### Data model notes

- `businesses.id` is the single canonical business identifier and the value shown in the grid's **ID** column. The **S. No.** column is a display-only row counter for the current result set.
- New rows can be assigned an id by the `trg_businesses_assign_public_id` trigger, which allocates a free numeric id from `business_public_ids`. That table is an allocator, not a user-facing column — do not drop it.
- Ratings are stored per source: `businesses.Google_Ratings` / `Google_Review` and `businesses.Yelp_Rating` / `Yelp_Review`. The UI renders them as a single `4.8 (43)` cell. Missing ratings stay empty.
- City comes from `localities.locality_name`; address lines are separate columns on `businesses`.
- Phone formatting in the grid is display-only and never rewrites the stored value.

### Verify connectivity

```bash
npm run verify:mysql
```

This reports the connection result and row counts per table. It exits non-zero when the database is unreachable.

---

## Importing data

`scripts/import_business_data.py` maps a workbook to the canonical schema and writes it to MySQL. It requires a `.env` with `MYSQL_*` values, or explicit `--db-*` flags.

```bash
python scripts/import_business_data.py <workbook.xlsx> \
  --source google_maps --search-category florist --city Dallas --state TX
```

Run it against a test database first. Re-running the same workbook can create duplicates unless the source listing identity is already present.

---

## Testing

```bash
npm run lint          # ESLint
npm run test:live     # Playwright
```

The Playwright suites cover:

- MySQL-backed data rendering after reload
- Search, filters, sorting, pagination, page size, and CSV export
- All sidebar routes, console/network failures, settings persistence
- Business updates, merge review, and import preview paths

The `tests/live` specs are environment-gated. Without `LIVE_TEST_*` variables they skip rather than fail, so the default suite stays reproducible on any machine.

---

## Deployment notes

The live site runs on SiteGround shared hosting:

1. Build on a machine with the correct native dependencies (`npm run build`).
2. Upload the generated `.output/` directory over SFTP (`scripts/_upload_output.py`).
3. Start the Node process with `--env-file=.env` from the web root.
4. `public_html/index.php` proxies public requests to that process; `.htaccess` sets the front controller and denies access to `.env` and source trees.

The server's `.env` is managed separately and is never part of this repository. Sessions are held in memory, so restarting the Node process signs everyone out.

---

## Security

- `.env`, `.env.*` (except `.env.example`), `.ssh/`, and key files are git-ignored.
- Passwords are compared against a scrypt hash; the plaintext `APP_PASSWORD` is removed from `.env` the first time the password is changed in Settings.
- All SQL is parameterised and lives in `src/mysql-api.ts`.
- Sort columns, filter columns, and export columns are allow-listed.
- Session cookies are `HttpOnly` and `SameSite=Strict`; set `APP_COOKIE_SECURE=true` on HTTPS.

If you fork or clone this project, generate your own credentials and never reuse the values from a deployed instance.

---

## License

Proprietary. All rights reserved.
