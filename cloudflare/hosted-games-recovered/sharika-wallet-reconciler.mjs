const MAX_SCAN=100;
const MIN_AGE=5;

export async function scanStaleHostedGameWalletIntents(db,{olderThanMinutes=MIN_AGE,limit=MAX_SCAN}={}){
  if(!db||!Number.isInteger(olderThanMinutes)||olderThanMinutes<1||olderThanMinutes>1440||
     !Number.isInteger(limit)||limit<1||limit>MAX_SCAN)throw new Error("invalid_wallet_reconciliation_scan");
  const result=await db.prepare(`INSERT INTO hosted_game_wallet_reviews
    (id,intent_id,game_slug,reason,first_seen_at,last_seen_at,observations,status)
    SELECT lower(hex(randomblob(32))),i.id,i.game_slug,'stale_pending',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1,'open'
    FROM hosted_game_wallet_intents i
    WHERE i.status='pending'
      AND datetime(i.created_at)<=datetime('now',?)
    ORDER BY i.created_at ASC LIMIT ?
    ON CONFLICT(intent_id) DO UPDATE SET
      last_seen_at=CURRENT_TIMESTAMP,
      observations=hosted_game_wallet_reviews.observations+1
    WHERE hosted_game_wallet_reviews.status='open'`)
    .bind("-"+olderThanMinutes+" minutes",limit).run();
  const rows=await db.prepare(`SELECT COUNT(*) AS count FROM hosted_game_wallet_reviews WHERE status='open'`).bind().first();
  return {scanned:Number(result.meta?.changes??result.changes??0),openReviews:Number(rows?.count||0)};
}

export async function listOpenHostedGameWalletReviews(db,{limit=50}={}){
  if(!db||!Number.isInteger(limit)||limit<1||limit>100)throw new Error("invalid_wallet_reconciliation_query");
  const rows=await db.prepare(`SELECT r.id AS review_id,r.intent_id,r.game_slug,r.reason,
      r.first_seen_at,r.last_seen_at,r.observations,
      i.room_id,i.table_id,i.action,i.amount,i.request_id,i.round_id,i.created_at
    FROM hosted_game_wallet_reviews r
    JOIN hosted_game_wallet_intents i ON i.id=r.intent_id
    WHERE r.status='open'
    ORDER BY r.last_seen_at ASC LIMIT ?`).bind(limit).all();
  return rows.results||[];
}

export function reconciliationSecretMatches(request,secret){
  if(typeof secret!=="string"||secret.length<32||secret.length>256)return false;
  const header=request.headers.get("Authorization")||"";
  const supplied=header.startsWith("Bearer ")?header.slice(7):"";
  const a=new TextEncoder().encode(supplied),b=new TextEncoder().encode(secret);
  let diff=a.length^b.length;
  const n=Math.max(a.length,b.length);
  for(let i=0;i<n;i++)diff|=(a[i]||0)^(b[i]||0);
  return diff===0;
}

export async function handleWalletReconciliationReview({request,env}){
  if(!reconciliationSecretMatches(request,env.HOSTED_GAME_RECONCILIATION_SECRET))
    return new Response(JSON.stringify({error:"unauthorized"}),{status:401,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
  if(request.method!=="GET")return new Response(JSON.stringify({error:"method_not_allowed"}),{status:405,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Allow":"GET"}});
  if(!env.DB)return new Response(JSON.stringify({error:"database_unavailable"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
  const url=new URL(request.url),raw=Number(url.searchParams.get("limit")||50),limit=Number.isInteger(raw)?Math.max(1,Math.min(100,raw)):50;
  const reviews=await listOpenHostedGameWalletReviews(env.DB,{limit});
  return new Response(JSON.stringify({ok:true,count:reviews.length,reviews}),{status:200,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
