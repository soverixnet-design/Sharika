const ACCOUNT_ID='d81cf7c48fb9b36d468cb0a08720cd74';
const DATABASE_ID='b2c62252-12a5-4740-90c7-01a536d9a39a';
const TOKEN=process.env.CLOUDFLARE_API_TOKEN||'';

if(process.env.APPLY_STAGING_WALLET_TRIGGER_FIX!=='true')throw new Error('Explicit staging migration switch is required');
if(process.env.CLOUDFLARE_ACCOUNT_ID!==ACCOUNT_ID)throw new Error('Refusing to migrate a non-staging Cloudflare account');
if(!TOKEN)throw new Error('CLOUDFLARE_API_TOKEN is required');

async function query(sql,params=[]){
 const response=await fetch('https://api.cloudflare.com/client/v4/accounts/'+ACCOUNT_ID+'/d1/database/'+DATABASE_ID+'/query',{
  method:'POST',headers:{authorization:'Bearer '+TOKEN,'content-type':'application/json'},body:JSON.stringify({sql,params})
 });
 let payload;try{payload=await response.json()}catch{throw new Error('D1 returned a non-JSON response ('+response.status+')')}
 if(!response.ok||payload.success!==true||payload.errors?.length){
  const detail=(payload.errors||[]).map(x=>x.message||x.code||'D1 error').join('; ');
  throw new Error('Staging D1 migration failed ('+response.status+'): '+(detail||'unknown error'));
 }
 return payload.result?.[0]||{};
}
const schema=await query("SELECT sql FROM sqlite_master WHERE type='table' AND name='sharika_hosted_game_transactions'");
if(!schema.results?.length)throw new Error('Hosted game transaction table is missing in staging');
if(!String(schema.results[0].sql||'').includes('ledger_reason')){
 await query("ALTER TABLE sharika_hosted_game_transactions ADD COLUMN ledger_reason TEXT NOT NULL DEFAULT ''");
}
await query('DROP TRIGGER IF EXISTS hosted_game_tx_apply_wallet');
const triggerSql=
 "CREATE TRIGGER hosted_game_tx_apply_wallet AFTER INSERT ON sharika_hosted_game_transactions BEGIN "+
 "UPDATE sharika_users SET coins=CASE WHEN NEW.action='debit' THEN coins-NEW.amount ELSE coins+NEW.amount END "+
 "WHERE auth_uid=NEW.auth_uid AND status='active' "+
 "AND (NEW.action='credit' OR (minor=0 AND coins>=NEW.amount)) "+
 "AND (NEW.action='debit' OR coins<=1000000000000-NEW.amount); "+
 "SELECT RAISE(ABORT,'hosted_game_wallet_apply_failed') WHERE changes()!=1; "+
 "INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
 "VALUES(NEW.auth_uid,'coins',CASE WHEN NEW.action='debit' THEN -NEW.amount ELSE NEW.amount END,"+
 "(SELECT coins FROM sharika_users WHERE auth_uid=NEW.auth_uid),"+
 "CASE WHEN NEW.ledger_reason!='' THEN NEW.ledger_reason "+
 "ELSE CASE WHEN NEW.action='debit' THEN 'game_bet' ELSE 'game_win' END END,"+
 "'hosted-game:'||NEW.action||':'||NEW.game_slug||':'||NEW.request_id); "+
 "UPDATE sharika_hosted_game_transactions SET balance_after=(SELECT coins FROM sharika_users WHERE auth_uid=NEW.auth_uid) "+
 "WHERE id=NEW.id; END";
await query(triggerSql);
const verified=await query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='hosted_game_tx_apply_wallet'");
if(!verified.results?.length)throw new Error('Hosted game wallet trigger was not created');
const deployedSql=String(verified.results[0].sql||'');
if(deployedSql.includes('updated_at')||!deployedSql.includes('NEW.ledger_reason'))throw new Error('Hosted game wallet trigger verification failed');
const finalSchema=await query("SELECT sql FROM sqlite_master WHERE type='table' AND name='sharika_hosted_game_transactions'");
if(!String(finalSchema.results?.[0]?.sql||'').includes('ledger_reason'))throw new Error('ledger_reason column verification failed');
console.log('SHARIKA_STAGING_WALLET_TRIGGER_MIGRATION_OK');
