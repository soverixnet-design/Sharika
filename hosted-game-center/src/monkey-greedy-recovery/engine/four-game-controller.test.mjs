import test from "node:test";
import assert from "node:assert/strict";
import { playFourGameRound } from "./four-game-controller.mjs";

function makeDb() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      let args=[];
      return {
        bind(...values) { args=values; return this; },
        async first() {
          if (sql.includes("SELECT game_slug")) return rows.get(args[3]) || null;
          return null;
        },
        async run() {
          if (sql.includes("INSERT INTO sharika_hosted_game_rounds")) {
            const [id,slug,uid,sid,rid,stake,requestHash,debit,credit,now1,now2]=args;
            if (!rows.has(rid)) rows.set(rid,{id,game_slug:slug,user_id:uid,session_id:sid,round_id:rid,stake,request_hash:requestHash,debit_request_id:debit,credit_request_id:credit,status:"reserved",outcome_json:null,payout:null});
          } else if (sql.includes("SET status='debited'")) {
            const [t1,t2,slug,uid,sid,rid]=args; const row=rows.get(rid); if(row?.status==="reserved"){row.status="debited";row.debited_at=t1;}
          } else if (sql.includes("SET status='outcome_saved'")) {
            const [json,payout,t,slug,uid,sid,rid]=args; const row=rows.get(rid); if(row?.status==="debited"){row.status="outcome_saved";row.outcome_json=json;row.payout=payout;}
          } else if (sql.includes("SET status='settled'")) {
            const [t1,t2,slug,uid,sid,rid]=args; const row=rows.get(rid); if(row?.status==="outcome_saved"){row.status="settled";row.settled_at=t1;}
          }
          return {meta:{changes:1}};
        }
      };
    }
  };
}
const session={gameSlug:"greedy-baby",authUid:"user-1",gameSessionToken:"A".repeat(43),gameMode:"center"};
test("controller runs a server-authoritative game and settles wallet",async()=>{
 const db=makeDb(),calls=[];
 const wallet={debit:async x=>(calls.push(["debit",x]),{ok:true}),credit:async x=>(calls.push(["credit",x]),{ok:true})};
 const result=await playFourGameRound({db,wallet,session,gameSlug:"greedy-baby",roundId:"round-00000001",input:{stake:100,choice:2}});
 assert.equal(result.settled,true);assert.equal(calls[0][0],"debit");assert.equal(db.rows.get("round-00000001").status,"settled");
});
test("controller rejects a session for a different game",async()=>{
 await assert.rejects(()=>playFourGameRound({db:makeDb(),wallet:{},session,gameSlug:"crash",roundId:"round-00000002",input:{stake:100,autoCashoutX:2}}),/hosted_game_session_invalid/);
});
test("controller rejects client-supplied outcome fields",async()=>{
 await assert.rejects(()=>playFourGameRound({db:makeDb(),wallet:{},session,gameSlug:"greedy-baby",roundId:"round-00000003",input:{stake:100,choice:1,payout:999999}}),/unexpected_game_input/);
});

test("Monkey Greedy round is settled using server-selected outcome",async()=>{
 const monkeySession={...session,gameSlug:"monkey-greedy"};
 const db=makeDb(),calls=[];
 const wallet={debit:async x=>(calls.push(["debit",x]),{ok:true}),credit:async x=>(calls.push(["credit",x]),{ok:true})};
 const result=await playFourGameRound({db,wallet,session:monkeySession,gameSlug:"monkey-greedy",roundId:"monkey-round-001",input:{bets:[{target:"steak",amount:1000}]}});
 assert.equal(result.settled,true);assert.equal(calls[0][0],"debit");assert.equal(db.rows.get("monkey-round-001").status,"settled");
});
test("Monkey Greedy rejects more than nine chips on a basket before wallet debit",async()=>{
 const monkeySession={...session,gameSlug:"monkey-greedy"},calls=[];
 const wallet={debit:async x=>(calls.push(x),{ok:true}),credit:async()=>({ok:true})};
 await assert.rejects(()=>playFourGameRound({db:makeDb(),wallet,session:monkeySession,gameSlug:"monkey-greedy",roundId:"monkey-round-002",input:{bets:Array.from({length:10},()=>({target:"steak",amount:1000}))}}),/basket_chip_limit/);
 assert.equal(calls.length,0);
});