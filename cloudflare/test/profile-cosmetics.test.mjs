import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {handleRequest} from '../src/index.mjs';

globalThis.crypto ??= webcrypto;
const project='sharika-cosmetic-test';
const pair=await crypto.subtle.generateKey({
  name:'RSASSA-PKCS1-v1_5',modulusLength:2048,
  publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'
},true,['sign','verify']);
const jwk={...(await crypto.subtle.exportKey('jwk',pair.publicKey)),
  kid:'cosmetics-test',alg:'RS256',use:'sig'};
const base64=value=>Buffer.from(typeof value==='string'?value:
  JSON.stringify(value)).toString('base64url');
async function token(){
  const now=Math.floor(Date.now()/1000);
  const head=base64({alg:'RS256',kid:'cosmetics-test',typ:'JWT'});
  const body=base64({aud:project,iss:'https://securetoken.google.com/'+project,
    sub:'member',email_verified:true,iat:now-60,auth_time:now-60,exp:now+3600});
  const signed=head+'.'+body;
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',
    pair.privateKey,new TextEncoder().encode(signed));
  return signed+'.'+Buffer.from(signature).toString('base64url');
}
function cosmeticsDb(){
  const current={auth_uid:'firebase:'+project+':member',
    public_no:10000001,name:'Member',country:'BD',birthdate:'2000-01-01',
    minor:0,status:'active',coins:42,diamonds:0,xp:0,wealth_level:1,charm_level:1,
    pic:null,cover:null,bio:'',frame_style:'',entry_style:'',medal_style:'',name_tag_style:''};
  const mutations=[];
  const db={current,mutations,prepare(sql){
    return {values:[],bind(...values){this.values=values;return this;},
      async first(){
        if(sql.startsWith('SELECT * FROM sharika_users WHERE auth_uid'))
          return {...current};
        if(sql.startsWith('SELECT * FROM sharika_users WHERE public_no') ||
           sql.startsWith('SELECT u.* FROM sharika_users u '))
          return {...current};
        return null;
      },
      async all(){return {results:[]};},
      async run(){
        assert.match(sql,/^UPDATE sharika_users SET /);
        mutations.push(sql);
        const assignment=sql.slice('UPDATE sharika_users SET '.length)
          .split(',updated_at=')[0].split(',').map(item=>item.split('=')[0]);
        assignment.forEach((key,i)=>{current[key]=this.values[i];});
        return {success:true};
      }
    };
  }};
  return db;
}
test('old equipped styles remain visible but free profile-style updates are rejected',async()=>{
  const prior=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,headers:new Headers({'cache-control':'max-age=300'}),
    json:async()=>({keys:[jwk]})});
  try{
    const db=cosmeticsDb();
    db.current.frame_style='royal-gold';
    db.current.entry_style='phoenix-queen';
    db.current.medal_style='gold';
    db.current.name_tag_style='legend';
    const headers={Authorization:'Bearer '+await token(),'Content-Type':'application/json'};
    const run=(method,path,body)=>handleRequest(new Request(
      'https://sharika.example/api/v1'+path,{
        method,headers,...(body?{body:JSON.stringify(body)}:{})
      }),{DB:db,FIREBASE_PROJECT_ID:project});
    let response=await run('GET','/me');
    assert.equal(response.status,200);
    const saved=await response.json();
    assert.equal(saved.entry_style,'phoenix-queen');
    assert.equal(saved.frame_style,'royal-gold');
    response=await run('GET','/users/10000001');
    const publicView=await response.json();
    assert.equal(publicView.medal_style,'gold');
    assert.equal(publicView.name_tag_style,'legend');
    assert.equal(publicView.coins,undefined);
    for(const value of [
      {frame_style:'vip7'},{entry_style:'phoenix'},{medal_style:'gold'},
      {name_tag_style:'legend'},{frame_style:''},
      {entry_style:'../../script.js'},{name_tag_style:'../../../admin'}
    ]){
      response=await run('PATCH','/me',value);
      assert.equal(response.status,403);
      assert.equal((await response.json()).error,'cosmetic_purchase_or_grant_required');
    }
    assert.equal(db.mutations.length,0);
    response=await run('PATCH','/me',{bio:'real profile update'});
    assert.equal(response.status,200);
    assert.equal(db.mutations.length,1);
    assert.equal(db.current.coins,42);
  }finally{globalThis.fetch=prior;}
});


test('verified profile photos follow the same public ID into room avatars and messages',()=>{
  const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  const worker=readFileSync(new URL('../src/index.mjs',import.meta.url),'utf8');
  assert.match(worker,/u\.public_no,u\.name,u\.pic,u\.wealth_level/);
  assert.match(worker,/pic: x\.pic/);
  assert.match(adapter,/function verifiedAvatarUrl\(value\)/);
  assert.match(adapter,/pic:verifiedAvatarUrl\(user\.pic\)/);
  assert.match(adapter,/paintVerifiedAvatar\(el\.querySelector\('\.face'\),seat\.pic,doc\)/);
  assert.match(adapter,/decorateRoomPeople\(frame\)/);
  assert.match(adapter,/decorateGiftRecipients\(frame\)/);
  assert.match(adapter,/roomAvatarForPublicId\(frame,item\.sender_id\)/);
  assert.match(adapter,/inboxPeople=new Map/);
  assert.match(adapter,/paintVerifiedAvatar\(avatar,person\.pic,document\)/);
  assert.match(adapter,/frameArt\(person\.frame_style\)/);
  assert.match(adapter,/medalArt\(person\.medal_style\)/);
  assert.match(adapter,/roomFrame\.render\?\.\(\)/);
});

test('room polling keeps the newest seat count and ignores responses after leaving',async()=>{
  const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  const start=adapter.indexOf('  function syncFrame(room,frame,passive=false) {');
  const end=adapter.indexOf('  function attachFrame(room) {');
  assert.ok(start>=0&&end>start,'room synchronization must be available');
  const previewStart=adapter.indexOf('  function paintRoomCoverPreview(');
  const previewEnd=adapter.indexOf('  let coverUploadBusy=',previewStart);
  const syncSource=adapter.slice(previewStart,previewEnd)+adapter.slice(start,end);
  const pending=[];
  let ownerLookups=0;
  const room={id:'10000018',owner_id:'owner-uid',seat_count:12};
  const header={rid:{},rname:{}};
  const frame={
    seats:[{empty:1}],S:{frame:'grad'},U:[],renders:[],
    $(id){return header[id];},
    render(){this.renders.push(this.seats.length);}
  };
  const state={cur:{id:room.id}};
  const iframe={contentWindow:frame};
  const sync=new Function('api','session','window','document','sfuState',
    'voiceRoomId','voiceRoom','balance','verifiedAvatarUrl','verifiedCoverUrl',
    'decorateRoomPeople','decorateRoomChat','connectVoice','playSoveraEntry',
    syncSource+';return syncFrame;')(
      (method,path)=>{
        if(path.endsWith('/members'))
          return new Promise(resolve=>pending.push(resolve));
        ownerLookups++;
        return new Promise(()=>{});
      },
      {user:{id:'owner-uid'}},state,{getElementById:()=>iframe},
      null,null,null,{coins:1,xp:2},()=>null,()=>null,
      ()=>{},()=>{},async()=>{},()=>{}
    );
  const older=sync(room,frame);
  const newer=sync(room,frame);
  assert.equal(pending.length,1,'do not overlap native API calls on weak links');
  pending[0]({seat_count:12,members:[],locked_seats:[],room_name:'Actual room',
    room_display_id:'10000001'});
  await older;
  assert.equal(ownerLookups,0);
  assert.equal(header.rid.textContent,'10000001');
  assert.equal(header.rname.textContent,'Actual room');
  await new Promise(setImmediate);
  assert.equal(pending.length,2,'a change requested during the poll gets a fresh snapshot');
  pending[1]({seat_count:4,members:[],locked_seats:[]});
  await newer;
  assert.equal(room.seat_count,4,'the queued newer snapshot wins');
  assert.deepEqual(frame.renders,[13,5]);
  assert.equal(ownerLookups,0,'the in-room header never looks up a user by room key');
  const leaving=sync(room,frame);
  state.cur={id:'10000002'};
  pending[2]({seat_count:17,members:[],locked_seats:[]});
  await leaving;
  assert.equal(room.seat_count,4,'completed request cannot edit an exited room');
  assert.deepEqual(frame.renders,[13,5]);
});

test('cosmetics and profile uploads do not accumulate effects or cross accounts',()=>{
  const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  assert.match(adapter,/querySelectorAll\('\.sh-sovera-frame,\.sh-sovera-seat-medal'\)/);
  assert.match(adapter,/avatar\.classList\.toggle\('sh-has-sovera-frame',framed\)/);
  assert.match(adapter,/const ornament=frameTag\(seat\.frame_style,true\)/);
  assert.match(adapter,/const accountId=session\.user\.id/);
  assert.match(adapter,/saved\?\.public_id!==publicId/);
  assert.match(adapter,/const previousPic=verifiedAvatarUrl\(profile\.pic\)/);
  assert.match(adapter,/const checked=await api\('GET','\/me'\)\.catch/);
  assert.match(adapter,/Photo saved; local redraw deferred/);
  assert.match(adapter,/sharika-profile-save-status/);
  const worker=readFileSync(new URL('../src/index.mjs',import.meta.url),'utf8');
  assert.match(worker,/const writes=await env\.DB\.batch\(\[/);
  assert.match(adapter,/document\.getElementById\('rf'\)\?\.contentWindow!==frame/);
});

test('room creation and seat settings queue a fresh list without repainting stale rooms',async()=>{
  const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  const start=adapter.indexOf('  let roomsRequestNo=0;');
  const end=adapter.indexOf('  // Android\'s system picker',start);
  assert.ok(start>=0&&end>start);
  const pending=[];
  const view={
    CFG:{rooms:[]},A:{myRoom:null},renders:0,
    renderRooms(){this.renders++;}
  };
  const reloadRooms=new Function('api','session','window','COLORS','toast','errText',
    adapter.slice(start,end)+';return reloadRooms;')(
      ()=>new Promise(resolve=>pending.push(resolve)),
      {user:{id:'owner-uid'}},view,['#000,#fff'],()=>{},String
    );
  const previous=reloadRooms(true);
  const saved=reloadRooms();
  assert.equal(pending.length,1,'slow background requests must coalesce with the room list');
  const room=seat_count=>({
    id:'10000001',owner_id:'owner-uid',name:'My room',seat_count,
    online_count:1,theme:'mid'
  });
  // An outdated response that arrives after a room edit cannot re-render
  // the old seat count, even briefly, before the fresh response is fetched.
  pending[0]({rooms:[room(12)]});
  await previous;
  assert.equal(view.renders,0,'an explicit save invalidates the old snapshot');
  await Promise.resolve();
  assert.equal(pending.length,2,'one fresh server lookup is queued after a save');
  pending[1]({rooms:[room(4)]});
  await saved;
  assert.equal(view.A.myRoom.seat_count,4);
  assert.equal(view.renders,1,'only the fresh post-save response redraws room cards');
});

test('Android startup hides legacy demo screens until Firebase session restoration',()=>{
  const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  const start=adapter.indexOf('  function startVerifiedStartup(){');
  const end=adapter.indexOf('  const ACCOUNT_KEY',start);
  assert.ok(start>0&&end>start);
  const classes=new Set();
  const root={classList:{
    add(value){classes.add(value);},
    remove(value){classes.delete(value);}
  }};
  const inserted=[];
  const stageDocument={
    head:{appendChild(item){inserted.push(item);}},
    createElement(){return {id:'',textContent:''};},
    getElementById(id){return id==='app'?root:null;}
  };
  const originalPodium=()=>{throw new Error('legacy demo top 3 must not appear');};
  const stageWindow={showWeekly:originalPodium};
  const finish=new Function('document','window','session',
    adapter.slice(start,end)+';return finishVerifiedStartup;')(
      stageDocument,stageWindow,null
    );
  assert.ok(classes.has('sharika-startup-verifying'));
  assert.equal(inserted.length,1);
  assert.match(inserted[0].textContent,/\.views/);
  assert.match(inserted[0].textContent,/\.auth/);
  assert.match(inserted[0].textContent,/\.nav/);
  let finishedSplash=false;
  stageWindow.showWeekly(()=>{finishedSplash=true;});
  assert.equal(finishedSplash,true,'original splash must still finish');
  assert.notEqual(stageWindow.showWeekly,originalPodium);
  assert.match(adapter,/\}finally\{[\s\S]*?finishVerifiedStartup\(\)/);
  finish();
  assert.ok(!classes.has('sharika-startup-verifying'));
});

test('room user and room reports go to authenticated Support Inbox, not demo state',()=>{
  const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  assert.match(adapter,/function openVerifiedReport\(kind,targetId,targetName\)/);
  assert.match(adapter,/openVerifiedReport\('user',verifiedId/);
  assert.match(adapter,/openVerifiedReport\('room',room\.id,room\.name\)/);
  assert.match(adapter,/api\('POST','\/support\/messages',\{/);
  assert.match(adapter,/request_id:'report:'/);
  assert.match(adapter,/Report sent to verified support/);
});

test('avatar slots clear stale photos when the next verified user has no uploaded image',()=>{
  const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  const start=adapter.indexOf('  function paintVerifiedAvatar(node,value,doc){');
  const end=adapter.indexOf('  function roomAvatarForPublicId(frame,id){',start);
  assert.ok(start>0&&end>start,'verified avatar painter exists');
  const paint=new Function('verifiedAvatarUrl',
    adapter.slice(start,end)+';return paintVerifiedAvatar;')(
      value=>value==='trusted-photo'?'trusted-photo':null
    );
  let removed=0;
  const oldImage={dataset:{source:'previous-user-photo'},remove(){removed++;}};
  const slot={querySelector(){return oldImage;}};
  assert.equal(paint(slot,null,{}),false);
  assert.equal(removed,1,'a seat assigned to a user without a photo cannot display the prior occupant');
});

test('confirmed gift, seller transfer and exchange do not turn into false failures when wallet refresh fails',async()=>{
  const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  const start=adapter.indexOf('  async function refreshWalletAfterConfirmedTransaction(');
  const end=adapter.indexOf('  let roomsRequestNo=0;',start);
  assert.ok(start>0&&end>start,'post-commit wallet recovery helper exists');
  const balance={coins:0,dia:0,xp:0};
  let refreshed=0,saved=null;
  const helper=new Function('reloadWallet','session','balance','localStorage',
    'window','errText','console',adapter.slice(start,end)+
    ';return refreshWalletAfterConfirmedTransaction;')(
      async()=>{throw Error('temporary wallet outage');},
      {user:{id:'verified-user'}},balance,
      {setItem(key,value){saved={key,value};}},
      {refresh(){refreshed++;}},String,{warn(){}}
    );
  assert.equal(await helper({coins:725,diamonds:8}),false);
  assert.deepEqual(balance,{coins:725,dia:8,xp:0});
  assert.equal(refreshed,1);
  assert.equal(saved.key,'vr_state_v2');
  assert.equal(JSON.parse(saved.value).coins,725);
  assert.match(adapter,/pendingGiftRequest\?\.fingerprint===fingerprint/);
  assert.match(adapter,/pendingSellerTransfer\?\.fingerprint===fingerprint/);
  assert.match(adapter,/pendingExchangeRequest\?\.diamonds===selectedDiamonds/);
  assert.match(adapter,/giftCommitted=true/);
  assert.match(adapter,/pendingGiftRequest=null/);
  assert.match(adapter,/pendingGiftRequest\?\.fingerprint===fingerprint/);
  assert.match(adapter,/transferCommitted=true;pendingSellerTransfer=null/);
  assert.match(adapter,/actionConfirmed=true;pendingExchangeRequest=null/);
  assert.doesNotMatch(adapter,/Gift not sent: /);
});

 test('admin-granted appearance and Special IDs refresh visibly and photo frames do not clip',()=>{
   const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
   const cosmetics=readFileSync(new URL('../src/cosmetics.mjs',import.meta.url),'utf8');
   assert.match(cosmetics,/INSERT INTO sharika_cosmetic_equipped\(auth_uid,kind,item_id\)/);
   assert.match(cosmetics,/existing\?'cosmetic_grant_re_equip':'cosmetic_grant'/);
   assert.match(adapter,/function refreshVerifiedAppearance\(\)/);
   assert.match(adapter,/['\"]special_id['\"]/);
   assert.doesNotMatch(adapter,/plaque\.textContent='Neon Special ID/);
   assert.match(adapter,/sh-neon-single-id/);
   assert.match(adapter,/\.sh-neon-public-id/);
   assert.match(adapter,/node\.style\.overflow='visible'/);
   assert.match(adapter,/object-fit:cover;object-position:center;border-radius:50%/);
   assert.match(adapter,/#pfc \.pfh \.pav3\{background-size:cover/);
 });
