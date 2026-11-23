import test from 'node:test';
import assert from 'node:assert/strict';
import {canGrantIdentityCosmetic,handleCosmeticApp} from '../src/cosmetics.mjs';

const ROLES=['official-manager','bd-admin','vip-user','svip-user','super-admin',
 'room-admin','agency-owner','official-host','coin-seller','club-leader'];
const KINDS=['frame_style','entry_style','medal_style','name_tag_style'];
const fail=(error,status)=>({error,status});

test('all 40 role cosmetic SKUs are blocked from ordinary user purchase',async()=>{
 for(const role of ROLES)for(const kind of KINDS){
  const sku=kind+':identity-'+role;
  const result=await handleCosmeticApp({
   path:'/api/v1/cosmetics/purchase',request:{method:'POST'},
   readBody:async()=>({item_id:sku,request_id:'test_request_00000001'}),
   db:{},uid:'uid',reply:()=>{},fail,cors:{}
  });
  assert.equal(result.status,403,sku);
  assert.equal(result.error,'identity_cosmetic_admin_grant_only',sku);
 }
});

test('role verification rejects unauthorized accounts for nine role designs',async()=>{
 for(const role of ROLES.filter(x=>x!=='official-manager')){
  let query='';
  const db={prepare(sql){query=sql;return{bind(...args){return{
   async first(){return null}
  }}}}};
  const allowed=await canGrantIdentityCosmetic(db,'not-a-role',
   'medal_style:identity-'+role,Date.now());
  assert.equal(allowed,false,role);
  assert.ok(query.includes('SELECT 1 AS eligible'),role);
 }
});

test('role verification accepts audited manager or query-verified role',async()=>{
 const db={prepare(sql){return{bind(...args){return{
  async first(){return {eligible:1}}
 }}}}};
 for(const role of ROLES){
  const allowed=await canGrantIdentityCosmetic(db,'role-member',
   'entry_style:identity-'+role,Date.now());
  assert.equal(allowed,true,role);
 }
});

test('regular or NEW USER cosmetics do not accidentally require role authorization',async()=>{
 assert.equal(await canGrantIdentityCosmetic({},'uid','frame_style:new-user-welcome'),true);
 assert.equal(await canGrantIdentityCosmetic({},'uid','frame_style:royal-dragon'),true);
});
