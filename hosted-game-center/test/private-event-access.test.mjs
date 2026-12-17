import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import worker from '../src/private-index.mjs';
globalThis.crypto??=webcrypto;
const origin='https://sharika-private-center-staging.soverixnet.workers.dev';
const cookie='__Host-sh_center='+'A'.repeat(43);
const jpeg=Buffer.from([0xff,0xd8,0xff,0xd9]);
function dbFixture({moduleEnabled=true,eventEnabled=true,engineEnabled=true,
 eventCountry='GLOBAL',memberCountry='BD'}={}){
 return {prepare(sql){
  return {sql,args:[],bind(...args){this.args=args;return this;},
   async first(){
    if(sql.includes('FROM sharika_center_browser_sessions'))return {auth_uid:'firebase:test:member'};
    if(sql.includes('SELECT country FROM sharika_users'))return {country:memberCountry};
    if(sql.includes('SELECT published FROM sharika_center_publishing')){
     if(this.args[0]==='module'&&this.args[1]==='events')return {published:Number(moduleEnabled)};
     if(this.args[0]==='event'&&this.args[1]==='event:7')return {published:Number(eventEnabled)};
     if(this.args[0]==='game'&&this.args[1]==='royal-slots')return {published:1};
     return null;
    }
    if(sql.includes('SELECT status,starts_at,ends_at,country_code FROM sharika_events'))
     return {status:'published',starts_at:'2020-01-01T00:00:00.000Z',
       ends_at:'2099-01-01T00:00:00.000Z',country_code:eventCountry};
    if(sql.includes('SELECT id,starts_at,ends_at,banner_id,status,country_code FROM sharika_events'))
     return {id:7,starts_at:'2020-01-01T00:00:00.000Z',
      ends_at:'2099-01-01T00:00:00.000Z',banner_id:3,status:'published',country_code:eventCountry};
    if(sql.includes('SELECT image_base64,mime,image_bytes'))
     return {image_base64:jpeg.toString('base64'),mime:'image/jpeg',image_bytes:jpeg.length};
    if(sql.includes('SELECT enabled FROM sharika_game_catalog'))
     return {enabled:Number(engineEnabled)};
    return null;
   },
   async all(){
    if(sql.includes('SELECT p.id FROM sharika_center_publishing'))return {results:[]};
    if(sql.includes('SELECT game_slug AS id FROM sharika_game_integrations'))return {results:[{id:'star-monkey-1'},{id:'star-monkey-2'}]};
    if(sql.includes('FROM sharika_game_integrations i')&&sql.includes('JOIN sharika_center_publishing'))
     return {results:[{id:'star-monkey-1',name:'Star Monkey 1',asset:'/games/star-monkey-1/index.html'},
      {id:'star-monkey-2',name:'Star Monkey 2',asset:'/games/star-monkey-2/index.html'}]};
    return {results:[]}
   },
   async run(){return {success:true}}
  };
 }};
}
const site={ASSETS:{fetch:async()=>new Response('<html>Game</html>',{status:200,
 headers:{'content-type':'text/html; charset=utf-8'}})},GAMES_SITE:{fetch:async request=>{
 assert.equal(new URL(request.url).origin,'https://games.sharika.app');
 return new Response('<html>Recovered game</html>',{status:200,
  headers:{'content-type':'text/html; charset=utf-8',
  'content-security-policy':"default-src 'none'; img-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'none'; media-src 'self'; frame-ancestors 'self'"}});
}}};
function get(path,options={}){
 const headers=options.auth?{cookie}:{};
 return worker.fetch(new Request(origin+path,{headers}),{...site,DB:dbFixture(options)});
}
test('anonymous user cannot fetch event banner or game assets',async()=>{
 const resp=await get('/api/center/events/7/banner');
 assert.equal(resp.status,401);
 const game=await get('/games/royal-slots/index.html');
 assert.equal(game.status,401);
});
test('global Event OFF denies both published event banners and rankings',async()=>{
 for(const suffix of ['banner','ranking']){
  const res=await get('/api/center/events/7/'+suffix,{auth:true,moduleEnabled:false});
  assert.equal(res.status,404);
  assert.equal((await res.json()).error,'event_hidden');
 }
});
test('individual Event OFF denies direct banner and leaderboard URLs',async()=>{
 const res=await get('/api/center/events/7/banner',{auth:true,eventEnabled:false});
 assert.equal(res.status,404);
});
test('published event banner returns only verified JPEG from D1 behind private cookie',async()=>{
 const res=await get('/api/center/events/7/banner?v=1',{auth:true});
 assert.equal(res.status,200);
 assert.equal(res.headers.get('content-type'),'image/jpeg');
 assert.equal(res.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(Buffer.from(await res.arrayBuffer()),jpeg);
});
test('individual SVG event artwork is authenticated and hidden Event access is denied',async()=>{
 const anonymous=await get('/event-banners/event-7.svg');
 assert.equal(anonymous.status,401);
 const hidden=await get('/event-banners/event-7.svg',{auth:true,eventEnabled:false});
 assert.equal(hidden.status,404);
 const disabled=await get('/event-banners/event-7.svg',{auth:true,moduleEnabled:false});
 assert.equal(disabled.status,404);
 const ineligible=await get('/event-banners/event-7.svg',{
  auth:true,eventCountry:'BD',memberCountry:'India'});
 assert.equal(ineligible.status,404);
 const allowed=await get('/event-banners/event-7.svg',{auth:true,eventCountry:'BD'});
 assert.equal(allowed.status,200);
 assert.match(allowed.headers.get('content-type')||'',/image\/svg\+xml/);
 assert.equal(allowed.headers.get('cache-control'),'private, no-store');
 assert.match(allowed.headers.get('content-security-policy')||'',/default-src 'none'/);
 const notDefined=await get('/event-banners/event-99.svg',{auth:true});
 assert.notEqual(notDefined.headers.get('content-type'),'image/svg+xml; charset=utf-8');
});
test('authenticated catalog comes from local static catalogue, not missing remote catalog route',async()=>{
 const res=await get('/api/catalog',{auth:true});
 assert.equal(res.status,200);
 const data=await res.json();
 assert.ok(data.games.some(game=>game.id==='star-monkey-1'));
 assert.ok(data.games.some(game=>game.id==='star-monkey-2'),'D1 integration absent from legacy source catalog must be merged');
 assert.equal(data.requires_sharika_app,true);
});
test('new hosted integration entry is recognized but remains blocked while disabled',async()=>{
 const res=await get('/games/star-monkey-1/index.html',{auth:true,engineEnabled:false});
 assert.equal(res.status,403);
 assert.equal((await res.json()).error,'game_hidden');
});
test('private hosted iframe CSP names private origin and never old public origin',async()=>{
 const res=await get('/games/royal-slots/index.html',{auth:true});
 assert.equal(res.status,200);
 const csp=res.headers.get('content-security-policy');
 assert.ok(csp);
 assert.ok(csp.includes(origin));
 assert.ok(csp.includes('https://games.sharika.app'));
 assert.match(csp,/connect-src 'none'/);
 // Game screens must be allowed in their own origin's sandboxed iframe.
 assert.equal(res.headers.get('x-frame-options'),'SAMEORIGIN');
});
test('top-level private Center pages refuse external framing',async()=>{
 const res=await get('/center.html',{auth:true});
 assert.equal(res.status,200);
 assert.equal(res.headers.get('x-frame-options'),'DENY');
});
test('practice-mode browser Javascript is disabled on the private member origin',async()=>{
 const res=await get('/practice.js',{auth:true});
 assert.equal(res.status,404);
 assert.equal((await res.json()).error,'practice_disabled_in_private_center');
});
test('disabled game cannot load its direct HTML in a signed-in session',async()=>{
 const res=await get('/games/royal-slots/index.html',{auth:true,engineEnabled:false});
 assert.equal(res.status,403);
});

test('country-limited event direct banner and ranking reject users from other countries',async()=>{
 for(const suffix of ['banner','ranking']){
  const notAllowed=await get('/api/center/events/7/'+suffix,{
   auth:true,eventCountry:'BD',memberCountry:'India'});
  assert.equal(notAllowed.status,404);
  assert.equal((await notAllowed.json()).error,'event_hidden');
 }
 const allowed=await get('/api/center/events/7/banner',{
  auth:true,eventCountry:'BD',memberCountry:'Bangladesh'});
 assert.equal(allowed.status,200);
 const global=await get('/api/center/events/7/banner',{
  auth:true,eventCountry:'GLOBAL',memberCountry:'India'});
 assert.equal(global.status,200);
});
