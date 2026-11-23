import test from 'node:test';
import assert from 'node:assert/strict';
import {WELCOME_ITEMS,handleNewUserWelcome} from '../src/new-user-welcome.mjs';

function fakeDb({signupAt = Date.now()-1000, rolloutAt=Date.now()-60000, active=true}={}) {
  const state={claim:null,statements:0};
  const db={
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if(sql.includes('FROM sharika_users WHERE auth_uid=?'))
                return {created_at:new Date(signupAt).toISOString(),status:active?'active':'blocked'};
              if(sql.includes('FROM sharika_new_user_welcome_claims WHERE auth_uid=?'))
                return state.claim;
              throw new Error('Unexpected first query '+sql);
            },
            sql, args
          };
        },
        async first() {
          if(sql.includes('FROM sharika_new_user_welcome_rollout WHERE id=1'))
            return {started_at_ms:rolloutAt,enabled:1};
          throw new Error('Unexpected first query '+sql);
        }
      };
    },
    async batch(statements) {
      assert.equal(statements.length,1+WELCOME_ITEMS.length*2);
      const grantIds=statements.slice(1).filter((_,i)=>i%2===0).map(x=>x.args[1]);
      assert.equal(new Set(grantIds).size,WELCOME_ITEMS.length,'welcome grants must have distinct idempotency keys');
      state.statements++;
      if(!state.claim) {
        const now=statements[0].args[0];
        state.claim={claimed_at_ms:now,expires_at_ms:now+604800000};
      }
    }
  };
  return {db,state};
}
const reply=(body,status)=>({status,body});
const fail=(error,status)=>({status,body:{error}});
function call(db,method,path) {
  return handleNewUserWelcome({request:{method},db,uid:'firebase:test-user',path,
    cors:{},reply,fail});
}

test('five NEW USER items include two frames but four cosmetic categories',()=>{
  assert.equal(WELCOME_ITEMS.length,5);
  assert.deepEqual(WELCOME_ITEMS.map(x=>x.split(':')[0]),
    ['frame_style','frame_style','entry_style','medal_style','name_tag_style']);
  assert.equal(new Set(WELCOME_ITEMS).size,5);
  assert.deepEqual(WELCOME_ITEMS.filter(x=>x.startsWith('frame_style:')),
    ['frame_style:new-user-welcome','frame_style:new-user-amethyst']);
});

test('new account can claim exactly once; deadline is 7 days after claim',async()=>{
  const {db,state}=fakeDb();
  const before=await call(db,'GET','/api/v1/welcome');
  assert.equal(before.status,200);
  assert.equal(before.body.eligible,true);
  assert.equal(before.body.claimed,false);
  const claimed=await call(db,'POST','/api/v1/welcome/claim');
  assert.equal(claimed.status,201);
  assert.equal(claimed.body.claimed,true);
  assert.equal(claimed.body.active,true);
  assert.equal(claimed.body.expires_at_ms-claimed.body.claimed_at_ms,604800000);
  const replay=await call(db,'POST','/api/v1/welcome/claim');
  assert.equal(replay.status,200);
  assert.equal(replay.body.duplicate,true);
  assert.equal(replay.body.expires_at_ms,claimed.body.expires_at_ms);
  assert.equal(state.statements,1);
});

test('existing accounts cannot claim a new-user-only reward',async()=>{
  const {db}=fakeDb({signupAt:Date.now()-86400000,rolloutAt:Date.now()-1000});
  const status=await call(db,'GET','/api/v1/welcome');
  assert.equal(status.body.eligible,false);
  const claim=await call(db,'POST','/api/v1/welcome/claim');
  assert.equal(claim.status,403);
  assert.equal(claim.body.error,'welcome_not_eligible');
});

test('expired reward never resets to eligible',async()=>{
  const {db,state}=fakeDb();
  state.claim={claimed_at_ms:Date.now()-604900000,expires_at_ms:Date.now()-100000};
  const status=await call(db,'GET','/api/v1/welcome');
  assert.equal(status.body.claimed,true);
  assert.equal(status.body.expired,true);
  assert.equal(status.body.eligible,false);
  const replay=await call(db,'POST','/api/v1/welcome/claim');
  assert.equal(replay.status,200);
  assert.equal(replay.body.expires_at_ms,state.claim.expires_at_ms);
});
