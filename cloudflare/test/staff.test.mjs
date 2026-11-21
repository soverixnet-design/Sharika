import test from 'node:test';
import assert from 'node:assert/strict';
import { STAFF_SCOPES, lookupStaffActor, staffProxyRole,
  handleStaffAdmin } from '../src/staff.mjs';

const reply=(data,status)=>Response.json(data,{status});
const fail=(error,status)=>Response.json({error},{status});
function mock({
  staff={active:1,login_email:'helper@example.test',display_name:'Helper',
    permissions_json:'["view_users","coin_recharge"]',daily_coin_limit:5000},
  target={auth_uid:'recipient-uid',public_no:10000017,coins:100,status:'active',
    name:'Verified Recipient',country:'BD',special_id:'1010'},
  memberTarget=undefined,specialTarget=undefined,
  existing=null,account=null
}={}) {
  const state={queries:[],batches:[]};
  const DB={
    prepare(sql){
      const stmt={sql,args:[],
        bind(...args){this.args=args;return this;},
        async first(){
          state.queries.push({sql,args:this.args});
          if(sql.includes('FROM sharika_admin_staff_accounts WHERE auth_uid=? OR login_email=?'))
            return null;
          if(sql.includes('FROM sharika_admin_staff_accounts WHERE auth_uid=?'))
            return staff;
          if(sql.includes('FROM sharika_admin_direct_recharges g ')&&
             sql.includes('WHERE g.actor_uid=?'))return existing;
          if(sql.includes('FROM sharika_users u LEFT JOIN sharika_special_ids')){
            if(sql.includes('WHERE u.public_no=?'))
              return memberTarget===undefined?target:memberTarget;
            if(sql.includes('WHERE s.special_id=?'))
              return specialTarget===undefined?target:specialTarget;
          }
          if(sql.includes('FROM sharika_admin_roles WHERE auth_uid=?'))return account;
          if(sql.includes('FROM sharika_admin_staff_accounts WHERE id=?'))
            return {id:7,login_email:'helper@example.test'};
          if(sql.includes('SELECT id,balance_after FROM sharika_admin_direct_recharges'))
            return {id:44,balance_after:300};
          return null;
        },
        async all(){state.queries.push({sql,args:this.args});return {results:[]};}
      };
      return stmt;
    },
    async batch(items){
      state.batches.push(items.map(s=>({sql:s.sql,args:s.args})));
      return items.map(()=>({meta:{last_row_id:7,changes:1}}));
    }
  };
  return {DB,state};
}
async function run(DB,actor,operation,method='GET',body,extra={}) {
  const request=new Request('https://staging.test/api/v1/admin/'+operation,{
    method,headers:body?{'content-type':'application/json'}:{},
    body:body?JSON.stringify(body):undefined
  });
  const response=await handleStaffAdmin({
    request,env:{DB,FIREBASE_PROJECT_ID:'sharika-voice-chat-app'},
    uid:actor.role==='staff'?'firebase:sharika-voice-chat-app:staff-id':'firebase:sharika-voice-chat-app:super-id',
    actor,operation:operation.split('?')[0],cors:{},reply,fail,...extra
  });
  return {status:response.status,data:await response.json()};
}
const staffActor={role:'staff',active:true,permissions:['view_users','coin_recharge'],daily_coin_limit:5000};
const grant={target_public_id:'10000017',expected_recipient_id:'10000017',
  coins:200,reason:'Promotional trial reward',
  request_id:'staff-manual-grant-0001'};

test('direct credit requires recipient preview; lookup returns canonical and Special ID',async()=>{
  const {DB,state}=mock();
  const found=await run(DB,staffActor,'recharge-user/recipient?id=1010');
  assert.equal(found.status,200);
  assert.equal(found.data.recipient.public_id,'10000017');
  assert.equal(found.data.recipient.display_id,'1010');
  assert.equal(found.data.recipient.name,'Verified Recipient');
  assert.equal(found.data.recipient.coins,100);
  assert.equal(state.batches.length,0);
  const missing=await run(DB,staffActor,'recharge-user','POST',
    {...grant,expected_recipient_id:undefined});
  assert.equal(missing.status,400);
  const changed=await run(DB,staffActor,'recharge-user','POST',
    {...grant,expected_recipient_id:'10000018'});
  assert.equal(changed.status,409);
  assert.equal(changed.data.error,'recipient_changed');
  assert.equal(state.batches.length,0);
  const denied=await run(DB,{role:'support'},'recharge-user/recipient?id=1010');
  assert.equal(denied.status,403);
});

test('scoped staff can only access exact permitted routes and methods',()=>{
  assert.ok(STAFF_SCOPES.includes('coin_recharge'));
  assert.equal(staffProxyRole(staffActor,'GET','users'),'super');
  assert.equal(staffProxyRole(staffActor,'GET','ledger'),null);
  assert.equal(staffProxyRole(staffActor,'POST','users/10000017/status'),null);
  assert.equal(staffProxyRole(staffActor,'POST','sellers/allocate'),null);
  assert.equal(staffProxyRole({...staffActor,permissions:['support_reply']},
    'POST','support/10000017/reply'),'support');
  assert.equal(staffProxyRole({...staffActor,active:false},'GET','users'),null);
});

test('staff Firebase role requires active database record and recognized permission JSON',async()=>{
  const {DB}=mock();
  const actor=await lookupStaffActor(DB,'firebase:sharika-voice-chat-app:staff-id');
  assert.equal(actor.role,'staff');
  assert.deepEqual(actor.permissions,['view_users','coin_recharge']);
  assert.equal((await lookupStaffActor(mock({staff:{active:0}}).DB,'uid')),null);
  assert.equal((await lookupStaffActor(mock({staff:{active:1,permissions_json:'["super"]'}}).DB,'uid')),null);
  assert.equal((await lookupStaffActor(mock({staff:{active:1,permissions_json:'["view_users"]',
    expires_at_ms:Date.now()-1000}}).DB,'uid')),null);
  assert.equal(staffProxyRole({...staffActor,expires_at_ms:Date.now()-1000},'GET','users'),null);
});

test('super can create a Firebase-verified restricted staff record without storing password',async()=>{
  const {DB,state}=mock();
  const data={name:'Support Helper',email:'helper@example.test',
    new_staff_id_token:'a'.repeat(220),permissions:['view_users'],
    daily_coin_limit:0};
  const result=await run(DB,{role:'super'},'staff','POST',data,{
    verifyNewStaffToken:async()=>({uid:'firebase:sharika-voice-chat-app:new-staff',
      email:'helper@example.test',verified:false})
  });
  assert.equal(result.status,201);
  assert.equal(result.data.requires_email_verification,true);
  assert.equal(state.batches.length,1);
  assert.equal(state.batches[0].length,2);
  assert.match(state.batches[0][0].sql,/INSERT INTO sharika_admin_staff_accounts/);
  assert.match(state.batches[0][0].sql,/expires_at_ms/);
  assert.ok(state.batches[0][0].args.at(-1)>Date.now()+29*86400000);
  assert.equal(JSON.stringify(state.batches).includes(data.new_staff_id_token),false);
  const denied=await run(DB,{role:'staff',active:true,permissions:['coin_recharge']},
    'staff','GET');
  assert.equal(denied.status,403);
});

test('new staff access rejects expired or excessively long grants',async()=>{
  const {DB,state}=mock();
  const data={name:'Helper',email:'helper@example.test',new_staff_id_token:'a'.repeat(220),
    permissions:[],daily_coin_limit:0};
  for(const expiry of [Date.now()-1000,Date.now()+370*86400000,null]){
    const r=await run(DB,{role:'super'},'staff','POST',
      {...data,expires_at_ms:expiry});
    assert.equal(r.status,400);
  }
  assert.equal(state.batches.length,0);
});

test('super can immediately revoke all staff privileges without deleting history',async()=>{
  const {DB,state}=mock();
  const result=await run(DB,{role:'super'},'staff/7','DELETE');
  assert.equal(result.status,200);
  assert.equal(result.data.revoked,true);
  assert.equal(state.batches.length,1);
  assert.match(state.batches[0][0].sql,/active=0/);
  assert.match(state.batches[0][0].sql,/permissions_json='\[\]'/);
  assert.equal(state.batches[0][1].args[1],'staff_revoke');
  const denied=await run(DB,{role:'staff',active:true,permissions:['view_users']},
    'staff/7','DELETE');
  assert.equal(denied.status,403);
});

test('super can change staff expiry and rejects an already-expired active login',async()=>{
  const {DB,state}=mock();
  const expiry=Date.now()+7*86400000;
  const settings={active:true,permissions:['view_users'],daily_coin_limit:0,
    expires_at_ms:expiry};
  const changed=await run(DB,{role:'super'},'staff/7','PATCH',settings);
  assert.equal(changed.status,200);
  assert.equal(changed.data.expires_at_ms,expiry);
  assert.match(state.batches[0][0].sql,/expires_at_ms=\?/);
  const blocked=await run(DB,{role:'super'},'staff/7','PATCH',{
    ...settings,expires_at_ms:Date.now()-1000});
  assert.equal(blocked.status,400);
});

test('staff account creation rejects mismatched Firebase identity proof',async()=>{
  const {DB,state}=mock();
  const r=await run(DB,{role:'super'},'staff','POST',{
    name:'Helper',email:'helper@example.test',new_staff_id_token:'a'.repeat(220),
    permissions:[],daily_coin_limit:0
  },{verifyNewStaffToken:async()=>({uid:'firebase:sharika-voice-chat-app:other',
    email:'different@example.test'})});
  assert.equal(r.status,403);
  assert.equal(state.batches.length,0);
});

test('direct staff grant atomically updates real wallet and immutable audit once',async()=>{
  const {DB,state}=mock();
  const result=await run(DB,staffActor,'recharge-user','POST',grant);
  assert.equal(result.status,201);
  assert.equal(result.data.transaction_id,44);
  assert.equal(state.batches.length,1);
  assert.equal(state.batches[0].length,3);
  assert.match(state.batches[0][0].sql,/UPDATE sharika_users SET coins=/);
  assert.match(state.batches[0][1].sql,/INSERT INTO sharika_admin_direct_recharges/);
  assert.match(state.batches[0][2].sql,/INSERT INTO sharika_wallet_ledger/);
  assert.ok(state.batches[0][2].args.at(-1).includes(grant.request_id));
  assert.equal(JSON.stringify(state.batches).includes('password'),false);
});

test('duplicate direct credit is read-only and amount changes are rejected',async()=>{
  const saved={id:44,coins:200,reason:grant.reason,public_no:10000017,balance_after:300};
  const {DB,state}=mock({existing:saved});
  const duplicate=await run(DB,staffActor,'recharge-user','POST',grant);
  assert.equal(duplicate.status,200);
  assert.equal(duplicate.data.duplicate,true);
  assert.equal(state.batches.length,0);
  const conflict=await run(DB,staffActor,'recharge-user','POST',{...grant,coins:201});
  assert.equal(conflict.status,409);
  assert.equal(state.batches.length,0);
});

test('staff cannot recharge without permission or exceed their configured request cap',async()=>{
  const {DB,state}=mock();
  const denied=await run(DB,{...staffActor,permissions:['view_users']},
    'recharge-user','POST',grant);
  assert.equal(denied.status,403);
  const tooMany=await run(DB,{...staffActor,daily_coin_limit:100},
    'recharge-user','POST',grant);
  assert.equal(tooMany.status,409);
  assert.equal(state.batches.length,0);
});

test('special ID resolves to canonical account for admin recharge and idempotent retry',async()=>{
  const special={...grant,target_public_id:'1010',request_id:'admin-special-1010-0001'};
  const {DB,state}=mock({target:{auth_uid:'recipient-uid',public_no:10000017,
    coins:100,status:'active'}});
  const created=await run(DB,{role:'super'},'recharge-user','POST',special);
  assert.equal(created.status,201);
  assert.equal(created.data.recipient_id,'10000017');
  assert.equal(state.batches.length,1);
  assert.ok(state.queries.some(q=>q.sql.includes('WHERE s.special_id=?')&&
    q.args[0]==='1010'));
  assert.ok(state.queries.some(q=>q.sql.includes('WHERE u.public_no=?')&&
    q.args[0]===1010));
  const duplicateDB=mock({existing:{id:44,coins:200,reason:grant.reason,
    public_no:10000017,balance_after:300}});
  const retry=await run(duplicateDB.DB,{role:'super'},'recharge-user','POST',special);
  assert.equal(retry.status,200);
  assert.equal(retry.data.duplicate,true);
  assert.equal(retry.data.recipient_id,'10000017');
  assert.equal(duplicateDB.state.batches.length,0);
  const invalid=await run(DB,{role:'super'},'recharge-user','POST',
    {...special,target_public_id:'12345678901'});
  assert.equal(invalid.status,400);
});


test('direct credit refuses ambiguous Member ID versus another users Special ID',async()=>{
  const member={auth_uid:'member-a',public_no:10000017,coins:10,status:'active',
    name:'Member A',country:'BD'};
  const special={auth_uid:'member-b',public_no:10000018,coins:20,status:'active',
    name:'Member B',country:'BD',special_id:'10000017'};
  const {DB,state}=mock({memberTarget:member,specialTarget:special});
  const preview=await run(DB,staffActor,'recharge-user/recipient?id=10000017');
  assert.equal(preview.status,409);
  assert.equal(preview.data.error,'ambiguous_recipient_id');
  const grantResult=await run(DB,staffActor,'recharge-user','POST',grant);
  assert.equal(grantResult.status,409);
  assert.equal(grantResult.data.error,'ambiguous_recipient_id');
  assert.equal(state.batches.length,0);
});

test('recharge recipient preview identifies the staging wallet explicitly',async()=>{
  const {DB}=mock();
  const preview=await run(DB,staffActor,'recharge-user/recipient?id=1010');
  assert.equal(preview.data.environment,'staging');
});
