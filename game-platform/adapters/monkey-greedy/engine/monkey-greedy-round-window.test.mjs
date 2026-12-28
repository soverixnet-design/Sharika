import test from "node:test";
import assert from "node:assert/strict";
import { openMonkeyGreedyRound, saveMonkeyGreedyBets, lockMonkeyGreedyRound, markMonkeyGreedyRoundSettled } from "./monkey-greedy-round-window.mjs";

function makeDb() {
  const rows = new Map();
  const db = {
    rows,
    balance: 1000000,
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async first() {
          if (sql.includes("SELECT coins FROM sharika_users")) return { coins: db.balance };
          if (sql.includes("status='locked'") && sql.includes("SELECT round_id")) {
            return [...rows.values()].find(r => r.user_id === args[0] && r.session_id === args[1] && r.status === "locked" && r.bet_count > 0) || null;
          }
          if (sql.includes("status='open'") && sql.includes("ORDER BY opened_at")) {
            return [...rows.values()].filter(r => r.user_id === args[0] && r.session_id === args[1] && r.status === "open").sort((a,b)=>b.opened_at-a.opened_at)[0] || null;
          }
          if (sql.includes("WHERE round_id=?")) {
            const row = rows.get(args[0]);
            return row && row.user_id === args[1] && row.session_id === args[2] ? row : null;
          }
          return null;
        },
        async run() {
          if (sql.includes("SET status='expired'")) {
            const [now,userId,sid,deadline] = args;
            for (const row of rows.values()) if (row.user_id===userId && row.session_id===sid && row.status==="open" && row.betting_ends_at<=deadline && row.bet_count===0) row.status="expired";
          } else if (sql.includes("INSERT OR IGNORE")) {
            const [roundId,userId,sid,openedAt,deadline] = args;
            const active=[...rows.values()].some(r=>r.user_id===userId&&r.session_id===sid&&r.status==="open");
            if (!active) rows.set(roundId,{round_id:roundId,user_id:userId,session_id:sid,opened_at:openedAt,betting_ends_at:deadline,status:"open",version:0,stake:0,bet_count:0,bets_json:"[]"});
          } else if (sql.includes("SET status='locked'") && args.length===4) {
            const [now,userId,sid,deadline]=args;
            for(const row of rows.values())if(row.user_id===userId&&row.session_id===sid&&row.status==="open"&&row.betting_ends_at<=deadline&&row.bet_count>0)row.status="locked";
          } else if (sql.includes("SET bets_json=?")) {
            const [serialized,stake,count,now,roundId,userId,sid,deadline,version]=args;
            const row=rows.get(roundId);
            if(row&&row.user_id===userId&&row.session_id===sid&&row.status==="open"&&row.betting_ends_at>deadline&&row.version===version){
              row.bets_json=serialized;row.stake=stake;row.bet_count=count;row.version++;row.updated_at=now;
            }
          } else if (sql.includes("SET status='locked'") && args.length===5) {
            const [now,roundId,userId,sid,deadline]=args;const row=rows.get(roundId);
            if(row&&row.user_id===userId&&row.session_id===sid&&row.status==="open"&&row.betting_ends_at<=deadline)row.status="locked";
          } else if (sql.includes("status IN ('locked','settled')")) {
            const [now,roundId,userId,sid]=args;const row=rows.get(roundId);
            if(row&&row.user_id===userId&&row.session_id===sid&&["locked","settled"].includes(row.status))row.status="settled";
          }
          return {meta:{changes:1}};
        }
      };
    }
  };
  return db;
}
const session={gameSlug:"monkey-greedy",authUid:"user-1",gameSessionToken:"A".repeat(43),gameMode:"center"};
test("opens one 20-second server-owned window per session",async()=>{
 const db=makeDb(),first=await openMonkeyGreedyRound({db,session,now:1000}),again=await openMonkeyGreedyRound({db,session,now:2000});
 assert.equal(first.betting_ends_at,21000);assert.equal(first.round_id,again.round_id);assert.equal(db.rows.size,1);
});
test("persists only valid bets before the server deadline and retries idempotently",async()=>{
 const db=makeDb(),round=await openMonkeyGreedyRound({db,session,now:1000});
 const saved=await saveMonkeyGreedyBets({db,session,roundId:round.round_id,bets:[{target:"steak",amount:1000}],version:0,now:2000});
 assert.equal(saved.version,1);assert.equal(saved.stake,1000);assert.equal(saved.bets.length,1);
 const retry=await saveMonkeyGreedyBets({db,session,roundId:round.round_id,bets:[{target:"steak",amount:1000}],version:0,now:2500});
 assert.equal(retry.version,1);
 await assert.rejects(()=>saveMonkeyGreedyBets({db,session,roundId:round.round_id,bets:[{target:"steak",amount:5000}],version:0,now:2600}),/monkey_bet_version_conflict/);
 await assert.rejects(()=>saveMonkeyGreedyBets({db,session,roundId:round.round_id,bets:[{target:"steak",amount:1500}],version:1,now:2700}),/invalid_chip_value/);
 await assert.rejects(()=>saveMonkeyGreedyBets({db,session,roundId:round.round_id,bets:[{target:"steak",amount:1000}],version:1,now:21000}),/monkey_bet_window_closed/);
});
test("rejects a bet total above the authenticated Sharika wallet balance",async()=>{
 const db=makeDb(),round=await openMonkeyGreedyRound({db,session,now:1000});
 db.balance=999;
 await assert.rejects(()=>saveMonkeyGreedyBets({db,session,roundId:round.round_id,bets:[{target:"steak",amount:1000}],version:0,now:2000}),/hosted_game_insufficient_coins/);
 assert.equal(db.rows.get(round.round_id).bet_count,0);
});
test("locks saved bets at deadline and recovers pending settlement after page reload",async()=>{
 const db=makeDb(),round=await openMonkeyGreedyRound({db,session,now:1000});
 await saveMonkeyGreedyBets({db,session,roundId:round.round_id,bets:[{target:"steak",amount:1000}],version:0,now:2000});
 await assert.rejects(()=>lockMonkeyGreedyRound({db,session,roundId:round.round_id,now:20999}),/monkey_round_not_locked/);
 const locked=await lockMonkeyGreedyRound({db,session,roundId:round.round_id,now:21000});assert.equal(locked.status,"locked");
 const recovered=await openMonkeyGreedyRound({db,session,now:22000});assert.equal(recovered.pending,true);assert.equal(recovered.round_id,round.round_id);
 await markMonkeyGreedyRoundSettled({db,session,roundId:round.round_id,now:22010});
 const next=await openMonkeyGreedyRound({db,session,now:22020});assert.notEqual(next.round_id,round.round_id);
});
