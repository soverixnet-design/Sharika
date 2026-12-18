import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { verifyFirebaseToken } from '../src/auth.mjs';
import { handleRequest, publicId, ageFromDate } from '../src/index.mjs';

globalThis.crypto ??= webcrypto;
const project = 'sharika-preview-1234';
const jwkUrl = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
function encode(value) {
  const bytes = value instanceof Uint8Array ? Buffer.from(value) : (typeof value === 'string' ? Buffer.from(value) : Buffer.from(JSON.stringify(value)));
  return bytes.toString('base64url');
}
const pair = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const publicKey = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'test-key-01', alg: 'RS256', use: 'sig' };
const certFetch = async url => {
  assert.equal(url, jwkUrl);
  return { ok: true, headers: new Headers({ 'cache-control': 'max-age=300' }),
    json: async () => ({ keys: [publicKey] }) };
};
async function token(changes = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'RS256', kid: 'test-key-01', typ: 'JWT' });
  const body = encode({
    aud: project, iss: 'https://securetoken.google.com/' + project,
    sub: 'secure-user', exp: now + 3600, iat: now - 60,
    auth_time: now - 60, email_verified: true, ...changes
  });
  const content = header + '.' + body;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(content));
  return content + '.' + encode(new Uint8Array(sig));
}
function fakeDb() {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const self = {
        sql, values: [],
        bind(...vals) { this.values = vals; return this; },
        async first() {
          calls.push(['first', sql, this.values]);
          if (sql.includes('SELECT 1')) return { ok: 1 };
          return null;
        },
        async all() { calls.push(['all', sql, this.values]); return { results: [] }; },
        async run() { calls.push(['run', sql, this.values]); return { success: true }; },
      };
      return self;
    },
    async batch(stmts) {
      if (stmts.every(stmt => /^SELECT\b/i.test(stmt.sql.trim()))) {
        calls.push(['readBatch', stmts]);
        return Promise.all(stmts.map(async stmt => {
          const result = await stmt.all();
          if (result.results.length) return result;
          const row = await stmt.first();
          return {results: row ? [row] : []};
        }));
      }
      calls.push(['batch', stmts]);
      return stmts.map(() => ({success: true}));
    }
  };
  return db;
}

test('profile identifiers are 8 digits; age validates real dates', () => {
  assert.equal(publicId(10000001), '10000001');
  assert.equal(ageFromDate('2020-02-30'), null);
  assert.equal(ageFromDate('2040-01-01'), null);
  assert.equal(ageFromDate('2000-01-01') > 13, true);
});
test('requires a cryptographically valid Firebase ID token', async () => {
  const jwt = await token();
  assert.equal((await verifyFirebaseToken('Bearer ' + jwt, project, certFetch))?.uid,
    'firebase:' + project + ':secure-user');
  assert.equal(await verifyFirebaseToken('Bearer ' + await token({ aud: 'wrong-project' }), project, certFetch), null);
  assert.equal(await verifyFirebaseToken('Bearer ' + await token({ exp: 1 }), project, certFetch), null);
  assert.equal(await verifyFirebaseToken('Bearer broken', project, certFetch), null);
  const sigPart = jwt.split('.')[2];
  const damaged = jwt.slice(0, -sigPart.length) + (sigPart[0] === 'A' ? 'B' : 'A') + sigPart.slice(1);
  assert.equal(await verifyFirebaseToken('Bearer ' + damaged, project, certFetch), null);
});
test('unknown HTTP origin is denied before credentials', async () => {
  const response = await handleRequest(new Request('https://example.test/health', { headers: { Origin: 'https://untrusted.example' } }),
    { DB: fakeDb(), FIREBASE_PROJECT_ID: project, ALLOWED_ORIGINS: 'https://sharika.example' });
  assert.equal(response.status, 403);
});
test('health checks database and never requires the user token', async () => {
  const response = await handleRequest(new Request('https://example.test/health'),
    { DB: fakeDb(), FIREBASE_PROJECT_ID: project });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).environment, 'staging');
});
test('staging health reports D1 availability without opening protected APIs', async () => {
  const db = fakeDb();
  const response = await handleRequest(new Request('https://example.test/health'), { DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).auth_configured, false);
  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0][1], /SELECT 1/);
});
test('fails closed with no identity configuration', async () => {
  const response = await handleRequest(new Request('https://example.test/api/v1/me'), { DB: fakeDb() });
  assert.equal(response.status, 503);
});
test('private wallet rejects anonymous requests before D1 reads', async () => {
  const db = fakeDb();
  const response = await handleRequest(new Request('https://example.test/api/v1/wallet'),
    { DB: db, FIREBASE_PROJECT_ID: project });
  assert.equal(response.status, 401);
  assert.equal(db.calls.length, 0);
});
test('unverified Firebase passwords stay blocked outside the isolated Play Worker', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = certFetch;
  try {
    const db = fakeDb();
    const response = await handleRequest(new Request('https://example.test/api/v1/me', {
      headers: { Authorization: 'Bearer ' + await token({ email_verified: false }) }
    }), { DB: db, FIREBASE_PROJECT_ID: project });
    assert.equal(response.status, 401);
    assert.equal(db.calls.length, 0);
  } finally { globalThis.fetch = originalFetch; }
});
test('isolated virtual Play profile can start with a signed unverified Firebase identity', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = certFetch;
  try {
    const db = fakeDb();
    const response = await handleRequest(new Request('https://example.test/api/v1/me', {
      headers: { Authorization: 'Bearer ' + await token({ email_verified: false }) }
    }), {
      DB: db, FIREBASE_PROJECT_ID: project,
      SHARIKA_PLAY_VIRTUAL_ONLY: 'true',
      SHARIKA_PLAY_ISOLATED_DATA: 'true',
      SHARIKA_COINS_CASH_REDEEMABLE: 'false'
    });
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, 'profile_not_found');
    assert.ok(db.calls.length > 0);
  } finally { globalThis.fetch = originalFetch; }
});
test('incomplete Play isolation never enables unverified sign-in', async () => {
  const db = fakeDb();
  const response = await handleRequest(new Request('https://example.test/api/v1/me'), {
    DB: db, FIREBASE_PROJECT_ID: project,
    SHARIKA_PLAY_VIRTUAL_ONLY: 'true',
    SHARIKA_PLAY_ISOLATED_DATA: 'false',
    SHARIKA_COINS_CASH_REDEEMABLE: 'false'
  });
  assert.equal(response.status, 503);
  assert.equal(db.calls.length, 0);
});
test('verified but unregistered users cannot read someone else wallet', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = certFetch;
  try {
    const db = fakeDb();
    const response = await handleRequest(new Request('https://example.test/api/v1/wallet', {
      headers: { Authorization: 'Bearer ' + await token() }
    }), { DB: db, FIREBASE_PROJECT_ID: project });
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, 'profile_not_found');
  } finally { globalThis.fetch = originalFetch; }
});
test('room discovery returns each verified room owner account country for its flag',async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),prior=db.prepare.bind(db),queries=[];
    let countrySortBindings=null;
    db.prepare=sql=>{
      queries.push(sql);
      const stmt=prior(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',country:'BD'});
      if(sql.includes('FROM sharika_rooms r')){
        const bind=stmt.bind.bind(stmt);
        stmt.bind=(...values)=>{countrySortBindings=values;return bind(...values);};
        stmt.all=async()=>({results:[{
          id:'10000001',name:'Dhaka Room',owner_id:'firebase:owner',
          owner_country:'BD',created_at:'2026-01-01',cover_version:null
        }]});
      }
      return stmt;
    };
    const result=await handleRequest(new Request('https://example.test/api/v1/rooms',{
      headers:{Authorization:'Bearer '+await token()}
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(result.status,200);
    assert.equal((await result.json()).rooms[0].owner_country,'BD');
    assert.ok(queries.some(sql=>sql.includes('LEFT JOIN sharika_users u ON u.auth_uid=r.owner_id')));
    assert.ok(queries.some(sql=>sql.includes('CASE WHEN UPPER(TRIM(u.country))=? THEN 0 ELSE 1 END')));
    assert.deepEqual(countrySortBindings,['BD']);
  }finally{globalThis.fetch=originalFetch;}
});
test('unimplemented money-changing endpoints fail closed', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = certFetch;
  try {
    // Give the verified actor a real active profile; no money mutation should run.
    const db = fakeDb();
    const original = db.prepare.bind(db);
    db.prepare = sql => {
      const stmt = original(sql);
      if (sql.includes('FROM sharika_users WHERE auth_uid')) stmt.first = async () => ({ status:'active', coins:2000, diamonds:0, xp:0 });
      return stmt;
    };
    const response = await handleRequest(new Request('https://example.test/api/v1/exchange', {
      method: 'POST', headers: { Authorization: 'Bearer ' + await token() }, body: JSON.stringify({ diamonds: 500 })
    }), { DB: db, FIREBASE_PROJECT_ID: project });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).error, 'migration_pending');
  } finally { globalThis.fetch = originalFetch; }
});

test('verified active users receive only the enabled D1 gift catalog',async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const db=fakeDb(), old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active'});
      if(sql.includes('FROM sharika_gifts WHERE active=1'))
        stmt.all=async()=>({results:[{id:1,name:'Rose',emoji:'🌹',tab:0,price_coins:5}]});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/gifts',{
      headers:{Authorization:'Bearer '+await token()}
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,200);
    assert.equal((await res.json()).gifts[0].name,'Rose');
  }finally{globalThis.fetch=originalFetch;}
});

test('only the verified room owner can save room settings in D1',async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const owner='firebase:'+project+':secure-user';
    const buildDb=(roomOwner,canUpdate=true)=>{
      const db=fakeDb(),old=db.prepare.bind(db);
      db.prepare=sql=>{
        const stmt=old(sql);
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          stmt.first=async()=>({status:'active'});
        if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
          stmt.first=async()=>({id:'10000001',owner_id:roomOwner,name:'My Room',seat_count:12});
        if(sql.startsWith('UPDATE sharika_rooms SET name='))
          stmt.run=async()=>({meta:{changes:canUpdate?1:0}});
        return stmt;
      };
      return db;
    };
    const request=async()=>new Request('https://example.test/api/v1/rooms/10000001',{
      method:'PATCH',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({name:'Fresh Room',seat_count:10})
    });
    const allowed=await handleRequest(await request(),{DB:buildDb(owner),FIREBASE_PROJECT_ID:project});
    assert.equal(allowed.status,200);
    const denied=await handleRequest(await request(),{DB:buildDb('other-owner'),FIREBASE_PROJECT_ID:project});
    assert.equal(denied.status,403);
    const occupied=await handleRequest(await request(),{DB:buildDb(owner,false),FIREBASE_PROJECT_ID:project});
    assert.equal(occupied.status,409);
    const changedTheme=await handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001',{
        method:'PATCH',headers:{Authorization:'Bearer '+await token()},
        body:JSON.stringify({name:'Fresh Room',seat_count:10,theme:'ocean'})
      }),{DB:buildDb(owner),FIREBASE_PROJECT_ID:project});
    assert.equal(changedTheme.status,200);
    const invalidTheme=await handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001',{
        method:'PATCH',headers:{Authorization:'Bearer '+await token()},
        body:JSON.stringify({name:'Fresh Room',seat_count:10,theme:'../../unsafe'})
      }),{DB:buildDb(owner),FIREBASE_PROJECT_ID:project});
    assert.equal(invalidTheme.status,400);
    const frameSaved=await handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001',{
        method:'PATCH',headers:{Authorization:'Bearer '+await token()},
        body:JSON.stringify({seat_frame_style:'neon'})
      }),{DB:buildDb(owner),FIREBASE_PROJECT_ID:project});
    assert.equal(frameSaved.status,200);
    const invalidFrame=await handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001',{
        method:'PATCH',headers:{Authorization:'Bearer '+await token()},
        body:JSON.stringify({seat_frame_style:'../../wrong'})
      }),{DB:buildDb(owner),FIREBASE_PROJECT_ID:project});
    assert.equal(invalidFrame.status,400);
  }finally{globalThis.fetch=originalFetch;}
});

// Run the Worker’s purchase and wallpaper batches with SQLite transaction semantics.
function useThemeWriteDatabase(db, owner) {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of ['0001_initial.sql', '0120_room_theme_purchases.sql']) {
    sqlite.exec(readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8'));
  }
  sqlite.prepare("INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins) VALUES(10000001,?,'Owner','1990-01-01',0,150000)").run(owner);
  sqlite.prepare("INSERT INTO sharika_rooms(id,owner_id,name) VALUES('10000001',?,'Room')").run(owner);
  sqlite.exec("CREATE TABLE sharika_room_theme_images(room_id TEXT PRIMARY KEY,mime TEXT,image_base64 TEXT,image_bytes INTEGER,version INTEGER DEFAULT 1,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)");
  const readBatch = db.batch.bind(db);
  db.batch = async statements => {
    if (statements.every(stmt => /^SELECT/i.test(stmt.sql.trim()))) return readBatch(statements);
    sqlite.exec('BEGIN');
    try {
      const results = statements.map(stmt => ({meta:sqlite.prepare(stmt.sql).run(...stmt.values)}));
      sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  };
  return sqlite;
}

test('room themes and gallery backgrounds reach guests through shared room snapshots',async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const owner='firebase:'+project+':secure-user';
    const db=fakeDb(),originalPrepare=db.prepare.bind(db);
    const sqlite=useThemeWriteDatabase(db,owner);
    let theme='mid',coverVersion=0,wallpaperVersion=0;
    db.prepare=sql=>{
      const stmt=originalPrepare(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active'});
      if(sql.startsWith('SELECT 1 FROM sharika_theme_purchases'))
        stmt.first=async()=>sqlite.prepare(sql).get(...stmt.values);
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({
          id:'10000001',owner_id:owner,name:'Shared Room',
          theme:sqlite.prepare('SELECT theme FROM sharika_rooms').get().theme,seat_count:12,seat_frame_style:'grad'
        });
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
        stmt.first=async()=>({room_id:'10000001',user_id:stmt.values[1],role:'member'});
      if(sql.startsWith('SELECT version FROM sharika_room_covers'))
        stmt.first=async()=>coverVersion?{version:coverVersion}:null;
      if(sql.startsWith('SELECT version FROM sharika_room_theme_images'))
        stmt.first=async()=>wallpaperVersion?{version:wallpaperVersion}:null;
      if(sql.startsWith('SELECT active,image_bytes FROM sharika_room_theme_catalog'))
        stmt.first=async()=>({active:1,image_bytes:120000});
      if(sql.startsWith('SELECT image_bytes,image_version FROM sharika_room_theme_catalog'))
        stmt.first=async()=>({image_bytes:120000,image_version:2});
      if(sql.startsWith('UPDATE sharika_rooms SET'))
        stmt.run=async()=>{theme=stmt.values[2];sqlite.prepare('UPDATE sharika_rooms SET theme=?').run(theme);return {meta:{changes:1}};};
      return stmt;
    };
    const env={DB:db,FIREBASE_PROJECT_ID:project,
      VOICE_ROOMS:{getByName:()=>({presenceTouch:async()=>true,presenceRoomMembers:async()=>[],lockedSeats:async()=>[],dropSeatLocksAbove:async()=>{},
        roomPolicyRead:async()=>({chat_mode:'anyone',mic_mode:'anyone',super_mic:true})})}};
    const ownerToken=await token();
    const guestToken=await token({sub:'room-guest'});
    const patch=(jwt,value,confirm_price)=>handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001',{
        method:'PATCH',headers:{Authorization:'Bearer '+jwt},
        body:JSON.stringify({theme:value,confirm_price})
      }),env);
    const read=jwt=>handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001/members',{
        headers:{Authorization:'Bearer '+jwt}
      }),env);
    assert.equal((await patch(guestToken,'photo')).status,403);
    assert.equal((await patch(ownerToken,'photo')).status,409);
    assert.equal(theme,'mid');
    const noCover=await (await read(guestToken)).json();
    assert.equal(noCover.cover_url,null);
    coverVersion=9;
    // A card-cover upload must never silently become a full-room wallpaper.
    assert.equal((await patch(ownerToken,'photo')).status,409);
    assert.equal(theme,'mid');
    const coveredPalette=await (await read(guestToken)).json();
    assert.equal(coveredPalette.cover_url,
      'https://example.test/api/v1/rooms/10000001/cover?v=9');
    assert.equal(coveredPalette.theme_background_url,null);
    wallpaperVersion=3;
    assert.equal((await patch(ownerToken,'photo')).status,200);
    const shared=await read(guestToken);
    assert.equal(shared.status,200);
    const body=await shared.json();
    assert.equal(body.theme,'photo');
    assert.equal(body.cover_url,
      'https://example.test/api/v1/rooms/10000001/cover?v=9');
    assert.equal(body.theme_background_url,
      'https://example.test/api/v1/rooms/10000001/theme-image?v=3');
    // Old rooms without a separate wallpaper can still show their legacy
    // cover until the owner selects a new HD background.
    wallpaperVersion=0;
    const hdShared=await (await read(guestToken)).json();
    assert.equal(hdShared.theme_background_url,
      'https://example.test/api/v1/rooms/10000001/cover?v=9');
    assert.equal((await patch(ownerToken,'ocean')).status,200);
    const palette=await (await read(guestToken)).json();
    assert.equal(palette.theme,'ocean');
    assert.equal(palette.theme_background_url,null);
    coverVersion=10;
    const refreshed=await (await read(guestToken)).json();
    assert.equal(refreshed.cover_url,
      'https://example.test/api/v1/rooms/10000001/cover?v=10');
    assert.equal(refreshed.theme_background_url,null);
    assert.equal((await patch(ownerToken,'catalog:7')).status,409);
    assert.equal((await patch(ownerToken,'catalog:7',15000)).status,200);
    assert.equal(sqlite.prepare('SELECT coins FROM sharika_users').get().coins,135000);
    const official=await (await read(guestToken)).json();
    assert.equal(official.theme,'catalog:7');
    assert.equal(official.theme_background_url,
      'https://example.test/api/v1/room-themes/7/image?v=2');
  }finally{globalThis.fetch=originalFetch;}
});

test('support history requires Firebase authentication and scopes reads to the signer',async()=>{
  const anon=await handleRequest(new Request('https://example.test/api/v1/support/messages'),{
    DB:fakeDb(),FIREBASE_PROJECT_ID:project
  });
  assert.equal(anon.status,401);
  const prior=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),orig=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=orig(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active'});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/support/messages',{
      headers:{Authorization:'Bearer '+await token()}
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,200);
    assert.deepEqual((await res.json()).messages,[]);
    const call=db.calls.find(c=>c[0]==='all' && c[1].includes('FROM sharika_support_messages'));
    assert.equal(call[2][0],'firebase:'+project+':secure-user');
  }finally{globalThis.fetch=prior;}
});

test('anonymous users cannot list follows or read private conversations',async()=>{
  for(const route of ['/api/v1/follows','/api/v1/messages','/api/v1/messages/10000003']){
    const response=await handleRequest(new Request('https://example.test'+route),{
      DB:fakeDb(),FIREBASE_PROJECT_ID:project
    });
    assert.equal(response.status,401,route);
  }
});

test('only the authenticated user can list their real following and followers',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))stmt.first=async()=>({status:'active'});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/follows',{
      headers:{Authorization:'Bearer '+await token()}
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,200);
    assert.deepEqual((await res.json()).following,[]);
    const queries=db.calls.filter(c=>c[0]==='all' && c[1].includes('sharika_follows'));
    assert.equal(queries.length,2);
    for(const q of queries)assert.equal(q[2].at(-1),'firebase:'+project+':secure-user');
  }finally{globalThis.fetch=prior;}
});

test('follower lists present active Special ID but retain verified account routing',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active'});
      if(sql.includes('FROM sharika_follows f'))stmt.all=async()=>({results:[
        {public_no:10000003,name:'VIP Friend',pic:null,special_id:'777777'}
      ]});
      return stmt;
    };
    const response=await handleRequest(new Request('https://example.test/api/v1/follows',{
      headers:{Authorization:'Bearer '+await token()}
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(response.status,200);
    const result=await response.json();
    for(const kind of ['followers','following']){
      assert.equal(result[kind][0].public_id,'10000003');
      assert.equal(result[kind][0].display_id,'777777');
    }
  }finally{globalThis.fetch=prior;}
});

test('special alias follow and private message resolve to one real verified account',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active'});
      if(sql.includes('LEFT JOIN sharika_special_ids'))
        stmt.first=async()=>({auth_uid:'friend_uid',public_no:10000003,
          name:'VIP Friend',status:'active',special_id:'777777'});
      return stmt;
    };
    const credentials={Authorization:'Bearer '+await token()};
    for(const route of ['/api/v1/users/777777/follow','/api/v1/messages/777777']){
      const response=await handleRequest(new Request('https://example.test'+route,{
        headers:credentials
      }),{DB:db,FIREBASE_PROJECT_ID:project});
      assert.equal(response.status,200,route);
      const data=await response.json();
      assert.equal(data.public_id||data.user?.public_id,'10000003');
      if(route.startsWith('/api/v1/messages'))assert.equal(data.user.display_id,'777777');
    }
  }finally{globalThis.fetch=prior;}
});

test('direct messages reject unilateral follows before storing anything',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))stmt.first=async()=>({status:'active'});
      if(sql.includes('FROM sharika_users WHERE public_no')||
         sql.includes('FROM sharika_users u LEFT JOIN sharika_special_ids'))stmt.first=async()=>({
        auth_uid:'firebase:'+project+':recipient',public_no:10000003,
        name:'Recipient',status:'active'
      });
      if(sql.includes('SELECT follower_uid FROM sharika_follows'))stmt.all=async()=>({
        results:[{follower_uid:'firebase:'+project+':secure-user'}]
      });
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/messages/10000003',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({body:'hello',request_id:'verified_message_12345'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,403);
    assert.equal((await res.json()).error,'mutual_follow_required');
    assert.equal(db.calls.filter(c=>c[0]==='run' && c[1].includes('sharika_private_messages')).length,0);
  }finally{globalThis.fetch=prior;}
});

test('private chat blocks both senders, preserves history and handles a concurrent block',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  const sqlite=new DatabaseSync(':memory:');
  try{
    for(const file of ['0001_initial.sql','0003_private_messages.sql','0032_special_ids.sql',
      '0033_notifications.sql','0091_private_message_blocks.sql']){
      sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
    }
    const alice='firebase:'+project+':secure-user';
    const bob='firebase:'+project+':recipient';
    const addUser=sqlite.prepare("INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor) VALUES(?,?,?,'1990-01-01',0)");
    addUser.run(10000001,alice,'Alice');
    addUser.run(10000002,bob,'Bob');
    const follow=sqlite.prepare('INSERT INTO sharika_follows(follower_uid,followed_uid) VALUES(?,?)');
    follow.run(alice,bob);follow.run(bob,alice);
    const block=sqlite.prepare('INSERT INTO sharika_private_message_blocks(blocker_uid,blocked_uid) VALUES(?,?)');
    let race=false;
    const DB={prepare(sql){
      return {bind(...args){
        const stmt=sqlite.prepare(sql);
        return {
          first:async()=>stmt.get(...args),
          all:async()=>({results:stmt.all(...args)}),
          run:async()=>{
            if(race&&sql.startsWith('INSERT OR IGNORE INTO sharika_private_messages')){
              race=false;
              block.run(bob,alice);
            }
            return {meta:{changes:stmt.run(...args).changes}};
          }
        };
      }};
    }};
    const auth=await Promise.all([token(),token({sub:'recipient'})]);
    const request=(actor,target,method='GET',action='',body)=>handleRequest(
      new Request('https://example.test/api/v1/messages/'+target+action,{
        method,headers:{Authorization:'Bearer '+auth[actor]},
        body:body?JSON.stringify(body):undefined
      }),{DB,FIREBASE_PROJECT_ID:project});
    const send=(actor,id)=>request(actor,actor===0?'10000002':'10000001','POST','',
      {body:'QA message',request_id:'qa_private_message_'+id});
    assert.equal((await send(0,'first')).status,201);
    assert.equal((await send(0,'first')).status,200);
    for(let retry=0;retry<2;retry++)
      assert.deepEqual(await (await request(0,'10000002','PUT','/block')).json(),{blocked_by_me:true});
    const mine=await (await request(0,'10000002')).json();
    assert.equal(mine.blocked_by_me,true);
    assert.equal(mine.can_message,false);
    assert.equal(mine.messages.length,1);
    const other=await (await request(1,'10000001')).json();
    assert.equal(other.blocked_by_me,false);
    assert.equal(other.can_message,false);
    for(const [actor,id] of [[0,'outbound'],[1,'inbound']]){
      const result=await send(actor,id);
      assert.equal(result.status,403);
      assert.equal((await result.json()).error,'private_message_unavailable');
    }
    await request(1,'10000001','PUT','/block');
    await request(0,'10000002','DELETE','/block');
    assert.equal((await send(0,'both')).status,403);
    await request(1,'10000001','DELETE','/block');
    assert.equal((await send(1,'unblocked')).status,201);
    race=true;
    assert.equal((await send(0,'concurrent')).status,403);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sharika_private_messages').get().n,2);
    assert.equal((await request(0,'10000001','PUT','/block')).status,400);
  }finally{
    sqlite.close();
    globalThis.fetch=prior;
  }
});

test('diamond exchange is authenticated and rejects invalid or unaffordable amounts',async()=>{
  const anon=await handleRequest(new Request('https://example.test/api/v1/wallet/exchange',{
    method:'POST',body:JSON.stringify({diamonds:100,request_id:'exchange_test_12345'})
  }),{DB:fakeDb(),FIREBASE_PROJECT_ID:project});
  assert.equal(anon.status,401);
  const originalFetch=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const makeDb=()=>{
      const db=fakeDb(),prior=db.prepare.bind(db);
      db.prepare=sql=>{
        const stmt=prior(sql);
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          stmt.first=async()=>({status:'active',minor:0,coins:2000,diamonds:500});
        return stmt;
      };
      return db;
    };
    const request=(diamonds)=>new Request('https://example.test/api/v1/wallet/exchange',{
      method:'POST',headers:{Authorization:'Bearer '+tokenValue},
      body:JSON.stringify({diamonds,request_id:'exchange_test_12345'})
    });
    const tokenValue=await token();
    const invalidDB=makeDb();
    const invalid=await handleRequest(request(125),{DB:invalidDB,FIREBASE_PROJECT_ID:project});
    assert.equal(invalid.status,400);
    assert.equal(invalidDB.calls.filter(c=>c[0]==='batch').length,0);
    const tooBigDB=makeDb();
    const tooBig=await handleRequest(request(1000),{DB:tooBigDB,FIREBASE_PROJECT_ID:project});
    assert.equal(tooBig.status,409);
    assert.equal((await tooBig.json()).error,'insufficient_diamonds');
    assert.equal(tooBigDB.calls.filter(c=>c[0]==='batch').length,0);
  }finally{globalThis.fetch=originalFetch;}
});

test('diamond exchange batches both balances and immutable double-entry ledger',async()=>{
  const originalFetch=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',minor:0,coins:2000,diamonds:500});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/wallet/exchange',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({diamonds:100,request_id:'exchange_test_atomic123'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,200);
    assert.equal((await res.json()).credited_coins,40);
    const batch=db.calls.find(c=>c[0]==='batch');
    assert.equal(batch[1].length,4);
    assert.deepEqual(batch[1].map(s=>s.values[0]),[100,'firebase:'+project+':secure-user',40,'firebase:'+project+':secure-user']);
    assert.equal(batch[1][1].values[1],-100);
    assert.equal(batch[1][3].values[1],40);
  }finally{globalThis.fetch=originalFetch;}
});

test('replayed exchange request with a different amount is rejected',async()=>{
  const originalFetch=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',minor:0,coins:2000,diamonds:500});
      if(sql.includes("FROM sharika_wallet_ledger WHERE auth_uid")&&sql.includes("reason='diamond_exchange'"))
        stmt.first=async()=>({id:1,delta:-100});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/wallet/exchange',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({diamonds:500,request_id:'exchange_test_replay123'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,409);
    assert.equal((await res.json()).error,'idempotency_conflict');
    assert.equal(db.calls.some(c=>c[0]==='batch'),false);
  }finally{globalThis.fetch=originalFetch;}
});

test('exchange retry after an admin rate change returns the original credited coins',async()=>{
  const originalFetch=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',minor:0,coins:2350,diamonds:0});
      if(sql.includes("currency='diamonds'")&&sql.includes("reason='diamond_exchange'"))
        stmt.first=async()=>({id:23,delta:-500});
      if(sql.includes("currency='coins'")&&sql.includes("reason='diamond_exchange'"))
        stmt.first=async()=>({id:24,delta:350});
      if(sql.includes('FROM sharika_exchange_rate'))
        stmt.first=async()=>({diamonds_per_unit:100,coins_per_unit:100,revision:2});
      return stmt;
    };
    const response=await handleRequest(new Request('https://example.test/api/v1/wallet/exchange',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({diamonds:500,request_id:'exchange_rate_retry_123'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(response.status,200);
    const receipt=await response.json();
    assert.equal(receipt.credited_coins,350);
    assert.equal(receipt.duplicate,true);
    assert.equal(db.calls.some(c=>c[0]==='batch'),false);
  }finally{globalThis.fetch=originalFetch;}
});
test('changed rate demands the fresh revision and credits the new ratio',async()=>{
  const originalFetch=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',minor:0,coins:2000,diamonds:500});
      if(sql.includes('FROM sharika_exchange_rate'))
        stmt.first=async()=>({diamonds_per_unit:100,coins_per_unit:100,revision:2});
      return stmt;
    };
    const send=(revision)=>handleRequest(new Request('https://example.test/api/v1/wallet/exchange',{
      method:'POST',headers:{Authorization:'Bearer '+tokenValue},
      body:JSON.stringify({diamonds:100,request_id:'exchange_rate_new_1234',
        exchange_rate_revision:revision})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    const tokenValue=await token();
    const stale=await send(1);
    assert.equal(stale.status,409);
    assert.equal((await stale.json()).error,'exchange_rate_changed');
    assert.equal(db.calls.some(c=>c[0]==='batch'),false);
    const fresh=await send(2);
    assert.equal(fresh.status,200);
    assert.equal((await fresh.json()).credited_coins,100);
    const batch=db.calls.find(c=>c[0]==='batch');
    assert.equal(batch[1].length,4);
    assert.match(batch[1][2].sql,/SELECT revision FROM sharika_exchange_rate/);
  }finally{globalThis.fetch=originalFetch;}
});

test('room gifts require Firebase auth and a verified room membership',async()=>{
  const anon=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
    method:'POST',body:JSON.stringify({gift_id:9,quantity:1,
      recipient_public_ids:['10000001'],request_id:'gift_auth_12345678'})
  }),{DB:fakeDb(),FIREBASE_PROJECT_ID:project});
  assert.equal(anon.status,401);
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:2000});
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({id:'10000001',owner_id:'firebase:'+project+':secure-user'});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({gift_id:9,quantity:1,
        recipient_public_ids:['10000001'],request_id:'gift_auth_12345678'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,403);
    assert.equal(db.calls.some(c=>c[0]==='batch'),false);
  }finally{globalThis.fetch=prior;}
});

test('sending a gift to oneself has no diamonds, rank XP, owner accrual or agency commission',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user';
    const db=fakeDb(),original=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=original(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:2000,diamonds:0});
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({id:'10000001',owner_id:uid});
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
        stmt.first=async()=>({room_id:'10000001',user_id:uid,role:'owner'});
      if(sql.includes('FROM sharika_gifts')&&sql.includes('tab IN (0,1,2)'))
        stmt.first=async()=>({id:9,name:'Rose',emoji:'🌹',price_coins:10,tab:0});
      if(sql.includes('JOIN sharika_room_members m ON m.user_id'))
        stmt.all=async()=>({results:[{auth_uid:uid,public_no:10000001,status:'active',diamonds:0}]});
      if(sql.startsWith('SELECT id,total_coins FROM sharika_gift_transactions'))
        stmt.first=async()=>({id:177,total_coins:10});
      return stmt;
    };
    const response=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({gift_id:9,quantity:1,
        recipient_public_ids:['10000001'],request_id:'gift_self_safe_123456'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(response.status,201);
    const body=await response.json();
    assert.equal(body.spent_coins,10);
    assert.equal(body.recipient_diamonds_per_user,0);
    assert.equal(body.room_reward_coins,0);
    assert.equal(body.owner_reward_pending_coins,0);
    const batch=db.calls.find(c=>c[0]==='batch')?.[1]||[];
    assert.ok(batch.some(stmt=>stmt.sql.includes('sharika_gift_events')),
      'Self-gift still appears in the room');
    assert.ok(batch.some(stmt=>stmt.sql.includes('gift_sent')),
      'Sender still pays coins');
    assert.equal(batch.some(stmt=>/sharika_regular_room_rewards|sharika_room_weekly_accruals|host_salary|sharika_bd_agents|gift_received|SET xp=/.test(stmt.sql)),false,
      'Self gifting must not accumulate rewards or commissions');
  }finally{globalThis.fetch=prior;}
});

test('regular gift atomically debits sender, credits diamonds and accrues 10% for the next owner week',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user';
    const receiver='remote-gift-recipient';
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:2000,diamonds:0});
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({id:'10000001',owner_id:uid});
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
        stmt.first=async()=>({room_id:'10000001',user_id:uid,role:'owner'});
      if(sql.includes('FROM sharika_gifts')&&sql.includes('tab IN (0,1,2)'))
        stmt.first=async()=>({id:9,name:'Rose',emoji:'🌹',price_coins:10,tab:0});
      if(sql.includes('JOIN sharika_room_members m ON m.user_id'))
        stmt.all=async()=>({results:[{auth_uid:receiver,public_no:10000002,status:'active',diamonds:0}]});
      if(sql.startsWith('SELECT id,total_coins FROM sharika_gift_transactions'))
        stmt.first=async()=>({id:71,total_coins:50});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({gift_id:9,quantity:5,
        recipient_public_ids:['10000002'],request_id:'gift_atomic_12345678'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,201);
    const json=await res.json();
    assert.equal(json.spent_coins,50);
    assert.equal(json.room_reward_coins,5);
    assert.equal(json.owner_reward_coins,0);
    assert.equal(json.owner_reward_pending_coins,5);
    assert.equal(json.recipient_diamonds_per_user,50);
    assert.deepEqual(json.recipients,['10000002']);
    const stmts=db.calls.find(c=>c[0]==='batch')?.[1];
    // Retired Family Crystal earnings do not double-count Agency salaries.
    assert.equal(stmts.length,13);
    assert.ok(stmts.every(s=>!s.sql.includes('sharika_family_crystal_ledger')));
    assert.deepEqual(stmts.slice(10).map(s=>s.values),[
      [uid,'gift_atomic_12345678'],[uid,'gift_atomic_12345678'],
      [uid,'gift_atomic_12345678']]);
    assert.match(stmts[10].sql,/host_salary/);
    assert.match(stmts[11].sql,/agency/);
    assert.match(stmts[12].sql,/sharika_bd_agents/);
    assert.equal(stmts[0].values[0],50);
    assert.equal(stmts[2].values[1],-50);
    assert.equal(stmts[5].values[0],50);
    assert.equal(stmts[5].values[2],receiver);
    assert.match(stmts[6].sql,/SET diamonds=CASE/);
    assert.equal(stmts[6].values[1],50);
    assert.equal(stmts[6].values[2],receiver);
    assert.match(stmts[7].sql,/gift_received/);
    assert.match(stmts[7].sql,/giftrecv:/);
    assert.deepEqual(stmts[7].values,[receiver,50,receiver,uid,'gift_atomic_12345678']);
    assert.match(stmts[8].sql,/sharika_regular_room_rewards/);
    assert.equal(stmts[8].values[3],500);
    assert.match(stmts[9].sql,/sharika_room_weekly_accruals/);
    assert.deepEqual(stmts[9].values.slice(0,4),
      [uid,'gift_atomic_12345678','10000001',uid]);
    assert.equal(stmts[9].values[5],500);
    assert.equal(stmts.some(v=>v.sql.includes('room_gift_reward')),false);
  }finally{globalThis.fetch=prior;}
});

test('one million coin Luxury gift settles once at catalogue price without touching a real wallet',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user';
    const receiver='remote-luxury-recipient';
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:2000000,diamonds:0});
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({id:'10000001',owner_id:uid});
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
        stmt.first=async()=>({room_id:'10000001',user_id:uid,role:'owner'});
      if(sql.includes('FROM sharika_gifts')&&sql.includes('tab IN (0,1,2)'))
        stmt.first=async()=>({id:25,name:'Royal Wedding',emoji:'💍',price_coins:1000000,tab:1});
      if(sql.includes('JOIN sharika_room_members m ON m.user_id'))
        stmt.all=async()=>({results:[{auth_uid:receiver,public_no:10000002,
          status:'active',diamonds:0}]});
      if(sql.startsWith('SELECT id,total_coins FROM sharika_gift_transactions'))
        stmt.first=async()=>({id:72,total_coins:1000000});
      return stmt;
    };
    const response=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({gift_id:25,quantity:1,
        recipient_public_ids:['10000002'],request_id:'gift_luxury_12345678'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(response.status,201);
    const receipt=await response.json();
    assert.equal(receipt.spent_coins,1000000);
    assert.equal(receipt.recipient_diamonds_per_user,1000000);
    assert.equal(receipt.room_reward_coins,100000);
    assert.equal(receipt.owner_reward_pending_coins,100000);
    const statements=db.calls.find(call=>call[0]==='batch')?.[1];
    assert.ok(statements,'the server must atomically record the gift');
    assert.equal(statements[0].values[0],1000000);
    assert.equal(statements[2].values[1],-1000000);
    assert.equal(statements[6].values[1],1000000);
    assert.equal(statements[8].values[3],10000000);
    assert.ok(statements.some(s=>s.sql.includes('sharika_gift_events')));
  }finally{globalThis.fetch=prior;}
});

test('monthly room ranking uses the UTC calendar boundary and permits ordinary joined members',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user';
    const db=fakeDb(),old=db.prepare.bind(db);
    let joined=true;
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:2000});
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({id:'10000001',owner_id:'other-owner'});
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
        stmt.first=async()=>joined?{room_id:'10000001',user_id:uid,role:'member'}:null;
      if(sql.includes('SUM(t.total_coins)'))
        stmt.all=async()=>{
          assert.match(sql,/WHERE t.room_id=\? AND t.created_at>=\?/);
          assert.match(sql,/GROUP BY t.sender_uid/);
          assert.deepEqual(stmt.values,['10000001',new Date().toISOString().slice(0,7)+'-01 00:00:00',0]);
          return {results:[{sender_no:10000005,sender_name:'Gift sender',total:123000}]};
        };
      return stmt;
    };
    const headers={Authorization:'Bearer '+await token()};
    const env={DB:db,FIREBASE_PROJECT_ID:project};
    const root='https://example.test/api/v1/rooms/10000001';
    const response=await handleRequest(new Request(root+'/contributors',{headers}),env);
    assert.equal(response.status,200);
    const data=await response.json();
    assert.equal(data.period,'monthly');
    assert.equal(data.leaders[0].total,123000);
    const denied=await handleRequest(new Request(root+'/rewards',{method:'POST',headers}),env);
    assert.equal(denied.status,403);
    joined=false;
    const outsider=await handleRequest(new Request(root+'/contributors',{headers}),env);
    assert.equal(outsider.status,403);
  }finally{globalThis.fetch=prior;}
});

test('room rewards show audited ordinary-gift shares and actual owner wallet credits',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user';
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:2000,diamonds:0});
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({id:'10000001',owner_id:uid});
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
        stmt.first=async()=>({room_id:'10000001',user_id:uid,role:'owner'});
      if(sql.includes('FROM sharika_regular_room_rewards WHERE room_id='))
        stmt.first=async()=>({points:1234});
      if(sql.includes('AS earned'))
        stmt.first=async()=>({earned:1234,weekly:10,claimed:0});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/rewards',{
      headers:{Authorization:'Bearer '+await token()}
    }),{DB:db,FIREBASE_PROJECT_ID:project,SHARIKA_LUCKY_GIFTS_ENABLED:'false'});
    assert.equal(res.status,200);
    const data=await res.json();
    assert.equal(data.reward_hundredths,1234);
    assert.equal(data.regular_reward_hundredths,1234);
    assert.equal(data.claimable_coins,2);
    assert.equal(data.pending_hundredths,234);
    assert.equal(data.owner_wallet_credited_coins,10);
    assert.equal(data.withdrawal_enabled,false);
    assert.equal(db.calls.some(x=>x[1]?.includes?.('sharika_lucky_room_rewards')),false);
  }finally{globalThis.fetch=prior;}
});

test('replayed gift request returns original owner credit without a second wallet mutation',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user';
    let recordedRoom='10000001';
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:1955,diamonds:0});
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({id:'10000001',owner_id:uid});
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
        stmt.first=async()=>({room_id:'10000001',user_id:uid,role:'owner'});
      if(sql.includes('recipient_ids_json,total_coins'))
        stmt.first=async()=>({id:71,room_id:recordedRoom,gift_id:9,quantity:5,
          recipient_ids_json:'["10000001"]',total_coins:50});
      if(sql.includes('FROM sharika_regular_room_rewards WHERE transaction_id='))
        stmt.first=async()=>({reward_hundredths:500});
      if(sql.includes("reason='room_gift_reward'"))
        stmt.first=async()=>({delta:5});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({gift_id:9,quantity:5,
        recipient_public_ids:['10000001'],request_id:'gift_atomic_12345678'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,200);
    const body=await res.json();
    assert.equal(body.duplicate,true);
    assert.equal(body.owner_reward_coins,5);
    assert.equal(db.calls.some(c=>c[0]==='batch'),false);
    // Reusing the same request ID for a different room cannot redirect a
    // prior transaction's 10% owner reward.
    recordedRoom='10000002';
    const otherRoom=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({gift_id:9,quantity:5,
        recipient_public_ids:['10000001'],request_id:'gift_atomic_12345678'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(otherRoom.status,409);
    assert.equal((await otherRoom.json()).error,'idempotency_conflict');
  }finally{globalThis.fetch=prior;}
});

test('lucky gifts cannot issue unverified payouts through the regular gift endpoint',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user';
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:2000});
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({id:'10000001',owner_id:uid});
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
        stmt.first=async()=>({room_id:'10000001',user_id:uid});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({gift_id:999,quantity:1,
        recipient_public_ids:['10000001'],request_id:'gift_lucky_block_123'})
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,404);
    assert.equal((await res.json()).error,'gift_unavailable');
    assert.equal(db.calls.some(c=>c[0]==='batch'),false);
  }finally{globalThis.fetch=prior;}
});


test('Lucky Gift requires an explicit virtual-only economy and checks age',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try {
    const uid='firebase:'+project+':secure-user';
    const receiver='remote-lucky-recipient';
    async function attempt(minor,enabled,redeemable) {
      const db=fakeDb(),old=db.prepare.bind(db);
      db.prepare=sql=>{
        const stmt=old(sql);
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          stmt.first=async()=>({status:'active',coins:2000,minor,birthdate:minor?'2016-01-01':'1998-01-01'});
        if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
          stmt.first=async()=>({id:'10000001',owner_id:uid});
        if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
          stmt.first=async()=>({room_id:'10000001',user_id:uid});
        if(sql.includes('FROM sharika_gifts')&&sql.includes('tab IN (0,1,2)'))
          stmt.first=async()=>({id:10,name:'Lucky Clover',emoji:'🍀',price_coins:10,tab:2});
        if(sql.includes('JOIN sharika_room_members m ON m.user_id'))
          stmt.all=async()=>({results:[{auth_uid:receiver,public_no:10000002,status:'active'}]});
        return stmt;
      };
      const res=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
        method:'POST',headers:{Authorization:'Bearer '+await token()},
        body:JSON.stringify({gift_id:10,quantity:1,
          recipient_public_ids:['10000002'],request_id:'gift_lucky_age_123'})
      }),{DB:db,FIREBASE_PROJECT_ID:project,
        SHARIKA_LUCKY_GIFTS_ENABLED:enabled?'true':'false',
        SHARIKA_COINS_CASH_REDEEMABLE:redeemable});
      return {res,db};
    }
    const disabled=await attempt(0,false);
    assert.equal(disabled.res.status,503);
    assert.equal((await disabled.res.json()).error,'lucky_gifts_disabled');
    assert.equal(disabled.db.calls.some(c=>c[0]==='batch'),false);
    for(const economy of [undefined,'true']) {
      const blocked=await attempt(0,true,economy);
      assert.equal(blocked.res.status,403);
      assert.equal((await blocked.res.json()).error,'lucky_requires_non_redeemable_coins');
      assert.equal(blocked.db.calls.some(c=>c[0]==='batch'),false);
    }
    const minor=await attempt(1,true,'false');
    assert.equal(minor.res.status,403);
    assert.equal((await minor.res.json()).error,'lucky_gifts_adult_only');
    assert.equal(minor.db.calls.some(c=>c[0]==='batch'),false);
  }finally{globalThis.fetch=prior;}
});

test('verified adult Lucky Gift uses one wallet debit and receiver/room rewards',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try {
    const uid='firebase:'+project+':secure-user';
    const receiver='remote-lucky-recipient';
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:2000,birthdate:'1998-01-01',minor:0});
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
        stmt.first=async()=>({id:'10000001',owner_id:uid});
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
        stmt.first=async()=>({room_id:'10000001',user_id:uid});
      if(sql.includes('FROM sharika_gifts')&&sql.includes('tab IN (0,1,2)'))
        stmt.first=async()=>({id:10,name:'Lucky Clover',emoji:'🍀',price_coins:10,tab:2});
      if(sql.includes('JOIN sharika_room_members m ON m.user_id'))
        stmt.all=async()=>({results:[{auth_uid:receiver,public_no:10000002,status:'active'}]});
      if(sql.startsWith('SELECT id,total_coins FROM sharika_gift_transactions'))
        stmt.first=async()=>({id:75,total_coins:10});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/rooms/10000001/gifts',{
      method:'POST',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({gift_id:10,quantity:1,
        recipient_public_ids:['10000002'],request_id:'gift_lucky_virtual_12345'})
    }),{DB:db,FIREBASE_PROJECT_ID:project,SHARIKA_LUCKY_GIFTS_ENABLED:'true',
      SHARIKA_COINS_CASH_REDEEMABLE:'false'});
    assert.equal(res.status,201);
    const receipt=await res.json();
    assert.equal(receipt.spent_coins,10);
    assert.equal(receipt.lucky.recipient_reward_diamonds,0.5);
    assert.equal(receipt.lucky.room_reward_coins,0.1);
    assert.ok([0,1,2,5,10,50].includes(receipt.lucky.max_multiplier));
    const stmts=db.calls.find(c=>c[0]==='batch')?.[1]||[];
    assert.equal(stmts.filter(x=>x.sql.startsWith('UPDATE sharika_users SET coins=CASE')).length,1);
    assert.equal(stmts.filter(x=>x.sql.includes('sharika_lucky_recipient_rewards')).length,1);
    assert.equal(stmts.filter(x=>x.sql.includes('sharika_lucky_room_rewards')).length,1);
    assert.equal(stmts.filter(x=>x.sql.includes('sharika_lucky_gift_outcomes')).length,1);
  }finally{globalThis.fetch=prior;}
});

test('virtual-only Lucky catalogue returns odds, but cashable coins remain hidden',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',coins:2000,birthdate:'1998-01-01',minor:0});
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/gifts',{
      headers:{Authorization:'Bearer '+await token()}
    }),{DB:db,FIREBASE_PROJECT_ID:project,SHARIKA_LUCKY_GIFTS_ENABLED:'true'});
    assert.equal(res.status,200);
    assert.equal((await res.json()).lucky_enabled,false);
    const catalog=db.calls.find(c=>c[0]==='all'&&c[1].includes('FROM sharika_gifts'));
    assert.ok(catalog);
    assert.equal(catalog[2][0],0);
    const allowed=await handleRequest(new Request('https://example.test/api/v1/gifts',{
      headers:{Authorization:'Bearer '+await token()}
    }),{DB:db,FIREBASE_PROJECT_ID:project,SHARIKA_LUCKY_GIFTS_ENABLED:'true',
      SHARIKA_COINS_CASH_REDEEMABLE:'false'});
    assert.equal(allowed.status,200);
    const data=await allowed.json();
    assert.equal(data.lucky_enabled,true);
    assert.equal(data.lucky_odds.reduce((sum,o)=>sum+o.probability_percent,0),100);
    const calls=db.calls.filter(c=>c[0]==='all'&&c[1].includes('FROM sharika_gifts'));
    assert.equal(calls.at(-1)[2][0],1);
  }finally{globalThis.fetch=prior;}
});

test('gift leaderboards require Firebase auth and use only settled gift events',async()=>{
  const unauth=await handleRequest(new Request('https://example.test/api/v1/rankings'),
    {DB:fakeDb(),FIREBASE_PROJECT_ID:project});
  assert.equal(unauth.status,401);
  const prior=globalThis.fetch;globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),old=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=old(sql);
      if(sql.startsWith('SELECT * FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active',public_no:10000001});
      // Rank publication is a separate explicit server-owned policy.
      if(sql.includes('SELECT published FROM sharika_center_publishing'))
        stmt.first=async()=>({published:1});
      if(sql.includes('FROM sharika_gift_events'))
        stmt.all=async()=>{db.calls.push(['all',sql,stmt.values]);return {results:[{public_no:10000002,name:'A real recipient',
          pic:null,wealth_level:1,charm_level:2,total:75}]};};
      if(sql.includes('FROM sharika_wallet_ledger l'))
        stmt.all=async()=>{db.calls.push(['all',sql,stmt.values]);return {results:[{public_no:10000003,name:'Verified buyer',
          pic:null,wealth_level:1,charm_level:1,total:2500}]};};
      return stmt;
    };
    const headers={Authorization:'Bearer '+await token()};
    const ok=await handleRequest(new Request(
      'https://example.test/api/v1/rankings?kind=charm&period=weekly',{headers}),
      {DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(ok.status,200);
    const data=await ok.json();
    assert.equal(data.source,'settled_gift_events');
    assert.equal(data.kind,'charm');
    assert.deepEqual(data.leaders.map(x=>[x.public_id,x.total]),[['10000002',75]]);
    const query=db.calls.find(c=>c[0]==='all'&&c[1].includes('FROM sharika_gift_events'));
    assert.ok(query);
    assert.equal(query[2].length,2);
    const recharge=await handleRequest(new Request(
      'https://example.test/api/v1/rankings?kind=recharge&period=weekly',{headers}),
      {DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(recharge.status,200);
    const rechargeData=await recharge.json();
    assert.equal(rechargeData.source,'verified_recharge_ledger');
    assert.equal(rechargeData.leaders[0].public_id,'10000003');
    assert.equal(rechargeData.leaders[0].total,2500);
    const bad=await handleRequest(new Request(
      'https://example.test/api/v1/rankings?kind=play&period=weekly',{headers}),
      {DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(bad.status,400);
    assert.equal((await bad.json()).error,'invalid_ranking_filter');
  }finally{globalThis.fetch=prior;}
});


test('room text chat requires verified membership and uses server identity',async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const principal='firebase:'+project+':secure-user';
    const room='10000001';
    function roomDb(joined){
      const db=fakeDb(),old=db.prepare.bind(db);
      db.prepare=sql=>{
        const stmt=old(sql);
        if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id=?'))
          stmt.first=async()=>({id:room,owner_id:'different-owner'});
        if(sql.includes('FROM sharika_room_members WHERE room_id=?'))
          stmt.first=async()=>joined?{user_id:principal,role:'member',seat_no:null}:null;
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          stmt.first=async()=>({auth_uid:principal,status:'active',
            public_no:10000002,name:'Verified Sharika User'});
        return stmt;
      };
      return db;
    }
    const calls=[];
    const rooms={
      getByName(name){
        assert.equal(name,'sharika:'+room);
        return {
          async roomPolicyRead(){return {chat_mode:'anyone',mic_mode:'anyone',super_mic:true};},
          async roomChatRead(...args){calls.push(['read',...args]);return {messages:[]};},
          async roomChatSend(...params){
            calls.push(['send',...params]);
            return {message:{id:1,sender_id:params[1],name:params[2],
              body:params[3],created_at_ms:Date.now()},duplicate:false};
          }
        };
      }
    };
    const headers={Authorization:'Bearer '+await token()};
    const endpoint='https://example.test/api/v1/rooms/'+room+'/chat';
    const noMember=await handleRequest(new Request(endpoint,{headers}),
      {DB:roomDb(false),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project});
    assert.equal(noMember.status,403);
    assert.equal(calls.length,0);
    const read=await handleRequest(new Request(endpoint+'?after=17',{headers}),
      {DB:roomDb(true),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project});
    assert.equal(read.status,200);
    assert.deepEqual(calls[0],['read',principal,17]);
    const invalid=await handleRequest(new Request(endpoint,{
      method:'POST',headers,
      body:JSON.stringify({body:'x'.repeat(301),request_id:'chat:request-12345'})
    }),{DB:roomDb(true),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project});
    assert.equal(invalid.status,400);
    assert.equal(calls.filter(c=>c[0]==='send').length,0);
    const posted=await handleRequest(new Request(endpoint,{
      method:'POST',headers,
      body:JSON.stringify({body:'Hello voice room',request_id:'chat:request-12345',
        sender_id:'99999999',name:'Fake owner'})
    }),{DB:roomDb(true),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project});
    assert.equal(posted.status,201);
    const response=await posted.json();
    assert.equal(response.message.sender_id,'10000002');
    assert.equal(response.message.name,'Verified Sharika User');
    assert.deepEqual(calls.at(-1).slice(0,5),
      ['send',principal,'10000002','Verified Sharika User','Hello voice room']);
  }finally{globalThis.fetch=originalFetch;}
});

test('room policy is owner-controlled and enforces chat, mic and private-entry boundaries',async()=>{
  const oldFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user';
    const roomId='10000001';
    const jwt=await token();
    const headers={Authorization:'Bearer '+jwt};
    const url='https://example.test/api/v1/rooms/'+roomId;
    let policy={chat_mode:'anyone',mic_mode:'anyone',super_mic:true,
      password_required:false,revision:1};
    const called=[];
    const coordinator={
      async roomPolicyRead(){return policy;},
      async roomPolicyUpdate(change){
        called.push(['update',change]);
        policy={...policy,chat_mode:change.chat_mode||policy.chat_mode,
          mic_mode:change.mic_mode||policy.mic_mode,
          super_mic:change.super_mic===undefined?policy.super_mic:change.super_mic,
          password_required:change.password_action==='set'?true:
            change.password_action==='clear'?false:policy.password_required,
          revision:policy.revision+1};
        return {ok:true,...policy};
      },
      async publishedFor(){return [];},
      async roomPasswordCheck(_uid,pin){
        called.push(['password_attempt',pin]);
        return pin==='1234'?{allowed:true}:{allowed:false,error:
          pin?'room_password_incorrect':'room_password_required'};
      }
    };
    const envFor=(owner,joined=true)=>{
      const db=fakeDb();const original=db.prepare.bind(db);
      db.prepare=sql=>{
        const stmt=original(sql);
        if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id='))
          stmt.first=async()=>({id:roomId,owner_id:owner,seat_count:12});
        if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id='))
          stmt.first=async()=>joined?{user_id:uid,role:'member',seat_no:null,muted:0}:null;
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          stmt.first=async()=>({auth_uid:uid,public_no:10000002,status:'active'});
        return stmt;
      };
      return {DB:db,VOICE_ROOMS:{getByName:()=>coordinator},FIREBASE_PROJECT_ID:project};
    };
    const req=(route,method='GET',body)=>new Request(url+route,{
      method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})
    });
    const ownerEnv=envFor(uid);
    const guestEnv=envFor('different-owner');
    assert.equal((await handleRequest(req('/policy'),ownerEnv)).status,200);
    assert.equal((await handleRequest(req('/policy'),envFor(uid,false))).status,403);
    assert.equal((await handleRequest(req('/policy','PUT',{chat_mode:'owner'}),guestEnv)).status,403);
    assert.equal((await handleRequest(req('/policy','PUT',{chat_mode:'unrestricted'}),ownerEnv)).status,400);
    assert.equal((await handleRequest(req('/policy','PUT',{password:'1234'}),ownerEnv)).status,400);
    const updated=await handleRequest(req('/policy','PUT',{
      chat_mode:'owner',mic_mode:'owner',password_action:'set',password:'1234'
    }),ownerEnv);
    assert.equal(updated.status,200);
    assert.equal((await updated.json()).password_required,true);
    assert.equal((await (await handleRequest(req('/policy'),guestEnv)).json()).password,undefined);
    assert.equal(called.filter(x=>x[0]==='update').length,1);
    const deniedChat=await handleRequest(req('/chat','POST',{
      body:'hello',request_id:'chat:verified-1234'
    }),guestEnv);
    assert.equal(deniedChat.status,403);
    assert.equal((await deniedChat.json()).error,'room_chat_owner_only');
    const deniedMic=await handleRequest(req('/seat','PUT',{seat_no:3}),guestEnv);
    assert.equal(deniedMic.status,403);
    assert.equal((await deniedMic.json()).error,'room_mic_owner_only');
    const newcomer=envFor('different-owner',false);
    const missingPin=await handleRequest(req('/join','POST',{}),newcomer);
    assert.equal(missingPin.status,403);
    assert.equal((await missingPin.json()).error,'room_password_required');
    assert.equal(newcomer.DB.calls.filter(item=>item[0]==='run').length,0,
      'wrong room PIN must not add a member to D1');
    const incorrect=await handleRequest(req('/join','POST',{password:'9999'}),newcomer);
    assert.equal(incorrect.status,403);
    assert.equal((await incorrect.json()).error,'room_password_incorrect');
    assert.equal(newcomer.DB.calls.filter(item=>item[0]==='run').length,0);
  }finally{globalThis.fetch=oldFetch;}
});

test('room chat denies unverified requests before reaching the coordinator',async()=>{
  const response=await handleRequest(new Request(
    'https://example.test/api/v1/rooms/10000001/chat',{
      method:'POST',body:JSON.stringify({body:'hello'})}),
    {DB:fakeDb(),FIREBASE_PROJECT_ID:project});
  assert.equal(response.status,401);
});

test('each verified join resets the chat/gift boundary and announces the real name',async()=>{
  const prior=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const principal='firebase:'+project+':secure-user';
    const db=fakeDb(),original=db.prepare.bind(db);
    let giftSql=null,giftValues=null;
    db.prepare=sql=>{
      const stmt=original(sql);
      if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id=?'))
        stmt.first=async()=>({id:'10000001',owner_id:'someone-else'});
      if(sql.startsWith('SELECT * FROM sharika_room_members WHERE room_id=?'))
        stmt.first=async()=>({user_id:principal,room_id:'10000001',role:'member'});
      if(sql.includes('SELECT * FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({auth_uid:principal,public_no:10000003,
          status:'active',name:'Verified Room Guest'});
      if(sql.includes('COALESCE(MAX(id),0) AS id FROM sharika_gift_events'))
        stmt.first=async()=>({id:62});
      if(sql.includes('FROM sharika_gift_events e')){
        giftSql=sql;
        stmt.all=async()=>{giftValues=stmt.values;return {results:[]};};
      }
      return stmt;
    };
    const records=[];
    const coordinator={
      async presenceTouch(){return true;},
      async presenceJoin(...args){records.push(['presenceJoin',...args]);return true;},
      async beginRoomVisit(...args){records.push(['begin',...args]);return {joined:true};},
      async roomEntryAnnounce(...args){records.push(['entry',...args]);return {announced:true};},
      async roomGiftAfter(uid){records.push(['giftAfter',uid]);return 62;},
      async roomEntryRead(...args){records.push(['entries',...args]);return {events:[]};}
    };
    const presenceNames=[];
    const rooms={getByName(name){
      if(name.startsWith('sharika:presence:'))presenceNames.push(name);
      return coordinator;
    }};
    const headers={Authorization:'Bearer '+await token()};
    const endpoint='https://example.test/api/v1/rooms/10000001';
    const env={DB:db,VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project,
      SHARIKA_PLAY_VIRTUAL_ONLY:'true',SHARIKA_PLAY_ISOLATED_DATA:'true',
      SHARIKA_COINS_CASH_REDEEMABLE:'false'};
    const deferred=[];
    const ctx={waitUntil(task){deferred.push(task);}};
    const join=await handleRequest(new Request(endpoint+'/join',{method:'POST',headers}),env,ctx);
    assert.equal(join.status,200);
    assert.equal(deferred.length,1,'entry animation completes after the verified join');
    await Promise.all(deferred);
    assert.deepEqual(records[0],['presenceJoin',principal,'10000001']);
    assert.deepEqual(records[1],['begin',principal,62]);
    assert.deepEqual(records[2],['entry',principal,'10000003','Verified Room Guest','standard']);

    const heartbeat=await handleRequest(new Request(
      'https://example.test/api/v1/presence/heartbeat',{
        method:'POST',headers,body:JSON.stringify({room_id:'10000001'})
      }),env);
    assert.equal(heartbeat.status,200);
    assert.deepEqual(presenceNames,Array(2).fill('sharika:presence:staging'),
      'Play room join and heartbeat must update the same Durable Object');

    const gifts=await handleRequest(new Request(endpoint+'/gifts',{headers}),env);
    assert.equal(gifts.status,200);
    assert.match(giftSql,/WHERE e\.room_id=\? AND e\.id>\?/);
    assert.deepEqual(giftValues,['10000001',62]);

    const entries=await handleRequest(new Request(endpoint+'/entries',{headers}),env);
    assert.equal(entries.status,200);
    assert.deepEqual(records.at(-1),['entries',principal,0]);
  }finally{globalThis.fetch=prior;}
});

test('room seat emojis use verified sender ID, require a real mic seat and reject forged reactions',async()=>{
  const oldFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user',roomId='10000001';
    const headers={Authorization:'Bearer '+await token()};
    const url='https://example.test/api/v1/rooms/'+roomId+'/reactions';
    const calls=[];
    const rooms={getByName(name){
      assert.equal(name,'sharika:'+roomId);
      return {
        async roomReactionRead(after){calls.push(['read',after]);return {events:[]};},
        async roomReactionSend(...args){
          calls.push(['send',...args]);
          return {event:{id:4,public_id:args[1],emoji:args[2],created_at_ms:Date.now()},
            duplicate:false};
        }
      };
    }};
    const dbFor=(seat,owner='another-user')=>{
      const db=fakeDb(),prior=db.prepare.bind(db);
      db.prepare=sql=>{
        const statement=prior(sql);
        if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id=?'))
          statement.first=async()=>({id:roomId,owner_id:owner,seat_count:12});
        if(sql.includes('FROM sharika_room_members WHERE room_id=?'))
          statement.first=async()=>seat===undefined?null:
            {user_id:uid,seat_no:seat,role:'member'};
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          statement.first=async()=>({auth_uid:uid,status:'active',
            public_no:10000003,name:'Real Speaker'});
        return statement;
      };
      return db;
    };
    const post=body=>new Request(url,{method:'POST',headers,
      body:JSON.stringify(body)});
    const valid={emoji:'😍',request_id:'reaction:device-test-001',
      sender_id:'10000001',seat_no:0};
    const env=seat=>({DB:dbFor(seat),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project});
    const noRoom=await handleRequest(post(valid),env(undefined));
    assert.equal(noRoom.status,403);
    const audience=await handleRequest(post(valid),env(null));
    assert.equal(audience.status,403);
    assert.equal((await audience.json()).error,'take_mic_seat_first');
    const fake=await handleRequest(post({...valid,emoji:'🪙'}),env(9));
    assert.equal(fake.status,400);
    assert.equal(calls.length,0);
    const posted=await handleRequest(post(valid),env(9));
    assert.equal(posted.status,201);
    assert.equal((await posted.json()).event.public_id,'10000003');
    assert.deepEqual(calls[0],['send',uid,'10000003','😍',valid.request_id]);
    const read=await handleRequest(new Request(url+'?after=4',{headers}),env(9));
    assert.equal(read.status,200);
    assert.deepEqual(calls[1],['read',4]);
    const badCursor=await handleRequest(new Request(url+'?after=-1',{headers}),env(9));
    assert.equal(badCursor.status,400);
    const owner=await handleRequest(post(valid),{
      DB:dbFor(null,uid),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project
    });
    assert.equal(owner.status,201,'room owners are allowed to react from seat zero');
  }finally{globalThis.fetch=oldFetch;}
});


test('room seat locks are owner-only and stop seat claims on the server',async()=>{
  const oldFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const uid='firebase:'+project+':secure-user';
    const makeDb=(roomOwner,joined=true)=>{
      const db=fakeDb(),prepare=db.prepare.bind(db);
      db.prepare=sql=>{
        const stmt=prepare(sql);
        if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id=?'))
          stmt.first=async()=>({id:'10000001',owner_id:roomOwner,seat_count:12});
        if(sql.includes('FROM sharika_room_members WHERE room_id=?'))
          stmt.first=async()=>joined?{room_id:'10000001',user_id:uid,
            seat_no:null,muted:0,role:'member'}:null;
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          stmt.first=async()=>({status:'active',public_no:10000002,name:'Verified'});
        if(sql.includes('FROM sharika_room_members m'))
          stmt.all=async()=>({results:[]});
        return stmt;
      };
      return db;
    };
    const calls=[];
    const coordinator={
      async roomPolicyRead(){return {chat_mode:'anyone',mic_mode:'anyone',super_mic:true};},
      async lockedSeats(){return [3];},
      async changeSeatLock(roomId,seat,locked){
        calls.push(['lock',roomId,seat,locked]);return {locked_seats:locked?[3]:[]};
      },
      async changeAllSeatLocks(roomId,count,locked){
        calls.push(['all',roomId,count,locked]);
        return {locked_seats:locked?[1,3,4]:[],skipped_occupied:locked?[2]:[]};
      },
      async changeMemberSeat(roomId,userId,seat){
        calls.push(['seat',roomId,userId,seat]);
        return seat===3?{error:'seat_locked'}:{member:{seat_no:seat}};
      }
    };
    const rooms={getByName(name){
      if(name==='sharika:presence:staging'){
        // The members endpoint now checks live presence before room seats.
        // Keep the owner's active-room state realistic in the test fixture.
        return {async presenceTouch(userId,roomId){
          assert.equal(userId,uid);assert.equal(roomId,'10000001');return true;
        },async presenceRoomMembers(roomId){
          assert.equal(roomId,'10000001');return [uid];
        }};
      }
      assert.equal(name,'sharika:10000001');return coordinator;
    }};
    const headers={Authorization:'Bearer '+await token()};
    const lockRequest=()=>new Request('https://example.test/api/v1/rooms/10000001/locks',{
      method:'PUT',headers,body:JSON.stringify({seat_no:3,locked:true})
    });
    const denied=await handleRequest(lockRequest(),{
      DB:makeDb('other-owner'),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project
    });
    assert.equal(denied.status,403);
    assert.equal(calls.length,0);
    const allowed=await handleRequest(lockRequest(),{
      DB:makeDb(uid),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project
    });
    assert.equal(allowed.status,200);
    assert.deepEqual((await allowed.json()).locked_seats,[3]);
    const allLocks=locked=>new Request(
      'https://example.test/api/v1/rooms/10000001/locks/all',{
        method:'PUT',headers,body:JSON.stringify({locked})
      });
    const deniedAll=await handleRequest(allLocks(true),{
      DB:makeDb('other-owner'),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project
    });
    assert.equal(deniedAll.status,403);
    const invalidAll=await handleRequest(allLocks('yes'),{
      DB:makeDb(uid),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project
    });
    assert.equal(invalidAll.status,400);
    const lockedAll=await handleRequest(allLocks(true),{
      DB:makeDb(uid),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project
    });
    assert.equal(lockedAll.status,200);
    assert.deepEqual((await lockedAll.json()).skipped_occupied,[2]);
    const unlockedAll=await handleRequest(allLocks(false),{
      DB:makeDb(uid),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project
    });
    assert.equal(unlockedAll.status,200);
    assert.deepEqual((await unlockedAll.json()).locked_seats,[]);
    const seat=await handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001/seat',{
        method:'PUT',headers,body:JSON.stringify({seat_no:3})
      }),{DB:makeDb('other-owner'),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project});
    assert.equal(seat.status,409);
    assert.equal((await seat.json()).error,'seat_locked');
    const members=await handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001/members',{headers}),
      {DB:makeDb(uid),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project});
    assert.equal(members.status,200);
    const memberSnapshot=await members.json();
    assert.equal(memberSnapshot.seat_count,12,
      'room seat count is returned for other members to refresh their view');
    assert.equal(memberSnapshot.seat_frame_style,'grad');
    assert.deepEqual(memberSnapshot.locked_seats,[3]);
    // The owner profile remains available even when the owner is not in the
    // live presence roster returned for this room.
    const guestSnapshotResponse=await handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001/members',{headers}),
      {DB:makeDb('other-owner'),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project});
    assert.equal(guestSnapshotResponse.status,200);
    const guestSnapshot=await guestSnapshotResponse.json();
    assert.equal(guestSnapshot.owner_user_id,'other-owner');
    assert.equal(guestSnapshot.owner_profile.public_id,'10000002');
    assert.equal(guestSnapshot.owner_profile.name,'Verified');
    const unavailable=await handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001/members',{headers}),
      {DB:makeDb(uid),FIREBASE_PROJECT_ID:project,VOICE_ROOMS:{
        getByName(name){
          if(name!=='sharika:presence:staging')return rooms.getByName(name);
          return {async presenceTouch(){return true;},
            async presenceRoomMembers(){throw new Error('Temporary RPC failure');}};
        }
      }});
    assert.equal(unavailable.status,503);
    assert.deepEqual(await unavailable.json(),{error:'room_presence_unavailable'});
    const notJoined=await handleRequest(new Request(
      'https://example.test/api/v1/rooms/10000001/members',{headers}),
      {DB:makeDb(uid,false),VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project});
    assert.equal(notJoined.status,403);
    assert.deepEqual(calls.map(x=>x[0]),['lock','all','all','seat']);
  }finally{globalThis.fetch=oldFetch;}
});

test('mic invitations require a verified room moderator, an unseated real member and recipient consent',async()=>{
  const previousFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try {
    const uid='firebase:'+project+':secure-user';
    const roomId='10000001';
    const base='https://example.test/api/v1/rooms/'+roomId+'/invitations';
    const headers={Authorization:'Bearer '+await token()};
    function roomDb(owner,joined=true,targetJoined=true,admin=false){
      const db=fakeDb(),previous=db.prepare.bind(db);
      db.prepare=sql=>{
        const statement=previous(sql);
        if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id=?'))
          statement.first=async()=>({id:roomId,owner_id:owner,seat_count:12});
        if(sql.includes('FROM sharika_room_members WHERE room_id=?'))
          statement.first=async()=>joined?{user_id:uid,seat_no:null,role:'member'}:null;
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          statement.first=async()=>({auth_uid:uid,status:'active',public_no:10000002});
        if(sql.includes('SELECT u.auth_uid,u.status,m.seat_no FROM sharika_room_members m'))
          statement.first=async()=>targetJoined?{
            auth_uid:'target-uid',status:'active',seat_no:null
          }:null;
        if(sql.startsWith('SELECT 1 AS active FROM sharika_room_admins'))
          statement.first=async()=>admin?{active:1}:null;
        return statement;
      };
      return db;
    }
    const calls=[];
    const rooms={getByName(name){
      assert.equal(name,'sharika:'+roomId);
      return {
        async roomPolicyRead(){return {chat_mode:'anyone',mic_mode:'anyone',super_mic:true};},
        async seatInvitePending(user){calls.push(['pending',user]);return {invite:null};},
        async seatInviteSend(...args){
          calls.push(['send',...args]);
          return {seat_no:args[3],invited_at_ms:1,expires_at_ms:2};
        },
        async seatInviteRespond(...args){
          calls.push(['respond',...args]);
          return {accepted:args[3],seat_no:args[2]};
        }
      };
    }};
    const post=(body)=>new Request(base,{
      method:'POST',headers,body:JSON.stringify(body)
    });
    const correct={seat_no:4,target_public_id:'10000003'};
    const env=(owner,joined=true,targetJoined=true,admin=false)=>({
      DB:roomDb(owner,joined,targetJoined,admin),
      VOICE_ROOMS:rooms,FIREBASE_PROJECT_ID:project
    });
    const denied=await handleRequest(post(correct),env('different-owner'));
    assert.equal(denied.status,403);
    assert.equal((await denied.json()).error,'room_moderator_only');
    assert.equal(calls.length,0);
    const outsider=await handleRequest(new Request(base,{headers}),env(uid,false));
    assert.equal(outsider.status,403);
    const missing=await handleRequest(post(correct),env(uid,true,false));
    assert.equal(missing.status,409);
    assert.equal(calls.length,0);
    const invalid=await handleRequest(post({seat_no:25,target_public_id:'10000003'}),env(uid));
    assert.equal(invalid.status,400);
    const sent=await handleRequest(post(correct),env(uid));
    assert.equal(sent.status,201);
    assert.deepEqual(calls[0],['send',roomId,uid,'target-uid',4]);
    const adminSent=await handleRequest(post(correct),env('different-owner',true,true,true));
    assert.equal(adminSent.status,201,'assigned Room Admin may invite a real member');
    assert.deepEqual(calls[1],['send',roomId,uid,'target-uid',4]);
    const pending=await handleRequest(new Request(base,{headers}),env('different-owner'));
    assert.equal(pending.status,200);
    assert.deepEqual(calls[2],['pending',uid]);
    const response=(body)=>new Request(base+'/respond',{
      method:'POST',headers,body:JSON.stringify(body)
    });
    const bad=await handleRequest(response({seat_no:4,accept:'true'}),env('different-owner'));
    assert.equal(bad.status,400);
    const accepted=await handleRequest(response({seat_no:4,accept:true}),env('different-owner'));
    assert.equal(accepted.status,200);
    assert.equal((await accepted.json()).accepted,true);
    assert.deepEqual(calls[3],['respond',roomId,uid,4,true]);
    const declined=await handleRequest(response({seat_no:4,accept:false}),env('different-owner'));
    assert.equal(declined.status,200);
    assert.equal((await declined.json()).accepted,false);
  }finally{globalThis.fetch=previousFetch;}
});

test('mic invitations deny unauthenticated users before any database lookups',async()=>{
  const db=fakeDb();
  const response=await handleRequest(new Request(
    'https://example.test/api/v1/rooms/10000001/invitations'),{
    DB:db,FIREBASE_PROJECT_ID:project
  });
  assert.equal(response.status,401);
  assert.equal(db.calls.length,0);
});


test('room card image is publicly readable but cannot be edited without a verified login',async()=>{
  const db=fakeDb();
  const photo=Buffer.from([255,216,255,...Array(36).fill(3),255,217]);
  const prev=db.prepare.bind(db);
  db.prepare=sql=>{
    const stmt=prev(sql);
    if(sql.includes('SELECT mime,image_base64,version FROM sharika_room_covers'))
      stmt.first=async()=>({mime:'image/jpeg',image_base64:photo.toString('base64'),version:2});
    return stmt;
  };
  const path='https://example.test/api/v1/rooms/10000001/cover';
  const publicImage=await handleRequest(new Request(path,{headers:{Origin:'https://untrusted.example'}}),{DB:db,FIREBASE_PROJECT_ID:project});
  assert.equal(publicImage.status,200);
  assert.equal(publicImage.headers.get('content-type'),'image/jpeg');
  assert.equal(publicImage.headers.get('access-control-allow-origin'),'*');
  assert.deepEqual(Buffer.from(await publicImage.arrayBuffer()),photo);
  const anonymous=await handleRequest(new Request(path,{
    method:'PUT',body:JSON.stringify({image_data:'data:image/jpeg;base64,'+photo.toString('base64')})
  }),{DB:db,FIREBASE_PROJECT_ID:project});
  assert.equal(anonymous.status,401);
  assert.equal(db.calls.some(c=>c[0]==='run'),false);
});

test('room owner can upload a bounded photo and non-owners cannot change it',async()=>{
  const prevFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const actor='firebase:'+project+':secure-user';
    const room='10000001';
    const jpeg=Buffer.from([255,216,255,...Array(140000).fill(3),255,217]);
    const image_data='data:image/jpeg;base64,'+jpeg.toString('base64');
    function makeDb(owner,changes=1){
      const db=fakeDb(),prev=db.prepare.bind(db);
      db.prepare=sql=>{
        const stmt=prev(sql);
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          stmt.first=async()=>({status:'active'});
        if(sql.startsWith('SELECT * FROM sharika_rooms WHERE id=?'))
          stmt.first=async()=>({id:room,owner_id:owner});
        if(sql.startsWith('INSERT INTO sharika_room_covers'))
          stmt.run=async()=>{db.calls.push(['cover_run',sql,stmt.values]);return {meta:{changes}};};
        if(sql.startsWith('SELECT version,image_bytes FROM sharika_room_covers'))
          stmt.first=async()=>({version:2,image_bytes:jpeg.length});
        return stmt;
      };
      return db;
    }
    async function request(payload){
      return new Request('https://example.test/api/v1/rooms/'+room+'/cover',{
        method:'PUT',headers:{Authorization:'Bearer '+await token()},
        body:JSON.stringify({image_data:payload})
      });
    }
    const outsiderDb=makeDb('other-person');
    const outsider=await handleRequest(await request(image_data),{DB:outsiderDb,FIREBASE_PROJECT_ID:project});
    assert.equal(outsider.status,403);
    assert.equal(outsiderDb.calls.some(c=>c[0]==='cover_run'),false);
    const invalidDb=makeDb(actor);
    const invalid=await handleRequest(await request('data:image/png;base64,'+jpeg.toString('base64')),
      {DB:invalidDb,FIREBASE_PROJECT_ID:project});
    assert.equal(invalid.status,400);
    assert.equal(invalidDb.calls.some(c=>c[0]==='cover_run'),false);
    const ownerDb=makeDb(actor);
    const saved=await handleRequest(await request(image_data),
      {DB:ownerDb,FIREBASE_PROJECT_ID:project});
    assert.equal(saved.status,200);
    const savedBody=await saved.json();
    assert.equal(savedBody.cover_url,'https://example.test/api/v1/rooms/10000001/cover?v=2');
    assert.equal(savedBody.image_bytes,jpeg.length);
    assert.equal(ownerDb.calls.some(c=>c[0]==='cover_run'),true);
    // Full-screen themes need more detail than the old 90 KB card thumbnail.
    const hdJpeg=Buffer.alloc(230000,3);
    hdJpeg[0]=255;hdJpeg[1]=216;hdJpeg[2]=255;
    hdJpeg[hdJpeg.length-2]=255;hdJpeg[hdJpeg.length-1]=217;
    const hdDb=makeDb(actor);
    const hdSaved=await handleRequest(await request(
      'data:image/jpeg;base64,'+hdJpeg.toString('base64')),
      {DB:hdDb,FIREBASE_PROJECT_ID:project});
    assert.equal(hdSaved.status,200);
    assert.equal(hdDb.calls.find(c=>c[0]==='cover_run')[2][2],230000);
    const tooLargeJpeg=Buffer.alloc(245000,3);
    tooLargeJpeg[0]=255;tooLargeJpeg[1]=216;tooLargeJpeg[2]=255;
    tooLargeJpeg[tooLargeJpeg.length-2]=255;tooLargeJpeg[tooLargeJpeg.length-1]=217;
    const oversizeDb=makeDb(actor);
    const oversized=await handleRequest(await request(
      'data:image/jpeg;base64,'+tooLargeJpeg.toString('base64')),
      {DB:oversizeDb,FIREBASE_PROJECT_ID:project});
    assert.equal(oversized.status,413);
    assert.equal(oversizeDb.calls.some(c=>c[0]==='cover_run'),false);
    const repeat=await handleRequest(await request(image_data),
      {DB:makeDb(actor,0),FIREBASE_PROJECT_ID:project});
    assert.equal(repeat.status,429);
  }finally{globalThis.fetch=prevFetch;}
});

test('HD room wallpaper uses its own bounded image and never replaces the card thumbnail',async()=>{
  const jpeg=Buffer.from([255,216,255,...Array(120).fill(7),255,217]);
  const image_data='data:image/jpeg;base64,'+jpeg.toString('base64');
  const path='https://example.test/api/v1/rooms/10000001/theme-image';
  const unauthDb=fakeDb();
  const unauth=await handleRequest(new Request(path,{
    method:'PUT',body:JSON.stringify({image_data})
  }),{DB:unauthDb,FIREBASE_PROJECT_ID:project});
  assert.equal(unauth.status,401);
  assert.equal(unauthDb.calls.some(c=>c[0]==='run'),false);

  const prevFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const owner='firebase:'+project+':secure-user';
    function dbFor(actualOwner){
      const db=fakeDb(),previous=db.prepare.bind(db);
      db.sqlite=useThemeWriteDatabase(db,actualOwner);
      db.prepare=sql=>{
        const stmt=previous(sql);
        if(sql.includes('FROM sharika_users WHERE auth_uid'))
          stmt.first=async()=>({status:'active'});
        if(sql.startsWith('SELECT owner_id FROM sharika_rooms WHERE id=?'))
          stmt.first=async()=>({owner_id:actualOwner});
        if(sql.startsWith('SELECT image_base64 FROM sharika_room_theme_images'))
          stmt.first=async()=>({image_base64:jpeg.toString('base64')});
        if(sql.startsWith('SELECT version,image_bytes FROM sharika_room_theme_images'))
          stmt.first=async()=>db.sqlite.prepare(sql).get(...stmt.values);
        return stmt;
      };
      return db;
    }
    const publicImage=await handleRequest(new Request(path,{
      headers:{Origin:'https://untrusted.example'}
    }),{DB:dbFor(owner),FIREBASE_PROJECT_ID:project});
    assert.equal(publicImage.status,200);
    assert.equal(publicImage.headers.get('access-control-allow-origin'),'*');
    assert.equal(publicImage.headers.get('content-type'),'image/jpeg');
    assert.deepEqual(Buffer.from(await publicImage.arrayBuffer()),jpeg);

    async function save(db,payload=image_data,confirm_price=100000){
      return handleRequest(new Request(path,{
        method:'PUT',headers:{Authorization:'Bearer '+await token()},
        body:JSON.stringify({image_data:payload,confirm_price})
      }),{DB:db,FIREBASE_PROJECT_ID:project});
    }
    const outsider=dbFor('other-user');
    assert.equal((await save(outsider)).status,403);
    assert.equal(outsider.calls.some(c=>c[0]==='theme_run'),false);
    assert.equal((await save(dbFor(owner),'data:image/png;base64,'+jpeg.toString('base64'))).status,400);
    const ownDb=dbFor(owner);
    assert.equal((await save(ownDb,image_data,null)).status,409);
    const saved=await save(ownDb);
    assert.equal(saved.status,200);
    const body=await saved.json();
    assert.equal(body.theme_background_url,path+'?v=1');
    assert.equal(body.image_bytes,jpeg.length);
    const state=()=>ownDb.sqlite.prepare('SELECT coins,theme FROM sharika_users JOIN sharika_rooms ON owner_id=auth_uid').get();
    assert.deepEqual({...state()},{coins:50000,theme:'photo'});
    assert.equal((await save(ownDb)).status,200);
    const otherJpeg=Buffer.from(jpeg);otherJpeg[5]=9;
    assert.equal((await save(ownDb,'data:image/jpeg;base64,'+otherJpeg.toString('base64'))).status,429);
    assert.deepEqual({...state()},{coins:50000,theme:'photo'});
    assert.equal(ownDb.sqlite.prepare('SELECT image_base64 FROM sharika_room_theme_images').get().image_base64,jpeg.toString('base64'));
  }finally{globalThis.fetch=prevFetch;}
});

test('room listing returns only a versioned cover image URL, never image bytes',async()=>{
  const prevFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const db=fakeDb(),prev=db.prepare.bind(db);
    db.prepare=sql=>{
      const stmt=prev(sql);
      if(sql.includes('FROM sharika_users WHERE auth_uid'))
        stmt.first=async()=>({status:'active'});
      if(sql.includes('FROM sharika_rooms r ')&&
         sql.includes('LEFT JOIN sharika_room_covers c')){
        stmt.all=async()=>({results:[
          {id:'10000001',name:'Room with cover',cover_version:7},
          {id:'10000002',name:'No cover',cover_version:null}
        ]});
      }
      return stmt;
    };
    const res=await handleRequest(new Request('https://example.test/api/v1/rooms',{
      headers:{Authorization:'Bearer '+await token()}
    }),{DB:db,FIREBASE_PROJECT_ID:project});
    assert.equal(res.status,200);
    const result=await res.json();
    assert.equal(result.rooms[0].cover_url,'https://example.test/api/v1/rooms/10000001/cover?v=7');
    assert.equal(result.rooms[1].cover_url,null);
    assert.equal(JSON.stringify(result).includes('image_base64'),false);
  }finally{globalThis.fetch=prevFetch;}
});

test('profile avatar is public JPEG but only an authenticated user can upload',async()=>{
  const db=fakeDb(),jpeg=Buffer.from([255,216,255,...Array(36).fill(5),255,217]);
  const original=db.prepare.bind(db);
  db.prepare=sql=>{
    const stmt=original(sql);
    if(sql.includes('SELECT a.image_base64 FROM sharika_user_avatars'))
      stmt.first=async()=>({image_base64:jpeg.toString('base64')});
    return stmt;
  };
  const endpoint='https://example.test/api/v1/users/10000001/avatar';
  const image=await handleRequest(new Request(endpoint,{headers:{Origin:'https://untrusted.example'}}),
    {DB:db,FIREBASE_PROJECT_ID:project});
  assert.equal(image.status,200);
  assert.equal(image.headers.get('content-type'),'image/jpeg');
  assert.equal(image.headers.get('access-control-allow-origin'),'*');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),jpeg);
  const withoutLogin=await handleRequest(new Request('https://example.test/api/v1/me/avatar',{
    method:'PUT',body:JSON.stringify({image_data:'data:image/jpeg;base64,'+jpeg.toString('base64')})
  }),{DB:db,FIREBASE_PROJECT_ID:project});
  assert.equal(withoutLogin.status,401);
  assert.equal(db.calls.some(c=>c[0]==='run'),false);
});

test('profile avatar validates JPEG, persists only to own ID, and rate limits replacement',async()=>{
  const beforeFetch=globalThis.fetch;
  globalThis.fetch=certFetch;
  try{
    const userId='firebase:'+project+':secure-user';
    const jpeg=Buffer.from([255,216,255,...Array(36).fill(7),255,217]);
    const image_data='data:image/jpeg;base64,'+jpeg.toString('base64');
    function dbWithUser(changes=1){
      const db=fakeDb(),original=db.prepare.bind(db);
      let userPic=null;
      db.prepare=sql=>{
        const stmt=original(sql);
        if(sql.includes('SELECT * FROM sharika_users WHERE auth_uid'))
          stmt.first=async()=>({auth_uid:userId,public_no:10000001,name:'Guest',status:'active',pic:userPic});
        return stmt;
      };
      db.batch=async stmts=>{
        db.calls.push(['avatar_batch',stmts]);
        assert.equal(stmts.length,2);
        assert.match(stmts[0].sql,/^INSERT INTO sharika_user_avatars/);
        assert.deepEqual(stmts[0].values.slice(0,1),[userId]);
        assert.match(stmts[1].sql,/^UPDATE sharika_users SET pic=/);
        assert.equal(stmts[1].values[1],userId);
        assert.equal(stmts[1].values[2],userId);
        if(changes)userPic=stmts[1].values[0]+'2';
        return [{meta:{changes}},{meta:{changes:1}}];
      };
      return db;
    }
    const req=async payload=>new Request('https://example.test/api/v1/me/avatar',{
      method:'PUT',headers:{Authorization:'Bearer '+await token()},
      body:JSON.stringify({image_data:payload})
    });
    const invalidDb=dbWithUser();
    const invalid=await handleRequest(await req('data:image/png;base64,'+jpeg.toString('base64')),
      {DB:invalidDb,FIREBASE_PROJECT_ID:project});
    assert.equal(invalid.status,400);
    assert.equal(invalidDb.calls.some(c=>c[0]==='avatar_batch'),false);
    const goodDb=dbWithUser();
    const saved=await handleRequest(await req(image_data),{DB:goodDb,FIREBASE_PROJECT_ID:project});
    assert.equal(saved.status,200);
    assert.equal((await saved.json()).pic,'https://example.test/api/v1/users/10000001/avatar?v=2');
    assert.equal(goodDb.calls.some(c=>c[0]==='avatar_batch'),true);
    const limited=await handleRequest(await req(image_data),{
      DB:dbWithUser(0),FIREBASE_PROJECT_ID:project
    });
    assert.equal(limited.status,429);
  }finally{globalThis.fetch=beforeFetch;}
});
