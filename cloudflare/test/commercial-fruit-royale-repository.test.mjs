import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
if(!globalThis.crypto)globalThis.crypto=webcrypto;
import {createCommercialFruitRepository,createCommercialFruitRound} from "../src/commercial-fruit-royale-repository.mjs";
import {placeCommercialFruitBet,settleCommercialFruitBet} from "../src/commercial-fruit-royale.mjs";
import {fruitOutcome} from "../src/fruit-royale.mjs";

class MemoryD1 {
 constructor(){this.rounds=new Map();this.bets=new Map();this.pools=new Map();this.contributions=new Map();this.reservations=new Map();this.snapshots=new Map();this.awards=new Map();}
 async batch(statements){for(const statement of statements)await statement.run();}
 prepare(sql){const db=this;let args=[];
  return {bind(...values){args=values;return this;},
   async run(){
    if(sql.startsWith("INSERT OR IGNORE INTO sharika_commercial_fruit_rounds")){
     const [merchant,game,id,no,starts,betCloses,closes,seed,commit]=args,key=merchant+":"+game+":"+id;
     if(!db.rounds.has(key))db.rounds.set(key,{merchant_id:merchant,game_id:game,round_id:id,round_no:no,starts_ms:starts,bet_closes_ms:betCloses,closes_ms:closes,seed_hex:seed,commit_sha256:commit,status:"open"});
     return {meta:{changes:1}};
    }
    if(sql.startsWith("INSERT OR IGNORE INTO sharika_commercial_fruit_bets")){
     const [id,merchant,player,game,round,fruit,amount,request,debitKey]=args,key=merchant+":"+player+":"+request;
     if(!db.bets.has(key))db.bets.set(key,{id,merchant_id:merchant,player_ref:player,game_id:game,round_id:round,fruit_id:fruit,amount,request_id:request,status:"pending",debit_key:debitKey,payout:0,settlement_attempts:0});
     return {meta:{changes:1}};
    }
    if(sql.startsWith("UPDATE sharika_commercial_fruit_bets SET status='accepted'")){
     const [receipt,acceptedAt,merchant,player,request,debitKey]=args,row=db.bets.get(merchant+":"+player+":"+request);
     if(row&&row.status==="pending"&&row.debit_key===debitKey){row.status="accepted";row.debit_receipt_json=receipt;row.accepted_at_ms=acceptedAt;if(!db.contributions.has(row.id)){const amount=Math.floor(row.amount/20);db.contributions.set(row.id,{merchant_id:merchant,amount});db.pools.set(merchant,(db.pools.get(merchant)||0)+amount);}}
     return {meta:{changes:1}};
    }
    if(sql.startsWith("UPDATE sharika_commercial_fruit_bets SET status='settling'")){
     const [token,expires,id,merchant,player,now1,now2]=args,row=[...db.bets.values()].find(x=>x.id===id);
     const round=row&&db.rounds.get(row.merchant_id+":"+row.game_id+":"+row.round_id);
     if(row&&row.merchant_id===merchant&&row.player_ref===player&&round&&round.closes_ms<=now2&&
       (row.status==="accepted"||(row.status==="settling"&&row.settlement_lease_expires_ms<=now1))){
      row.status="settling";row.settlement_lease_token=token;row.settlement_lease_expires_ms=expires;row.settlement_attempts++;
     }
     return {meta:{changes:1}};
    }
    if(sql.startsWith("UPDATE sharika_commercial_fruit_bets SET status='settled'")){
     const [payout,outcome,receipt,settledAt,id,token]=args,row=[...db.bets.values()].find(x=>x.id===id);
     if(row&&row.status==="settling"&&row.settlement_lease_token===token){
      Object.assign(row,{status:"settled",payout,outcome_json:outcome,credit_receipt_json:receipt,settled_at_ms:settledAt,settlement_lease_token:null,settlement_lease_expires_ms:null});
     }
     return {meta:{changes:1}};
    }
    if(sql.startsWith("INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_pools")){const [merchant]=args;if(!db.pools.has(merchant))db.pools.set(merchant,0);return {meta:{changes:1}};}
    if(sql.startsWith("INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_reservations")){const [merchant,game,roundId]=args,key=merchant+":"+game+":"+roundId;if(!db.reservations.has(key)){const eligible=[...db.bets.values()].filter(b=>b.merchant_id===merchant&&b.game_id===game&&b.round_id===roundId&&["accepted","settling","settled"].includes(b.status));if(eligible.length){const pool=db.pools.get(merchant)||0,budget=Math.floor(pool/2),total=eligible.reduce((s,b)=>s+b.amount,0);db.reservations.set(key,{budget,total_stake:total});db.pools.set(merchant,pool-budget);}}return {meta:{changes:1}};}
    if(sql.startsWith("INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_round_bets")){const [merchant,game,roundId]=args,key=merchant+":"+game+":"+roundId;if(db.reservations.has(key)&&![...db.snapshots.values()].some(x=>x.merchant_id===merchant&&x.game_id===game&&x.round_id===roundId)){for(const b of db.bets.values())if(b.merchant_id===merchant&&b.game_id===game&&b.round_id===roundId&&["accepted","settling","settled"].includes(b.status))db.snapshots.set(b.id,{merchant_id:merchant,game_id:game,round_id:roundId,bet_id:b.id,stake:b.amount});}return {meta:{changes:1}};}
    if(sql.startsWith("INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_awards")){const [betId,merchant,game,roundId,amount]=args;if(!db.awards.has(betId))db.awards.set(betId,{merchant_id:merchant,game_id:game,round_id:roundId,amount});return {meta:{changes:1}};}
    throw Error("unhandled D1 run: "+sql);
   },
   async first(){
    if(sql.includes("SELECT COUNT(*) AS pending_count FROM sharika_commercial_fruit_bets")){
     const [merchant,game,roundId]=args;
     return {pending_count:[...db.bets.values()].filter(x=>x.merchant_id===merchant&&x.game_id===game&&x.round_id===roundId&&x.status==="pending").length};
    }
    if(sql.includes("SELECT r.* FROM sharika_commercial_fruit_rounds r JOIN")||sql.includes("FROM sharika_commercial_fruit_rounds WHERE")){const [m,g,id]=args;return db.rounds.get(m+":"+g+":"+id)||null;}
    if(sql.includes("FROM sharika_commercial_fruit_bets WHERE merchant_id=? AND player_ref=? AND request_id=?")){const [m,p,r]=args;return [...db.bets.values()].find(x=>x.merchant_id===m&&x.player_ref===p&&x.request_id===r)||null;}
    if(sql.includes("JOIN sharika_commercial_fruit_rounds")){const [id,m,p,token]=args,row=[...db.bets.values()].find(x=>x.id===id&&x.merchant_id===m&&x.player_ref===p&&x.status==="settling"&&x.settlement_lease_token===token);const round=row&&db.rounds.get(row.merchant_id+":"+row.game_id+":"+row.round_id);return row&&round?{...row,seed_hex:round.seed_hex,commit_sha256:round.commit_sha256}:null;}
    if(sql.includes("FROM sharika_commercial_fruit_bets WHERE id=?")){const [id]=args;return [...db.bets.values()].find(x=>x.id===id)||null;}
    if(sql.includes("FROM sharika_commercial_fruit_jackpot_reservations")){const [m,g,r]=args;return db.reservations.get(m+":"+g+":"+r)||null;}
    if(sql.includes("FROM sharika_commercial_fruit_jackpot_awards")){const [id]=args;return db.awards.get(id)||null;}
    throw Error("unhandled D1 first: "+sql);
   },
   async all(){
    if(sql.includes("FROM sharika_commercial_fruit_jackpot_round_bets")){const [m,g,r]=args;return {results:[...db.snapshots.values()].filter(x=>x.merchant_id===m&&x.game_id===g&&x.round_id===r).sort((a,b)=>a.bet_id.localeCompare(b.bet_id))};}
    throw Error("unhandled D1 all: "+sql);
   }
  };
 }
}
const walletBase={merchantId:"merchant-01",playerRef:"player-01",gameId:"fruit-royale"};
test("D1 repository creates a committed round and persists a pending bet before debit",async()=>{
 const db=new MemoryD1(),seed="ab".repeat(32);
 const round=await createCommercialFruitRound(db,{merchantId:walletBase.merchantId,roundNo:0,seedHex:seed});
 const repo=createCommercialFruitRepository(db,{merchantId:walletBase.merchantId});
 assert.equal(round.id,"fruit-royale:0");assert.equal(round.seedHex,seed);assert.equal((await repo.getRound(round.id)).status,"open");
 const calls=[],wallet={...walletBase,async debit(x){calls.push(x);return {ok:true,transactionId:"debit-1"}}};
 const bet=await placeCommercialFruitBet({wallet,repo,roundId:round.id,fruitId:"lemon",amount:50,requestId:"req-fruit-d1-0001",now:()=>1});
 assert.equal(bet.status,"accepted");assert.equal(calls.length,1);assert.equal((await repo.getBetByRequest(walletBase.merchantId,walletBase.playerRef,bet.requestId)).debitReceipt.transactionId,"debit-1");
});
test("expired settlement lease is reclaimed and partner credit retries with the same idempotency key",async()=>{
 const db=new MemoryD1(),seed="cd".repeat(32),round=await createCommercialFruitRound(db,{merchantId:walletBase.merchantId,roundNo:0,seedHex:seed});
 const repo=createCommercialFruitRepository(db,{merchantId:walletBase.merchantId,leaseMs:30000});
 const outcome=await fruitOutcome(seed),fruitId=outcome.fruitIds[0],debits=[];
 const wallet={...walletBase,async debit(x){debits.push(x);return {ok:true,transactionId:"debit-2"}}};
 const bet=await placeCommercialFruitBet({wallet,repo,roundId:round.id,fruitId,amount:100,requestId:"req-fruit-d1-0002",now:()=>1});
 const creditKeys=[];let first=true;
 wallet.credit=async x=>{creditKeys.push(x.idempotencyKey);if(first){first=false;throw Error("temporary network failure");}return {ok:true,transactionId:"credit-replayed"};};
 await assert.rejects(()=>settleCommercialFruitBet({wallet,repo,bet,now:()=>40000}),/temporary network failure/);
 const savedAfterFailure=await repo.getBetByRequest(walletBase.merchantId,walletBase.playerRef,bet.requestId);
 assert.equal(savedAfterFailure.status,"settling");assert.equal(savedAfterFailure.settlementAttempts,1);
 const settled=await settleCommercialFruitBet({wallet,repo,bet,now:()=>70000});
 assert.equal(settled.status,"settled");assert.equal(settled.settlementAttempts,2);
 assert.deepEqual(creditKeys,["fruit-win:"+bet.id,"fruit-win:"+bet.id]);
 const duplicate=await settleCommercialFruitBet({wallet,repo,bet,now:()=>100000});
 assert.equal(duplicate.status,"already_claimed_or_settled");assert.equal(creditKeys.length,2);
});
test("settlement cannot be claimed before round close",async()=>{
 const db=new MemoryD1(),round=await createCommercialFruitRound(db,{merchantId:walletBase.merchantId,roundNo:0,seedHex:"ef".repeat(32)});
 const repo=createCommercialFruitRepository(db,{merchantId:walletBase.merchantId});
 const wallet={...walletBase,async debit(){return {ok:true,transactionId:"d"}}};
 const bet=await placeCommercialFruitBet({wallet,repo,roundId:round.id,fruitId:"lemon",amount:1,requestId:"req-fruit-d1-0003",now:()=>1});
 assert.equal(await repo.claimBetForSettlement({betId:bet.id,merchantId:walletBase.merchantId,playerRef:walletBase.playerRef,nowMs:39999}),null);
});

test("merchant jackpot pool receives 5% once and round reservation is deterministic",async()=>{
 const db=new MemoryD1(),seed="12".repeat(32),round=await createCommercialFruitRound(db,{merchantId:walletBase.merchantId,roundNo:1,seedHex:seed});
 const repo=createCommercialFruitRepository(db,{merchantId:walletBase.merchantId});
 const wallet={...walletBase,async debit(){return {ok:true,transactionId:"debit-j"}}};
 const bets=[];
 for(const [i,amount] of [1000,2000,3000].entries()){
  bets.push(await placeCommercialFruitBet({wallet,repo,roundId:round.id,fruitId:"lemon",amount,requestId:"req-jackpot-d1-000"+i,now:()=>40001}));
 }
 assert.equal(db.pools.get(walletBase.merchantId),300);
 const awards=[];
 for(const bet of bets)awards.push(await repo.reserveJackpotForRound({roundId:round.id,betId:bet.id}));
 assert.equal(awards[0].budget,150);assert.equal(awards[0].totalStake,6000);
 assert.equal(awards.reduce((s,x)=>s+x.award,0),150);
 assert.equal(db.pools.get(walletBase.merchantId),150);
 const repeat=await repo.reserveJackpotForRound({roundId:round.id,betId:bets[0].id});
 assert.deepEqual(repeat,awards[0]);assert.equal(db.pools.get(walletBase.merchantId),150);
});

test("Fruit Royale jackpot bonus pays from a merchant-only 5 percent pool",async()=>{
 const db=new MemoryD1();let seed=null,outcome=null;
 for(let i=1;i<=1500;i++){const candidate=i.toString(16).padStart(64,"0"),draw=await fruitOutcome(candidate);if(draw.bonus==="jackpot"){seed=candidate;outcome=draw;break;}}
 assert.ok(seed,"deterministic jackpot seed found");
 const round=await createCommercialFruitRound(db,{merchantId:walletBase.merchantId,roundNo:2,seedHex:seed});
 const repo=createCommercialFruitRepository(db,{merchantId:walletBase.merchantId});
 const credits=[],wallet={...walletBase,async debit(){return {ok:true,transactionId:"debit-jackpot"}},async credit(x){credits.push(x);return {ok:true,transactionId:"credit-jackpot"}}};
 const bets=[];
 for(let i=0;i<2;i++)bets.push(await placeCommercialFruitBet({wallet,repo,roundId:round.id,fruitId:outcome.fruitIds[0],amount:1000,requestId:"req-jackpot-round-"+i+"-001",now:()=>80001}));
 assert.equal(db.pools.get(walletBase.merchantId),100);
 for(const bet of bets)await settleCommercialFruitBet({wallet,repo,bet,now:()=>120000});
 const reserved=await repo.reserveJackpotForRound({roundId:round.id,betId:bets[0].id});
 const other=await repo.reserveJackpotForRound({roundId:round.id,betId:bets[1].id});
 assert.equal(reserved.budget,50);assert.equal(reserved.totalStake,2000);
 assert.equal(reserved.award+other.award,50);assert.equal(db.pools.get(walletBase.merchantId),50);
 assert.equal(credits.length,2);assert.ok(credits.every(x=>x.amount>0));
});

test("jackpot snapshot waits until every ambiguous pending debit is resolved",async()=>{
 const db=new MemoryD1(),seed="34".repeat(32),round=await createCommercialFruitRound(db,{merchantId:walletBase.merchantId,roundNo:3,seedHex:seed});
 const repo=createCommercialFruitRepository(db,{merchantId:walletBase.merchantId});
 let failDebit=true;
 const wallet={...walletBase,async debit(){if(failDebit)throw Error("ambiguous debit timeout");return {ok:true,transactionId:"debit-recovered"}}};
 const pending= {wallet,repo,roundId:round.id,fruitId:"lemon",amount:1000,requestId:"req-jackpot-pending-001",now:()=>120001};
 await assert.rejects(()=>placeCommercialFruitBet(pending),/ambiguous debit timeout/);
 await assert.rejects(()=>repo.reserveJackpotForRound({roundId:round.id,betId:"bet-placeholder"}),/commercial_fruit_jackpot_pending_bets/);
 failDebit=false;
 const accepted=await placeCommercialFruitBet(pending);
 assert.equal(accepted.status,"accepted");
 const reservation=await repo.reserveJackpotForRound({roundId:round.id,betId:accepted.id});
 assert.equal(reservation.totalStake,1000);
});
