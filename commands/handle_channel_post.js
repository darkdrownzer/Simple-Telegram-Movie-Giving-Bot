// CHANNEL POST COLLECTOR V2
let post = update.channel_post;
if (!post) return;
let file_id = null;
let file_name = null;
let media_type = null;
if (post.document) {
  file_id = post.document.file_id;
  file_name = post.document.file_name || post.caption || "Document";
  media_type = "document";
} else if (post.video) {
  file_id = post.video.file_id;
  file_name = post.caption || "Video";
  media_type = "video";
}
if (!file_id) return;
let search_name = file_name.toLowerCase()
  .replace(/\.[^/.]+$/, "")
  .replace(/[^a-z0-9]+/g, " ").trim();
let record = {
  name: file_name, search_name: search_name,
  file_id: file_id, media_type: media_type,
  message_id: post.message_id
};
let recordKey = "movie_" + post.message_id;
let saved = await db.bot.set(recordKey, record);
if (!saved || saved.ok !== true) {
  throw new Error("Movie record save failed: " + JSON.stringify(saved));
}
await db.bot.push("movies_new_index", post.message_id);
let compactRecord = {
  name: file_name, search_name: search_name,
  message_id: post.message_id
};
let bucket = Math.floor(post.message_id / 300);
let compactKey = "compact_live_v1_" + bucket;
await db.bot.push(compactKey, compactRecord);
await db.bot.push("compact_live_buckets_v1", bucket);
