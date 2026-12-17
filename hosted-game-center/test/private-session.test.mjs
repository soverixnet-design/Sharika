import test from 'node:test';
import assert from 'node:assert/strict';
import privateCenter from '../src/private-index.mjs';

const origin='https://center.example';
const ticket='T'.repeat(43);
function dbFor({redeemed=true}={}){
 const calls=[];
 return {calls,prepare(sql){return {args:[],bind(...args){this.args=args;return this;},
  async first(){
   calls.push({kind:'first',sql,args:this.args});
   if(sql.includes('UPDATE sharika_center_launch_tickets'))return redeemed?{auth_uid:'firebase:member-1'}:null;
   return null;
  },
  async run(){calls.push({kind:'run',sql,args:this.args});return {success:true};}
 };}};
}
function request(path,method='POST',body={},headers={}){
 return new Request(origin+path,{method,headers:{origin,'content-type':'application/json',...headers},
  body:method==='GET'?undefined:JSON.stringify(body)});
}

test('redeems the private center ticket over POST and returns only an HttpOnly browser cookie',async()=>{
 const DB=dbFor();
 const response=await privateCenter.fetch(request('/session/redeem','POST',{ticket}),{DB});
 assert.equal(response.status,201);
 assert.deepEqual(await response.json(),{ok:true});
 const cookie=response.headers.get('set-cookie');
 assert.match(cookie,/^__Host-sh_center=/);
 assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=Lax/);
 assert.equal(cookie.includes(ticket),false);
 assert.equal(DB.calls.filter(x=>x.kind==='run').length,1);
 assert.equal(DB.calls.find(x=>x.kind==='run').args[1],'firebase:member-1');
});

test('rejects foreign origins before consuming a private center ticket',async()=>{
 const DB=dbFor();
 const response=await privateCenter.fetch(request('/session/redeem','POST',{ticket},{origin:'https://evil.example'}),{DB});
 assert.equal(response.status,403);
 assert.equal(DB.calls.length,0);
});

test('rejects expired or replayed private center tickets without setting a cookie',async()=>{
 const DB=dbFor({redeemed:false});
 const response=await privateCenter.fetch(request('/session/redeem','POST',{ticket}),{DB});
 assert.equal(response.status,401);
 assert.equal(response.headers.get('set-cookie'),null);
 assert.equal(DB.calls.filter(x=>x.kind==='run').length,0);
});

test('accepts only the one-field ticket payload',async()=>{
 const DB=dbFor();
 const response=await privateCenter.fetch(request('/session/redeem','POST',{ticket,auth_uid:'attacker'}),{DB});
 assert.equal(response.status,400);
 assert.equal(DB.calls.length,0);
});
