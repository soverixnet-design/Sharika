import test from "node:test";
import assert from "node:assert/strict";
import { handleHostedGameInternal } from "../src/hosted-game-wallet-internal.mjs";

const SECRET = "S".repeat(40);
const TOKEN = "A".repeat(43);
const sessionRow = () => ({
  id: "hgs-1", game_slug: "greedy", auth_uid: "uid-1", room_id: "center",
  table_id: "main", game_mode: "center", expires_at: Math.floor(Date.now()/1000)+1200,
  revoked_at: null, public_no: 10000001, name: "Test Player", coins: 100,
  status: "active", minor: 0, integration_enabled: 1, integration_wallet: "sharika-coins",
  game_enabled: 1, published: 1, product_wallet: "sharika-coins"
});
const productRow = () => ({
  license_enforced: 0, adapter_state: "ready_for_qa", wallet_mode: "sharika-coins",
  integration_enabled: 1, launch_path: "/games/greedy/index.html",
  integration_wallet: "sharika-coins", game_enabled: 1, published: 1
});

class FakeStatement {
  constructor(db, sql) { this.db=db; this.sql=sql; this.args=[]; }
  bind(...args) { this.args=args; return this; }
  first() { return this.db.first(this.sql,this.args); }
  run() { return this.db.run(this.sql,this.args); }
  all() { return this.db.all(this.sql,this.args); }
}
class FakeDb {
  constructor(coins=100, product=productRow()) {
    this.user={auth_uid:"uid-1",coins,status:"active",minor:0};
    this.session=sessionRow();
    this.product=product;
    this.ledger=[];
  }
  prepare(sql) { return new FakeStatement(this,sql); }
  async first(sql,args) {
    if (sql.includes("FROM sharika_game_license_products p")) return this.product;
    if (sql.includes("FROM sharika_hosted_game_sessions s")) return this.session;
    if (sql.includes("SELECT coins FROM sharika_users")) return {coins:this.user.coins};
    if (sql.includes("FROM sharika_wallet_ledger")) {
      if (sql.includes("request_id=?")) return this.ledger.find(x=>x.request_id===args[1] && x.auth_uid===args[0]) || null;
      if (sql.includes("reason=?")) return this.ledger.find(x=>x.reason===args[1] && x.auth_uid===args[0]) || null;
    }
    return null;
  }
  async run(sql,args) {
    if (sql.startsWith("UPDATE sharika_game_launch_sessions")) return {meta:{changes:0}};
    if (sql.startsWith("INSERT INTO sharika_hosted_game_sessions")) return {meta:{changes:1}};
    return {meta:{changes:0}};
  }
  async all() { return {results:[]}; }
  async batch(statements) {
    const update=statements[0], insert=statements[1];
    const [delta,uid,deltaGuard,deltaMax,maxBalance,ledgerUid,requestId]=update.args;
    const prior=this.ledger.find(x=>x.auth_uid===ledgerUid&&x.request_id===requestId);
    let changed=0;
    if (!prior && this.user.auth_uid===uid && this.user.status==="active" &&
        this.user.minor===0 && this.user.coins+deltaGuard>=0 &&
        this.user.coins+deltaMax<=maxBalance) {
      this.user.coins+=delta;
      changed=1;
    }
    if (changed===1) {
      const [authUid,ledgerDelta,reason,req] = insert.args;
      this.ledger.push({auth_uid:authUid,delta:ledgerDelta,reason,request_id:req,balance_after:this.user.coins});
    }
    return [{meta:{changes:changed}},{meta:{changes:changed}}];
  }
}
function request(path,body,authorization="Bearer "+SECRET) {
  const headers={"content-type":"application/json"};
  if (authorization) headers.authorization=authorization;
  return new Request("https://api.example"+path,{method:"POST",headers,body:JSON.stringify(body)});
}
async function call(db,path,body,authorization) {
  return handleHostedGameInternal({
    request:request(path,body,authorization),
    env:{DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET},
    path
  });
}
const transactionPath="/internal/v1/hosted-games/wallet/transaction";
const refundPath="/internal/v1/hosted-games/wallet/refund";
const baseBody={game_session:TOKEN,action:"debit",amount:30,request_id:"debit_req_000001",round_id:"round-1"};

test("internal hosted-game endpoints require the service bearer",async()=>{
  const response=await call(new FakeDb(),transactionPath,baseBody,"Bearer wrong");
  assert.equal(response.status,401);
  assert.equal((await response.json()).error,"service_unauthorized");
});

test("wallet debit is atomic and idempotent",async()=>{
  const db=new FakeDb();
  const first=await call(db,transactionPath,baseBody);
  assert.equal(first.status,200);
  assert.deepEqual(await first.json(),{
    ok:true,action:"debit",amount:30,coins:70,game_slug:"greedy",round_id:"round-1",duplicate:false
  });
  const second=await call(db,transactionPath,baseBody);
  assert.equal(second.status,200);
  assert.equal((await second.json()).duplicate,true);
  assert.equal(db.user.coins,70);
  assert.equal(db.ledger.length,1);
});

test("insufficient debit does not create a ledger entry or change balance",async()=>{
  const db=new FakeDb(10);
  const response=await call(db,transactionPath,{...baseBody,amount:50,request_id:"debit_req_000002"});
  assert.equal(response.status,422);
  assert.equal((await response.json()).error,"hosted_game_insufficient_coins");
  assert.equal(db.user.coins,10);
  assert.equal(db.ledger.length,0);
});

test("credit requires a prior debit for the same round and can be retried",async()=>{
  const db=new FakeDb();
  await call(db,transactionPath,baseBody);
  const credit={...baseBody,action:"credit",amount:60,request_id:"credit_req_000001"};
  const first=await call(db,transactionPath,credit);
  assert.equal(first.status,200);
  assert.equal((await first.json()).coins,130);
  const second=await call(db,transactionPath,credit);
  assert.equal((await second.json()).duplicate,true);
  assert.equal(db.user.coins,130);
  assert.equal(db.ledger.length,2);
});

test("credit without a prior debit is rejected",async()=>{
  const db=new FakeDb();
  const response=await call(db,transactionPath,{...baseBody,action:"credit",request_id:"credit_req_000002"});
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,"hosted_game_original_debit_missing");
  assert.equal(db.user.coins,100);
});

test("a pending adapter cannot debit even when the legacy rollout flag is off",async()=>{
  const db=new FakeDb(100,{...productRow(),adapter_state:"pending_adapter"});
  const response=await call(db,transactionPath,baseBody);
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"game_license_required");
  assert.equal(db.user.coins,100);
  assert.equal(db.ledger.length,0);
});

test("refund is tied to the original debit and is idempotent",async()=>{
  const db=new FakeDb();
  await call(db,transactionPath,baseBody);
  const refund={game_session:TOKEN,amount:30,request_id:"refund_req_000001",
    round_id:"round-1",original_debit_request_id:baseBody.request_id};
  const first=await call(db,refundPath,refund);
  assert.equal(first.status,200);
  assert.equal((await first.json()).coins,100);
  const second=await call(db,refundPath,refund);
  assert.equal((await second.json()).duplicate,true);
  assert.equal(db.user.coins,100);
  assert.equal(db.ledger.length,2);
});

test("session validation returns the server-owned player identity",async()=>{
  const response=await call(new FakeDb(),"/internal/v1/hosted-games/session/validate",{game_session:TOKEN});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.valid,true);
  assert.equal(body.game_slug,"greedy");
  assert.equal(body.public_no,10000001);
  assert.equal(body.coins,100);
});
