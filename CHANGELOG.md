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

### Repository synchronization status

This entry documents the verified live deployment. The repository's existing command templates and setup instructions are not yet synchronized with that deployment. In particular, the exact current live callback handler is needed before publishing a complete compatible source update.
