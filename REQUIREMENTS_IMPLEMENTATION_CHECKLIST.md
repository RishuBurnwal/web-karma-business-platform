# MySQL-only implementation acceptance contract

Authoritative source: `Web_Karma_Scraped_Business_PostgreSQL_Architecture_v1.0.docx`.

## Database and migration

- [x] Local MySQL Server installed and listening on port 3306.
- [x] `WebKarma` database created.
- [x] 11 core V1 schema tables created and verified.
- [x] Validate all 136 canonical MySQL columns and deployed FK/check/index inventory against the architecture.
- [x] Complete the one-time legacy-to-MySQL migration, preserving IDs, relations, timestamps, raw payloads, nulls, and source keys.
- [x] Reconcile migrated counts for every canonical table with `npm run verify:mysql`.
- [x] Validate foreign keys, unique source-listing identity, raw-record provenance, JSON validity, and normalized timestamps.

## MySQL-only runtime

- [x] Replace every active data access path with parameterized MySQL queries.
- [x] Remove the unused alternate database driver, config, and runtime paths.
- [x] Remove the legacy local-database scripts and runtime paths after migration validation.
- [x] Confirm browser API responses originate from MySQL with no fallback/mock/static data.

## Schema-driven UI

- [x] Account for every architecture field through the MySQL metadata-driven Schema Explorer and Playwright checks.
- [x] Implement global search, per-column filters, allow-listed sorting, server pagination, page-size control, safe CSV export, responsive overflow, and loading/error/empty states.
- [x] Make long text, URLs, JSON, booleans, numbers, and timestamps accessible through cells and full-value tooltips.
- [x] Provide live create/edit and soft-merge operations only where permitted; immutable evidence has no delete action.

## Verification gate

- [x] Playwright: MySQL-backed data visible after reload; search, filters, sort, pagination, page-size, and export work.
- [x] Playwright: all sidebar routes, console/network failures, settings persistence, business update, merge-review, and import preview paths.
- [x] Production build, lint (zero errors), migration reconciliation, MySQL schema audit, launcher test, screenshot inspection, and final document reread pass.

No checkbox may be marked complete without live verification against the DOCX.
