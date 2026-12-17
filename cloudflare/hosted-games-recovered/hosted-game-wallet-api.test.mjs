import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {handleHostedGameWalletTransaction} from '../src/hosted-game-sessions.mjs';

globalThis.crypto ||= webcrypto;
const secret='k'.repeat(48);
const session='g'.repeat(43);
const baseEnv={HOSTED_GAME_REDEEM_SECRET:secret};

function makeDb({sessionRow={id:'sid-1',game_slug:'star-777',auth_uid:'uid-1',room_id:'room-1',table_id:'main',expires_at:2000000000},wallet={coins:9750},receipt={balance_after:9500},insertError=null,prior=null}={}){
 const calls=[];
 return {
  calls,
  prepare(sql){
   return {bind(...args){
    return {
     async first(){
      calls.push({kind:'first',sql,args});
      if(sql.includes('SELECT s.id,s.game_slug'))return sessionRow;
      if(sql.includes('SELECT action,amount,round_id'))return prior;
      if(sql.includes('SELECT coins FROM sharika_users'))return wallet;
      if(sql.includes('SELECT balance_after FROM sharika_hosted_game_transactions WHERE id=?'))return receipt;
      return null;
     },
     async run(){
      calls.push({kind:'run',sql,args});
      if(insertError)throw insertError;
      return {success:true};
     }
    };
   }};
  }
 };
}
function request(body,auth='Bearer '+secret){
 return new Request('https://api.sharika.app/internal/v1/hosted-games/wallet/transaction',{
  method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify(body)
 });
}
const body={game_session:session,action:'debit',amount:250,request_id:'spin-req-00000001',round_id:'round-17'};

test('requires the private service secret',async()=>{
 const db=makeDb();
 const res=await handleHostedGameWalletTransaction({request:request(body,'Bearer wrong'),env:{...baseEnv,DB:db}});
 assert.equal(res.status,401);assert.equal(db.calls.length,0);
});

test('rejects an invalid or expired game session before wallet writes',async()=>{
 const db=makeDb({sessionRow:null});
 const res=await handleHostedGameWalletTransaction({request:request(body),env:{...baseEnv,DB:db}});
 assert.equal(res.status,401);assert.equal(db.calls.some(c=>c.kind==='run'),false);
});

test('writes a server-authorized Sharika wallet debit and returns canonical balance',async()=>{
 const db=makeDb({wallet:{coins:9500}});
 const res=await handleHostedGameWalletTransaction({request:request(body),env:{...baseEnv,DB:db}});
 const json=await res.json();
 assert.equal(res.status,201);assert.equal(json.ok,true);assert.equal(json.duplicate,false);
 assert.equal(json.coins,9500);assert.equal(json.game_slug,'star-777');
 assert.equal(db.calls.filter(c=>c.kind==='run').length,1);
});

test('returns this transaction receipt balance, not a later concurrent wallet balance',async()=>{\n const db=makeDb({wallet:{coins:9100},receipt:{balance_after:9500}});\n const res=await handleHostedGameWalletTransaction({request:request(body),env:{...baseEnv,DB:db}});\n const json=await res.json();\n assert.equal(res.status,201);assert.equal(json.coins,9500);\n});\n\ntest('returns the original transaction for an identical retry',async()=>{
 const db=makeDb({insertError:new Error('UNIQUE constraint failed'),prior:{action:'debit',amount:250,round_id:'round-17',balance_after:9500},wallet:{coins:9500}});
 const res=await handleHostedGameWalletTransaction({request:request(body),env:{...baseEnv,DB:db}});
 const json=await res.json();
 assert.equal(res.status,200);assert.equal(json.duplicate,true);assert.equal(json.coins,9500);
});

test('rejects a changed payload reusing the same idempotency key',async()=>{
 const db=makeDb({insertError:new Error('UNIQUE constraint failed'),prior:{action:'credit',amount:250,round_id:'round-17',balance_after:9750}});
 const res=await handleHostedGameWalletTransaction({request:request(body),env:{...baseEnv,DB:db}});
 assert.equal(res.status,409);assert.deepEqual(await res.json(),{error:'idempotency_conflict'});
});

test('rejects malformed transaction amounts before session lookup',async()=>{
 const db=makeDb();
 const res=await handleHostedGameWalletTransaction({request:request({...body,amount:-1}),env:{...baseEnv,DB:db}});
 assert.equal(res.status,400);assert.equal(db.calls.length,0);
});
