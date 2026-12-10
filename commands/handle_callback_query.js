// CALLBACK HANDLER V2 - compact index, no session storage
let callback = update.callback_query;
if (!callback || !callback.message) return;
let data = callback.data || "";
let callbackMessage = callback.message;
let targetChat = callbackMessage.chat.id;
let callbackMessageId = callbackMessage.message_id;
await Api.answerCallbackQuery({callback_query_id: callback.id});

async function loadLegacy() {
  let meta = await db.bot.get("movies_meta", null);
  if (!meta || !meta.chunks) throw new Error("Movie database metadata missing.");
  let keys = [];
  for (let i=0;i<meta.chunks;i++) keys.push("movies_"+i);
  let stored = await db.bot.mget(keys);
  let movies = [];
  for (let key of keys) {
    if (!stored || !Array.isArray(stored[key])) throw new Error("Missing database chunk: "+key);
    movies.push(...stored[key]);
  }
  return movies;
}

async function loadSelected(ids) {
  let keys = ids.map(id=>"movie_"+id);
  let stored = await db.bot.mget(keys);
  let map = new Map();
  for (let id of ids) {
    let movie = stored && stored["movie_"+id];
    if (movie && movie.file_id) map.set(id,movie);
  }
  if (ids.some(id=>!map.has(id))) {
    for (let movie of await loadLegacy()) {
      let id = String(movie.message_id);
      if (ids.includes(id) && !map.has(id)) map.set(id,movie);
    }
  }
  return ids.map(id=>map.get(id));
}

async function loadSearchIndex() {
  let config = await db.bot.mget(["movies_meta","compact_build_state_v1","compact_live_buckets_v1","movies_new_index"]);
  let meta = config["movies_meta"];
  let state = config["compact_build_state_v1"];
  let buckets = config["compact_live_buckets_v1"] || [];
  let sourceIds = config["movies_new_index"] || [];
  if (!meta || !meta.chunks || !state || !state.chunks || !Array.isArray(buckets) || !Array.isArray(sourceIds)) throw new Error("Database metadata missing.");
  let legacyKeys=[], compactKeys=[];
  for(let i=0;i<meta.chunks;i++) legacyKeys.push("movies_"+i);
  for(let i=0;i<state.chunks;i++) compactKeys.push("compact_search_v1_"+i);
  for(let bucket of new Set(buckets.map(b=>String(b)))) compactKeys.push("compact_live_v1_"+bucket);
  let stored=await db.bot.mget([...legacyKeys,...compactKeys]);
  if(!stored) throw new Error("Unable to load search index.");
  let map=new Map(), compactIds=new Set();
  for(let key of legacyKeys) {
    if(!Array.isArray(stored[key])) throw new Error("Missing legacy chunk: "+key);
    for(let movie of stored[key]) if(movie && movie.message_id!=null) map.set(String(movie.message_id),movie);
  }
  for(let key of compactKeys) {
    if(!Array.isArray(stored[key])) continue;
    for(let movie of stored[key]) {
      if(!movie || !movie.name || !movie.search_name || movie.message_id==null) continue;
      let id=String(movie.message_id);
      compactIds.add(id); map.set(id,movie);
    }
  }
  let missing=[...new Set(sourceIds.map(id=>String(id)))].filter(id=>!compactIds.has(id));
  for(let i=0;i<missing.length;i+=30) {
    let keys=missing.slice(i,i+30).map(id=>"movie_"+id);
    let recovered=await db.bot.mget(keys);
    for(let key of keys) {
      let movie=recovered && recovered[key];
      if(!movie || movie.message_id==null) throw new Error("Missing movie record: "+key);
      map.set(String(movie.message_id),movie);
    }
  }
  return [...map.values()];
}

function findResults(movies,query) {
  let normalized=String(query).toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  let words=normalized.split(/\s+/).filter(Boolean);
  if(!words.length) return [];
  let results=[];
  for(let movie of movies) {
    if(!movie || !movie.search_name) continue;
    let name=String(movie.search_name).toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    let nameWords=name.split(/\s+/);
    if(!words.every(word=>nameWords.includes(word))) continue;
    let score=words.length*5;
    if(name.includes(normalized)) score+=100;
    if(name.startsWith(normalized)) score+=30;
    if(name===normalized) score+=100;
    results.push({movie,score});
  }
  return results.sort((a,b)=>b.score-a.score).slice(0,30);
}

async function sendMovie(movie) {
  if(!movie || !movie.file_id) throw new Error("Movie file missing.");
  let result;
  if(movie.media_type==="video") result=await Api.sendVideo({chat_id:targetChat,video:movie.file_id,caption:movie.name});
  else result=await Api.sendDocument({chat_id:targetChat,document:movie.file_id,caption:movie.name});
  if(result && result.ok===false) throw new Error("Telegram delivery failed: "+JSON.stringify(result));
  return result;
}

try {
  if(data==="pageinfo") return;
  if(/^movie_\d+$/.test(data)) {
    let [movie]=await loadSelected([data.substring(6)]);
    if(!movie) return Bot.sendMessage("Movie not found in database.");
    return await sendMovie(movie);
  }
  if(!/^(all|page)_\d+$/.test(data)) return;
  let page=Number(data.split("_")[1]);
  if(!Number.isSafeInteger(page)||page<1) return Bot.sendMessage("Invalid page.");
  // Prefer the exact displayed IDs for Send All.
  if(data.startsWith("all_")) {
    let rows=callbackMessage.reply_markup && callbackMessage.reply_markup.inline_keyboard;
    if(Array.isArray(rows)) {
      let ids=[];
      for(let row of rows) for(let button of row) {
        if(/^movie_\d+$/.test(button.callback_data||"")) ids.push(button.callback_data.substring(6));
      }
      if(ids.length>0 && ids.length<=10) {
        let movies=await loadSelected(ids);
        if(movies.some(movie=>!movie)) return Bot.sendMessage("Some files are missing. Please search again.");
        for(let movie of movies) await sendMovie(movie);
        return;
      }
    }
  }
  let match=(callbackMessage.text||"").match(/Search results for:\s*([^\n]+)/);
  if(!match || !match[1]) return Bot.sendMessage("This search message is invalid. Please search again.");
  let query=match[1].trim();
  let results=findResults(await loadSearchIndex(),query);
  if(!results.length) return Bot.sendMessage("No results found.");
  let totalPages=Math.ceil(results.length/10);
  if(page>totalPages) return Bot.sendMessage("Invalid page.");
  let pageResults=results.slice((page-1)*10,page*10);
  if(data.startsWith("all_")) {
    let movies=await loadSelected(pageResults.map(item=>String(item.movie.message_id)));
    if(movies.some(movie=>!movie)) return Bot.sendMessage("Some files are missing. Please search again.");
    for(let movie of movies) await sendMovie(movie);
    return;
  }
  let keyboard=pageResults.map(item=>[{text:"🎬 "+item.movie.name,callback_data:"movie_"+item.movie.message_id}]);
  keyboard.push([{text:"📥 Send All ("+pageResults.length+")",callback_data:"all_"+page}]);
  if(totalPages>1) {
    let navigation=[];
    if(page>1) navigation.push({text:"⬅️ Previous",callback_data:"page_"+(page-1)});
    navigation.push({text:page+" / "+totalPages,callback_data:"pageinfo"});
    if(page<totalPages) navigation.push({text:"Next ➡️",callback_data:"page_"+(page+1)});
    keyboard.push(navigation);
  }
  let safeQuery=query.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  await Api.editMessageText({chat_id:targetChat,message_id:callbackMessageId,text:"🔎 Search results for: <b>"+safeQuery+"</b>\n\nFound: "+results.length+" movies\nPage: "+page+" / "+totalPages,parse_mode:"HTML",reply_markup:{inline_keyboard:keyboard}});
} catch(err) {
  Bot.inspect("CALLBACK ERROR: "+String(err));
  await Bot.sendMessage("Something went wrong while processing your request. Please try again.");
}
