// COMPACT SEARCH INDEX BUILDER V1
// Run serially with uploads paused.
let started = Date.now();
let ids = await db.bot.get("movies_new_index", []);
if (!Array.isArray(ids)) return Bot.sendMessage("Invalid movie index.");
ids = [...new Set(ids.map(id => String(id)))];
let state = await db.bot.get("compact_build_state_v1", {cursor:0,chunks:0,total:0});
let cursor = state.cursor;
let chunks = state.chunks;
let total = state.total;
if (cursor >= ids.length) return Bot.sendMessage("INDEX BUILD COMPLETE\n\nIndexed records: " + total + "\nIndex chunks: " + chunks + "\nSource records: " + ids.length);
let compact = [];
let processed = 0;
for (let i = cursor; i < ids.length; i += 30) {
  if (processed >= 120 || Date.now() - started > 7000) break;
  let batch = ids.slice(i,i+30);
  let keys = batch.map(id => "movie_" + id);
  let records = await db.bot.mget(keys);
  for (let j=0;j<keys.length;j++) {
    let movie = records && records[keys[j]];
    if (!movie || !movie.name || !movie.search_name) return Bot.sendMessage("INDEX BUILD STOPPED\n\nMissing or invalid record: " + keys[j] + "\nNo progress saved for this batch.");
    compact.push({name:movie.name,search_name:movie.search_name,message_id:movie.message_id});
  }
  processed += batch.length;
}
if (!processed) return Bot.sendMessage("Database responding slowly. Try again.");
await db.bot.set("compact_search_v1_" + chunks,compact);
cursor += processed;
chunks++;
total += compact.length;
await db.bot.set("compact_build_state_v1",{cursor:cursor,chunks:chunks,total:total});
let percent = Math.round(cursor / ids.length * 100);
await Bot.sendMessage((cursor >= ids.length ? "INDEX BUILD COMPLETE" : "INDEX BUILD PROGRESS") + "\n\nProcessed: " + cursor + " / " + ids.length + "\nIndexed: " + total + "\nChunks: " + chunks + "\nProgress: " + percent + "%" + "\nTime: " + (Date.now()-started) + " ms\n\n" + (cursor >= ids.length ? "Ready for verification." : "Send buildindex again."));
