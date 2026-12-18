// Sharika-authenticated, free-play board-match lobby adapter.
// Gameplay start/commands remain fail-closed until the original engine rules are
// ported and verified against the isolated Sharika match tables.
const SLUG=/^star-(?:domino|jackaroo|ludo)-[123]$/;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const uuid=()=>crypto.randomUUID();

function validSession(session) {
  return session && typeof session.authUid==='string' && session.authUid.length>0 &&
    typeof session.gameSlug==='string' && SLUG.test(session.gameSlug) &&
    typeof session.roomId==='string' && session.roomId.length>0 &&
    typeof session.tableId==='string' && session.tableId.length>0 &&
    ['room','center'].includes(session.gameMode) && typeof session.displayName==='string' &&
    session.displayName.length>0;
}
async function bodyJson(request,allowed) {
  const raw=await request.text();
  if(raw.length>8192) throw Object.assign(new Error('request_too_large'),{status:413});
  let value;
  try{value=JSON.parse(raw)}catch{throw Object.assign(new Error('invalid_json'),{status:400})}
  if(!value||Array.isArray(value)||typeof value!=='object'||
     Object.keys(value).some(key=>!allowed.includes(key)))
    throw Object.assign(new Error('invalid_request'),{status:400});
  return value;
}
async function loadMatch(db,i --- TRUNCATED --- 7,138 chars