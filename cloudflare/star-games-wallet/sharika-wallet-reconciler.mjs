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
  const rows=await db.prepare(`SELECT r.id AS review --- TRUNCATED --- 3,434 chars