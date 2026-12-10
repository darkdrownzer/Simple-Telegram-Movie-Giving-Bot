# Simple Telegram Movie Giving Bot

Telegram document/video indexing and search for TeleBotHost (TBL). Use only files you are authorized to distribute.

## Current live features

- Relevance-ranked search, up to 30 results, 10 per page.
- Searching feedback, individual file buttons, pagination and Send All.
- Persistent search menus; no automatic expiration or cleanup cron required.
- Compact search index with fallback retrieval for missing entries.
- Original file records retained.

## Repository synchronization

The search and channel-post collector are synchronized with the tested live logic. The compact migration command is included. The V2 callback handler is synchronized with the live-tested functional logic. Individual legacy and new file delivery, pagination, Send All and old search buttons passed user testing. This repository is not yet a complete fresh-install package.

## Existing deployment migration

The V3 search expects an existing legacy chunk database (`movies_meta`, `movies_0` etc.) and individual new records (`movie_<message_id>`, `movies_new_index`). Back up existing data and pause uploads. Run `commands/buildindex.js` as the temporary `buildindex` command serially until complete. Verify compact IDs against the source index before switching commands. Install the V2 collector and V3 search, then test uploads, search, pagination and delivery. Disable the old cleanup cron. Install the V2 callback handler. The builder is for the existing nonempty migrated database, not an empty installation.

## Storage

- Legacy chunks: `movies_meta`, `movies_<n>`
- Full new records: `movie_<message_id>`, `movies_new_index`
- Migrated compact chunks: `compact_build_state_v1`, `compact_search_v1_<n>`
- Live compact buckets: `compact_live_buckets_v1`, `compact_live_v1_<bucket>`

The collector preserves original records. Search deduplicates by message ID and falls back to full records when compact entries are missing. Concurrent writes and interrupted uploads can still require reconciliation.

## Performance

Sampled new-record retrieval averaged 23 ms versus 2,240 ms previously (approximately 97x faster). Healthy-index searches use two database method calls in the tested deployment. This is not an end-to-end speed guarantee; host timeouts remain possible.

## Commands

- `commands/search.js`: V3 search
- `commands/handle_channel_post.js`: V2 collector
- `commands/buildindex.js`: compact migration
- `commands/handle_callback_query.js`: V2 optimized callback handler (live-tested)
- `commands/start.js`: existing welcome template
- Cleanup scripts and cron documentation are historical only; do not enable for the current deployment.

Never publish bot tokens, signed webhook URLs, private channel credentials or database exports.

See [CHANGELOG.md](CHANGELOG.md) for deployment history.
