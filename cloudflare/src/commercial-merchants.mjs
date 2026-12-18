// Super-Admin-only merchant onboarding and DNS ownership verification.
// Secrets are generated server-side, encrypted at rest, and returned only once.
import { encryptMerchantWalletSecret, decryptMerchantWalletSecret } from './commercial-wallet-secrets.mjs';
const enc = new TextEncoder();
const TOKEN_TTL_MS = 30 * 60 * 1000;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;

function problem(code,status=400){const e=new Error(code);e.code=code;e.status=status;return e;}
function b64url(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');}
function hex(bytes){return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function sha256(value){
  const bytes=await crypto.subtle.digest('SHA-256',enc.encode(value));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function normalizeOrigin(value){
  if(typeof value!=='string'||value.length>255)throw problem('merchant_origin_invalid');
  let u;try{u=new URL(value);}catch{throw problem('merchant_origin_invalid');}
  const host=u.hostname.toLowerCase();
  const ip=/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)||host.startsWith('[');
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||
     ip||host==='localhost'||!host.includes('.')||host.length>253||
     !/^[a-z0-9.-]+$/.test(host)||host.startsWith('.')||host.endsWith('.')||
     host.split('.').some(x=>!x||x.length>63||x.startsWith('-')||x.endsWith('-')))
    throw problem('merchant_origin_must_be_public_https_root');
  return {origin:u.origin,host};
}
async function readJson(request){
  const raw=await request.text();if(raw.length>8192)throw problem('body_too_large');
  try{return JSON.parse(raw||'{}');}catch{throw problem('invalid_json');}
}
function rows(result){return result?.results||[];}
async function audit(db,uid,action,details){
  await db.prepare('INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)')
    .bind(uid,action,JSON.stringify(details)).run();
}
async function verifyDnsTxt(host,token){
  const name='_soverix-wallet.'+host;
  const url='https://cloudflare-dns.com/dns-query?name='+encodeURIComponent(name)+'&type=TXT';
  let response;try{response=await fetch(url,{headers:{accept:'application/dns-json'},signal:AbortSignal.timeout(5000)});}
  catch{throw problem('merchant_dns_lookup_unavailable',503);}
  if(!response.ok)throw problem('merchant_dns_lookup_unavailable',503);
  let data;try{data=await response.json();}catch{throw problem('merchant_dns_response_invalid',503);}
  const answers=Array.isArray(data.Answer)?data.Answer:[];
  return answers.some(a=>a.type===16&&String(a.data||'').replace(/^"|"$/g,'').replace(/""/g,'"')==='soverix-wallet-verification='+token);
}

// Resolve an active merchant + per-game license and decrypt its wallet secret
// only inside the trusted Worker runtime. Never serialize this object to a client.
export async function loadLicensedMerchantWallet({ db, merchantId, gameId, env }) {
  if (!ID_RE.test(merchantId || "") || !ID_RE.test(gameId || "")) {
    throw problem("merchant_or_game_id_invalid");
  }
  if (!db) throw problem("database_unavailable", 503);
  const row = await db.prepare(
    "SELECT m.merchant_id,m.wallet_origin,m.verified_host,m.status," +
    "m.wallet_secret_ciphertext,m.wallet_secret_key_version," +
    "l.license_type,l.starts_at_ms,l.expires_at_ms,l.app_limit " +
    "FROM sharika_commercial_merchants m " +
    "JOIN sharika_commercial_game_licenses l ON l.merchant_id=m.merchant_id " +
    "WHERE m.merchant_id=? AND l.game_id=? AND m.status='active' AND l.status='active' " +
    "LIMIT 1"
  ).bind(merchantId, gameId).first();
  if (!row) throw problem("merchant_game_license_inactive", 403);
  const now = Date.now();
  if (row.starts_at_ms != null && Number(row.starts_at_ms) > now)
    throw problem("merchant_game_license_not_started", 403);
  if (row.expires_at_ms != null && Number(row.expires_at_ms) <= now)
    throw problem("merchant_game_license_expired", 403);
  const secret = await decryptMerchantWalletSecret({
    merchantId: row.merchant_id,
    ciphertext: row.wallet_secret_ciphertext,
    keyVersion: row.wallet_secret_key_version,
    env
  });
  return Object.freeze({
    merchantId: row.merchant_id,
    origin: row.wallet_origin,
    verifiedHost: row.verified_host,
    verified: true,
    status: row.status,
    licenseType: row.license_type || "perpetual",
    startsAtMs: row.starts_at_ms == null ? null : Number(row.starts_at_ms),
    expiresAtMs: row.expires_at_ms == null ? null : Number(row.expires_at_ms),
    appLimit: Number(row.app_limit || 1),
    secret
  });
}

export async function handleCommercialMerchantAdmin({request,env,uid,actor,operation,cors,reply,fail}){
  if(operation!=='commercial-merchants'&&!operation.startsWith('commercial-merchants/'))return null;
  if(actor.role!=='super')return fail('admin_permission_denied',403,cors);
  if(!env.DB)return fail('database_unavailable',503,cors);
  try{
    if(operation==='commercial-merchants'&&request.method==='GET'){
      const list=rows(await env.DB.prepare(
        'SELECT m.merchant_id,m.display_name,m.status,m.wallet_origin,m.verified_host,m.created_at,m.updated_at,m.activated_at,'+
        "COALESCE((SELECT group_concat(l.game_id || ':' || l.status, ',') FROM sharika_commercial_game_licenses l WHERE l.merchant_id=m.merchant_id),'') AS game_licenses "+
        'FROM sharika_commercial_merchants m ORDER BY m.created_at DESC LIMIT 200').all());
      return reply({merchants:list,read_only:true},200,cors);
    }
    if(operation==='commercial-merchants'&&request.method==='POST'){
      const body=await readJson(request);
      const displayName=typeof body.display_name==='string'?body.display_name.trim():'';
      if(displayName.length<2||displayName.length>120)throw problem('merchant_display_name_invalid');
      const {origin,host}=normalizeOrigin(body.wallet_origin);
      const merchantId='m_'+crypto.randomUUID().replace(/-/g,'');
      const walletSecret=hex(crypto.getRandomValues(new Uint8Array(32)));
      const challenge=b64url(crypto.getRandomValues(new Uint8Array(24)));
      const encrypted=await encryptMerchantWalletSecret({merchantId,secret:walletSecret,env});
      const expires=Date.now()+TOKEN_TTL_MS;
      const challengeHash=await sha256(challenge);
      await env.DB.prepare(
        'INSERT INTO sharika_commercial_merchants(merchant_id,display_name,status,wallet_origin,'+
        'domain_challenge_hash,domain_challenge_expires_ms,wallet_secret_ciphertext,wallet_secret_key_version) '+
        "VALUES(?,?,'pending',?,?,?,?,?)"
      ).bind(merchantId,displayName,origin,challengeHash,expires,encrypted.ciphertext,encrypted.keyVersion).run();
      await audit(env.DB,uid,'commercial_merchant_created',{merchant_id:merchantId,host});
      return reply({merchant_id:merchantId,display_name:displayName,status:'pending',
        wallet_origin:origin,wallet_secret:walletSecret,domain_verification:{
          record_type:'TXT',record_name:'_soverix-wallet.'+host,
          record_value:'soverix-wallet-verification='+challenge,expires_at_ms:expires
        },secret_notice:'Copy the wallet secret now. It is shown only once.'},201,cors);
    }
    const challengeMatch=/^commercial-merchants\/([A-Za-z0-9._:-]{3,128})\/domain-challenge$/.exec(operation);
    if(challengeMatch&&request.method==='POST'){
      const merchantId=challengeMatch[1];
      const merchant=await env.DB.prepare(
        'SELECT merchant_id,wallet_origin,status FROM sharika_commercial_merchants WHERE merchant_id=?'
      ).bind(merchantId).first();
      if(!merchant)return fail('merchant_not_found',404,cors);
      if(merchant.status!=='pending')return fail('merchant_domain_challenge_not_allowed',409,cors);
      const {host}=normalizeOrigin(merchant.wallet_origin);
      const challenge=b64url(crypto.getRandomValues(new Uint8Array(24)));
      const challengeHash=await sha256(challenge);
      const expires=Date.now()+TOKEN_TTL_MS;
      await env.DB.prepare(
        "UPDATE sharika_commercial_merchants SET domain_challenge_hash=?,domain_challenge_expires_ms=?,updated_at=datetime('now') WHERE merchant_id=? AND status='pending'"
      ).bind(challengeHash,expires,merchantId).run();
      await audit(env.DB,uid,'commercial_merchant_domain_challenge_rotated',{merchant_id:merchantId,host});
      return reply({merchant_id:merchantId,domain_verification:{
        record_type:'TXT',record_name:'_soverix-wallet.'+host,
        record_value:'soverix-wallet-verification='+challenge,expires_at_ms:expires
      },secret_notice:'This verification value is shown only once.'},200,cors);
    }
    const licenseMatch=/^commercial-merchants\/([A-Za-z0-9._:-]{3,128})\/licenses$/.exec(operation);
    if(licenseMatch&&request.method==='POST'){
      const merchantId=licenseMatch[1];
      const merchant=await env.DB.prepare(
        'SELECT merchant_id,status FROM sharika_commercial_merchants WHERE merchant_id=?'
      ).bind(merchantId).first();
      if(!merchant)return fail('merchant_not_found',404,cors);
      const body=await readJson(request);
      const gameId=typeof body.game_id==='string'?body.game_id.trim().toLowerCase():'';
      const status=body.status;
      const licenseType=body.license_type || 'perpetual';
      const appLimit=body.app_limit == null ? 1 : Number(body.app_limit);
      const now=Date.now();
      let startsAt=body.starts_at_ms == null ? now : Number(body.starts_at_ms);
      let expiresAt=body.expires_at_ms == null ? null : Number(body.expires_at_ms);
      if (licenseType==='monthly' && body.expires_at_ms == null) expiresAt=startsAt+30*24*60*60*1000;
      if (licenseType==='annual' && body.expires_at_ms == null) expiresAt=startsAt+365*24*60*60*1000;
      if (!['monthly','annual','fixed_term','perpetual'].includes(licenseType) ||
        !Number.isSafeInteger(startsAt) || (expiresAt!==null && !Number.isSafeInteger(expiresAt)) ||
        (licenseType==='perpetual' && expiresAt!==null) ||
        (licenseType!=='perpetual' && (expiresAt===null || expiresAt<=startsAt)) ||
        !Number.isInteger(appLimit) || appLimit<1 || appLimit>100 ||
        !/^[a-z0-9][a-z0-9-]{1,79}$/.test(gameId)||
        !['pending','active','suspended','revoked'].includes(status))
        throw problem('merchant_game_license_invalid');
      if(status==='active'&&merchant.status!=='active')
        throw problem('merchant_domain_verification_required',409);
      await env.DB.prepare(
        "INSERT INTO sharika_commercial_game_licenses(merchant_id,game_id,status,license_type,starts_at_ms,expires_at_ms,app_limit) VALUES(?,?,?,?,?,?,?) "+
        "ON CONFLICT(merchant_id,game_id) DO UPDATE SET status=excluded.status,license_type=excluded.license_type,starts_at_ms=excluded.starts_at_ms,expires_at_ms=excluded.expires_at_ms,app_limit=excluded.app_limit,updated_at=datetime('now')"
      ).bind(merchantId,gameId,status,licenseType,startsAt,expiresAt,appLimit).run();
      await audit(env.DB,uid,'commercial_merchant_game_license_updated',{merchant_id:merchantId,game_id:gameId,status,license_type:licenseType,starts_at_ms:startsAt,expires_at_ms:expiresAt,app_limit:appLimit});
      return reply({merchant_id:merchantId,game_id:gameId,status,license_type:licenseType,starts_at_ms:startsAt,expires_at_ms:expiresAt,app_limit:appLimit},200,cors);
    }
    const statusMatch=/^commercial-merchants\/([A-Za-z0-9._:-]{3,128})\/status$/.exec(operation);
    if(statusMatch&&request.method==='PATCH'){
      const merchantId=statusMatch[1];
      const body=await readJson(request);
      const status=body.status;
      if(!['active','suspended','closed'].includes(status))throw problem('merchant_status_invalid');
      const merchant=await env.DB.prepare(
        'SELECT merchant_id,status,verified_host,wallet_secret_ciphertext,wallet_secret_key_version FROM sharika_commercial_merchants WHERE merchant_id=?'
      ).bind(merchantId).first();
      if(!merchant)return fail('merchant_not_found',404,cors);
      if(status==='active'&&(!merchant.verified_host||!merchant.wallet_secret_ciphertext||!merchant.wallet_secret_key_version))
        throw problem('merchant_domain_verification_required',409);
      if(merchant.status==='closed')throw problem('merchant_closed_immutable',409);
      await env.DB.prepare(
        "UPDATE sharika_commercial_merchants SET status=?,updated_at=datetime('now') WHERE merchant_id=?"
      ).bind(status,merchantId).run();
      await audit(env.DB,uid,'commercial_merchant_status_changed',{merchant_id:merchantId,from:merchant.status,to:status});
      return reply({merchant_id:merchantId,status},200,cors);
    }
    const match=/^commercial-merchants\/([A-Za-z0-9._:-]{3,128})\/verify-domain$/.exec(operation);
    if(match&&request.method==='POST'){
      const merchantId=match[1];
      const merchant=await env.DB.prepare(
        'SELECT merchant_id,wallet_origin,domain_challenge_hash,domain_challenge_expires_ms,status '+
        'FROM sharika_commercial_merchants WHERE merchant_id=?').bind(merchantId).first();
      if(!merchant)return fail('merchant_not_found',404,cors);
      if(merchant.status==='active')return reply({merchant_id:merchantId,status:'active',verified:true},200,cors);
      if(!merchant.domain_challenge_hash||Number(merchant.domain_challenge_expires_ms)<=Date.now())
        throw problem('merchant_domain_challenge_expired',409);
      const {host}=normalizeOrigin(merchant.wallet_origin);
      const body=await readJson(request);
      const token=typeof body.challenge_token==='string'?body.challenge_token:'';
      if(!token||!ID_RE.test(token)||await sha256(token)!==merchant.domain_challenge_hash)
        throw problem('merchant_domain_challenge_invalid',403);
      if(!await verifyDnsTxt(host,token))throw problem('merchant_domain_txt_record_not_found',409);
      await env.DB.prepare(
        "UPDATE sharika_commercial_merchants SET status='active',verified_host=?,"+
        'domain_challenge_hash=NULL,domain_challenge_expires_ms=NULL,activated_at=datetime(\'now\'),'+
        'updated_at=datetime(\'now\') WHERE merchant_id=? AND status=\'pending\' AND domain_challenge_hash=?'
      ).bind(host,merchantId,merchant.domain_challenge_hash).run();
      await audit(env.DB,uid,'commercial_merchant_domain_verified',{merchant_id:merchantId,host});
      return reply({merchant_id:merchantId,status:'active',verified:true,verified_host:host},200,cors);
    }
    return fail('commercial_merchant_route_not_found',404,cors);
  }catch(error){
    if(error.code){
      const status=String(error.code).startsWith('merchant_encryption_')?503:(error.status||400);
      return fail(error.code,status,cors);
    }
    if(/UNIQUE constraint|SQLITE_CONSTRAINT/i.test(error.message||''))return fail('merchant_conflict',409,cors);
    console.error('commercial_merchant_admin_error',error.message);
    return fail('merchant_operation_failed',500,cors);
  }
}
