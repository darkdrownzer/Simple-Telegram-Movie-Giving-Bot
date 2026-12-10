# Changelog

## 2026-12-10 — Search performance and reliability

- Introduced a compact search index for newly indexed records, with separate migrated and live buckets.
- Reduced normal search database method calls from 22 to 2 for the tested collection, with fallback retrieval for missing compact entries.
- Preserved original records during migration.
- Added immediate searching feedback and handling for recoverable search errors.
- Removed automatic search-result expiration and disabled the cleanup cron job on the live bot.
- Verified existing-title searches, missing-title searches, new uploads and pagination on the live bot.

### Benchmarks

Compact index retrieval averaged approximately 23 ms versus 2,240 ms for the previous new-record retrieval method (approximately 97x faster in the sampled tests). This is not an end-to-end bot speed measurement. Hosting timeouts remain possible.

### Callback V2 verification

- Direct and batch file lookup with legacy fallback.
- Compact index pagination and Send All.
- All five live callback tests passed, as reported by the operator.
- Search, collector, compact builder and callback source are synchronized. Fresh installation and legacy migration tooling remain incomplete.
