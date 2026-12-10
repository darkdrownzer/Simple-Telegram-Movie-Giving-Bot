// MOVIE SEARCH V3 - Compact index + consistency fallback
let query = String(message || (update.message && update.message.text) || "").trim();
if (!query) return Bot.sendMessage("Please enter a movie or series name.");
let safeQuery = query.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
let status = await Api.sendMessage({
  chat_id: chat.id,
  text: "🔍 Searching for <b>" + safeQuery + "</b>...\n\nPlease wait.",
  parse_mode: "HTML"
});
if (!status || !status.ok || !status.result) return;
let statusMessageId = status.result.message_id;
async function showText(text) {
  return Api.editMessageText({chat_id: chat.id, message_id: statusMessageId, text: text});
}
try {
  let config = await db.bot.mget([
    "movies_meta", "compact_build_state_v1", "compact_live_buckets_v1", "movies_new_index"
  ]);
  let meta = config["movies_meta"];
  let state = config["compact_build_state_v1"];
  let buckets = config["compact_live_buckets_v1"] || [];
  let sourceIds = config["movies_new_index"] || [];
  if (!meta || !meta.chunks || !state || !state.chunks ||
      !Array.isArray(buckets) || !Array.isArray(sourceIds)) {
    throw new Error("Database metadata missing.");
  }
  let legacyKeys = [];
  let compactKeys = [];
  for (let i = 0; i < meta.chunks; i++) legacyKeys.push("movies_" + i);
  for (let i = 0; i < state.chunks; i++) compactKeys.push("compact_search_v1_" + i);
  let uniqueBuckets = [...new Set(buckets.map(b => String(b)))];
  for (let bucket of uniqueBuckets) compactKeys.push("compact_live_v1_" + bucket);
  let keys = [...legacyKeys, ...compactKeys];
  let stored = await db.bot.mget(keys);
  if (!stored) throw new Error("Unable to load search index.");
  let movieMap = new Map();
  for (let key of legacyKeys) {
    if (!Array.isArray(stored[key])) throw new Error("Missing legacy chunk: " + key);
    for (let movie of stored[key]) {
      if (movie && movie.message_id != null) movieMap.set(String(movie.message_id), movie);
    }
  }
  let compactIds = new Set();
  for (let key of compactKeys) {
    if (!Array.isArray(stored[key])) continue;
    for (let movie of stored[key]) {
      if (!movie || !movie.name || !movie.search_name || movie.message_id == null) continue;
      let id = String(movie.message_id);
      compactIds.add(id);
      movieMap.set(id, movie);
    }
  }
  let uniqueIds = [...new Set(sourceIds.map(id => String(id)))];
  let missingIds = uniqueIds.filter(id => !compactIds.has(id));
  for (let i = 0; i < missingIds.length; i += 30) {
    let batchKeys = missingIds.slice(i, i + 30).map(id => "movie_" + id);
    let recovered = await db.bot.mget(batchKeys);
    for (let key of batchKeys) {
      let movie = recovered && recovered[key];
      if (!movie || movie.message_id == null) throw new Error("Missing movie record: " + key);
      movieMap.set(String(movie.message_id), movie);
    }
  }
  let normalizedQuery = query.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  let queryWords = normalizedQuery.split(/\s+/).filter(Boolean);
  if (!queryWords.length) return showText("Please enter a valid movie title.");
  let results = [];
  for (let movie of movieMap.values()) {
    if (!movie.search_name) continue;
    let name = String(movie.search_name).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    let nameWords = name.split(/\s+/);
    let score = 0;
    let matchesAll = true;
    for (let word of queryWords) {
      if (!nameWords.includes(word)) { matchesAll = false; break; }
      score += 5;
    }
    if (!matchesAll) continue;
    if (name.includes(normalizedQuery)) score += 100;
    if (name.startsWith(normalizedQuery)) score += 30;
    if (name === normalizedQuery) score += 100;
    results.push({movie: movie, score: score});
  }
  results.sort((a, b) => b.score - a.score);
  results = results.slice(0, 30);
  if (results.length === 0) return showText("❌ No results found for: " + query);
  let perPage = 10;
  let page = 1;
  let totalPages = Math.ceil(results.length / perPage);
  let pageResults = results.slice(0, perPage);
  let keyboard = [];
  for (let item of pageResults) {
    let movie = item.movie;
    keyboard.push([{text: "🎬 " + movie.name, callback_data: "movie_" + movie.message_id}]);
  }
  keyboard.push([{text: "📥 Send All (" + pageResults.length + ")", callback_data: "all_" + page}]);
  if (totalPages > 1) {
    let navigation = [];
    navigation.push({text: page + " / " + totalPages, callback_data: "pageinfo"});
    navigation.push({text: "Next ➡️", callback_data: "page_" + (page + 1)});
    keyboard.push(navigation);
  }
  return await Api.editMessageText({
    chat_id: chat.id, message_id: statusMessageId,
    text: "🔎 Search results for: <b>" + safeQuery + "</b>\n\n" +
      "Found: " + results.length + " movies\n" + "Page: " + page + " / " + totalPages,
    parse_mode: "HTML", reply_markup: {inline_keyboard: keyboard}
  });
} catch (error) {
  await showText("⚠️ Search temporarily unavailable.\nPlease try again.");
  throw error;
}
