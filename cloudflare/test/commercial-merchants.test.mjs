import test from "node:test";
import assert from "node:assert/strict";
import {handleCommercialMerchantAdmin,loadLicensedMerchantWallet} from "../src/commercial-merchants.mjs";
import {decryptMerchantWalletSecret} from "../src/commercial-wallet-secrets.mjs";

function harness({role="super",key=Buffer.alloc(32,7).toString("base64")}={}){
  const statements=[];
  const db={prepare(sql){return {bind(...args){return {run:async()=>{statements.push({sql,args});return {success:true};},all:async()=>({results:[]}),first:async()=>null};}};}};
  const env={DB:db,COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION:"test-v1",
    COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON:JSON.stringify({"test-v1":key})};
  const request=new Request("https://admin.example/api/v1/admin/commercial-merchants",{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({display_name:"Partner Games Ltd",wallet_origin:"https://wallet.partner.example"})
  });
  let response;
  const reply=(payload,status=200)=>{response={payload,status};return response;};
  const fail=(code,status)=>{response={payload:{error:code},status};return response;};
  return {statements,env,request,reply,fail,response:()=>response,actor:{role},uid:"super-admin-test"};
}

test("only Super Admin can onboard a merchant",async()=>{
  const h=harness({role:"support"});
  await handleCommercialMerchantAdmin({...h,operation:"commercial-merchants",cors:{}});
  assert.equal(h.response().status,403);
  assert.equal(h.statements.length,0);
});

test("rejects non-HTTPS and non-root wallet origins",async()=>{
  for(const origin of ["http://wallet.partner.example","https://wallet.partner.example/path","https://127.0.0.1"]){
    const h=harness();
    h.request=new Request("https://admin.example/api/v1/admin/commercial-merchants",{
      method:"POST",body:JSON.stringify({display_name:"Partner Games Ltd",wallet_origin:origin})
    });
    await handleCommercialMerchantAdmin({...h,operation:"commercial-merchants",cors:{}});
    assert.equal(h.response().status,400);
    assert.equal(h.statements.length,0);
  }
});

test("creates pending merchant, encrypts secret at rest and returns DNS TXT challenge once",async()=>{
  const h=harness();
  await handleCommercialMerchantAdmin({...h,operation:"commercial-merchants",cors:{}});
  const result=h.response();
  assert.equal(result.status,201);
  assert.equal(result.payload.status,"pending");
  assert.match(result.payload.merchant_id,/^m_[a-f0-9]{32}$/);
  assert.match(result.payload.wallet_secret,/^[a-f0-9]{64}$/);
  assert.equal(result.payload.domain_verification.record_type,"TXT");
  assert.equal(result.payload.domain_verification.record_name,"_soverix-wallet.wallet.partner.example");
  assert.match(result.payload.domain_verification.record_value,/^soverix-wallet-verification=/);
  assert.equal("wallet_secret_ciphertext" in result.payload,false);
  const insert=h.statements.find(x=>x.sql.includes("INSERT INTO sharika_commercial_merchants"));
  assert.ok(insert);
  assert.notEqual(insert.args[5],result.payload.wallet_secret);
  assert.equal(insert.args[6],"test-v1");
  assert.equal(await decryptMerchantWalletSecret({merchantId:result.payload.merchant_id,
    ciphertext:insert.args[5],keyVersion:insert.args[6],env:h.env}),result.payload.wallet_secret);
  assert.equal(h.statements.length,2);
});

test("fails closed when the encryption key is missing or malformed",async()=>{
  for(const key of [undefined,Buffer.alloc(16,1).toString("base64")]){
    const h=harness({key});
    if(key===undefined)delete h.env.COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON;
    await handleCommercialMerchantAdmin({...h,operation:"commercial-merchants",cors:{}});
    assert.equal(h.response().status,503);
    assert.equal(h.statements.length,0);
  }
});


test("loads and decrypts only an active merchant license for the requested game",async()=>{
  const merchantId="merchant-company-002";
  const gameId="star-fruit";
  const walletSecret="company-wallet-secret-0123456789";
  const key=Buffer.alloc(32,3).toString("base64");
  const env={COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION:"v2",
    COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON:JSON.stringify({v2:key})};
  const {encryptMerchantWalletSecret}=await import("../src/commercial-wallet-secrets.mjs");
  const encrypted=await encryptMerchantWalletSecret({merchantId,secret:walletSecret,env});
  let sqlSeen="";
  const db={prepare(sql){sqlSeen=sql;return{bind(...args){assert.deepEqual(args,[merchantId,gameId]);return{first:async()=>({
    merchant_id:merchantId,wallet_origin:"https://wallet.company.example",
    verified_host:"wallet.company.example",status:"active",
    wallet_secret_ciphertext:encrypted.ciphertext,wallet_secret_key_version:encrypted.keyVersion
  })};}};}};
  const wallet=await loadLicensedMerchantWallet({db,merchantId,gameId,env});
  assert.match(sqlSeen,/l\.status='active'/);
  assert.match(sqlSeen,/m\.status='active'/);
  assert.equal(wallet.secret,walletSecret);
  assert.equal(wallet.verified,true);
  assert.equal(wallet.origin,"https://wallet.company.example");
});

test("rejects a licence before its start time and after its expiry",async()=>{
  const merchantId="merchant-company-expiry";
  const gameId="star-fruit";
  const walletSecret="company-wallet-secret-expiry";
  const key=Buffer.alloc(32,5).toString("base64");
  const env={COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION:"v3",
    COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON:JSON.stringify({v3:key})};
  const {encryptMerchantWalletSecret}=await import("../src/commercial-wallet-secrets.mjs");
  const encrypted=await encryptMerchantWalletSecret({merchantId,secret:walletSecret,env});
  let license={license_type:"fixed_term",starts_at_ms:Date.now()+60000,expires_at_ms:Date.now()+120000,app_limit:1};
  const db={prepare(){return{bind(){return{first:async()=>({
    merchant_id:merchantId,wallet_origin:"https://wallet.company.example",
    verified_host:"wallet.company.example",status:"active",
    wallet_secret_ciphertext:encrypted.ciphertext,wallet_secret_key_version:encrypted.keyVersion,
    ...license
  })};}};}};
  await assert.rejects(()=>loadLicensedMerchantWallet({db,merchantId,gameId,env}),
    error=>error.code==="merchant_game_license_not_started"&&error.status===403);
  license={...license,starts_at_ms:Date.now()-120000,expires_at_ms:Date.now()-60000};
  await assert.rejects(()=>loadLicensedMerchantWallet({db,merchantId,gameId,env}),
    error=>error.code==="merchant_game_license_expired"&&error.status===403);
});

test("fails closed when the merchant has no active license for the requested game",async()=>{
  const db={prepare(){return{bind(){return{first:async()=>null};}};}};
  await assert.rejects(
    ()=>loadLicensedMerchantWallet({db,merchantId:"merchant-company-003",gameId:"star-box",env:{}}),
    error=>error.code==="merchant_game_license_inactive"&&error.status===403
  );
});


test("creates a game licence only for an active, domain-verified merchant",async()=>{
  const statements=[];
  const merchantId="merchant-company-004";
  let merchantStatus="active";
  const db={prepare(sql){return{bind(...args){return{
    first:async()=>({merchant_id:merchantId,status:merchantStatus}),
    run:async()=>{statements.push({sql,args});return{meta:{changes:1}};}
  };}};}};
  const makeRequest=status=>new Request("https://admin.example/api/v1/admin/commercial-merchants/"+merchantId+"/licenses",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({game_id:"star-fruit",status})
  });
  const reply=(payload,status=200)=>({payload,status});
  const fail=(code,status)=>({payload:{error:code},status});
  const h={env:{DB:db},uid:"super-admin-test",actor:{role:"super"},cors:{},reply,fail};
  const result=await handleCommercialMerchantAdmin({...h,request:makeRequest("active"),operation:"commercial-merchants/"+merchantId+"/licenses"});
  assert.equal(result.status,200);
  assert.deepEqual(result.payload,{merchant_id:merchantId,game_id:"star-fruit",status:"active"});
  assert.match(statements[0].sql,/ON CONFLICT/);
  merchantStatus="pending";
  const blocked=await handleCommercialMerchantAdmin({...h,request:makeRequest("active"),operation:"commercial-merchants/"+merchantId+"/licenses"});
  assert.equal(blocked.status,409);
  assert.equal(blocked.payload.error,"merchant_domain_verification_required");
});

test("rejects malformed game licence IDs and unsupported licence states",async()=>{
  const db={prepare(){return{bind(){return{first:async()=>({merchant_id:"merchant-company-005",status:"active"})};}};}};
  const reply=(payload,status=200)=>({payload,status});
  const fail=(code,status)=>({payload:{error:code},status});
  const h={env:{DB:db},uid:"super-admin-test",actor:{role:"super"},cors:{},reply,fail};
  const request=new Request("https://admin.example/api/v1/admin/commercial-merchants/merchant-company-005/licenses",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({game_id:"../admin",status:"active"})
  });
  const result=await handleCommercialMerchantAdmin({...h,request,operation:"commercial-merchants/merchant-company-005/licenses"});
  assert.equal(result.status,400);
  assert.equal(result.payload.error,"merchant_game_license_invalid");
});


test("reactivates a suspended merchant only when domain verification is retained",async()=>{
  const statements=[];
  let row={merchant_id:"merchant-company-006",status:"suspended",verified_host:"wallet.company.example",
    wallet_secret_ciphertext:"ciphertext",wallet_secret_key_version:"v1"};
  const db={prepare(sql){return{bind(...args){return{
    first:async()=>row,
    run:async()=>{statements.push({sql,args});return{meta:{changes:1}};}
  };}};}};
  const reply=(payload,status=200)=>({payload,status});
  const fail=(code,status)=>({payload:{error:code},status});
  const makeRequest=()=>new Request("https://admin.example/api/v1/admin/commercial-merchants/merchant-company-006/status",{
    method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({status:"active"})
  });
  const h={env:{DB:db},uid:"super-admin-test",actor:{role:"super"},cors:{},reply,fail,
    operation:"commercial-merchants/merchant-company-006/status"};
  const result=await handleCommercialMerchantAdmin({...h,request:makeRequest()});
  assert.equal(result.status,200);
  assert.equal(result.payload.status,"active");
  row={...row,verified_host:null};
  const blocked=await handleCommercialMerchantAdmin({...h,request:makeRequest()});
  assert.equal(blocked.status,409);
  assert.equal(blocked.payload.error,"merchant_domain_verification_required");
});
