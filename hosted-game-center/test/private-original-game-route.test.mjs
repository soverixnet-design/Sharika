import test from 'node:test';
import assert from 'node:assert/strict';
import privateCenter from '../src/private-index.mjs';

const GAMES = [
  'arabnations','b45','blackbeard','crashrocket','egyptianqueen',
  'gateszagros','geyzargreedy','kawayasngar','kurdishwolf','lucky77',
  'luckywheel','oceanhunter','roulette','teenpatti','zeustreasures'
];
const TOKEN = 'a'.repeat(43);

function stagingEnv() {
  const db = {
    prepare(sql) {
      return {
        bind() { return this; },
        async first() {
          if (sql.includes('FROM sharika_center_browser_sessions')) return {auth_uid:'qa-user'};
          if (sql.includes('SELECT published FROM sharika_center_publishing')) return {published:1};
          if (sql.includes('SELECT enabled FROM sharika_game_catalog')) return {enabled:1};
          return null;
        },
        async all() { return {results:[]}; },
        async run() { return {success:true}; }
      };
    }
  };
  return {
    DB:db,
    ORIGINAL_GAME_ASSETS:{
      async fetch(request) {
        const url = new URL(request.url);
        const match = url.pathname.match(/^\/play\/([a-z0-9-]+)\/(.+)$/);
        if (!match) return new Response('asset route missing',{status:404});
        return new Response(match[2].endsWith('.html')
          ? '<!doctype html><html><body>Recovered original game '+match[1]+'</body></html>'
          : '/* original game asset */',
          {status:200,headers:{'content-type':match[2].endsWith('.html')?'text/html':'application/javascript'}});
      }
    }
  };
}

async function requestGame(game, relative) {
  const env = stagingEnv();
  const request = new Request(
    'https://sharika-private-center-staging.soverixnet.workers.dev/games/'+game+'/'+relative,
    {headers:new Headers({'cookie':'__Host-sh_center='+TOKEN})}
  );
  assert.equal(request.headers.get('cookie'),'__Host-sh_center='+TOKEN,'test session cookie must reach the worker request');
  return privateCenter.fetch(request,env);
}
test('all 15 published original games serve their recovered entry HTML through authenticated private routes',async()=>{
  for (const game of GAMES) {
    const response = await requestGame(game,'index.html');
    assert.equal(response.status,200,game+' entry route must load');
    assert.match(response.headers.get('content-type')||'',/text\/html/i,game+' must return HTML');
    assert.match(await response.text(),new RegExp('Recovered original game '+game),game+' must serve its own original asset');
  }
});

test('all 15 published original games expose server-only authenticated bridges',async()=>{
  for (const game of GAMES) {
    const response = await requestGame(game,'js/bridge.js');
    assert.equal(response.status,200,game+' bridge route must load');
    const bridge = await response.text();
    if (['b45','crashrocket','oceanhunter'].includes(game)) {
      assert.match(bridge,/sharika:original-request/,game+' bridge must route gameplay requests to the authenticated parent');
      assert.match(bridge,new RegExp('game:"'+game+'"'),game+' bridge must be bound to its own game');
    } else {
      assert.match(bridge,/mode:function\(\)\{return "server";\}/,game+' bridge must be server mode');
    }
    assert.doesNotMatch(bridge,/LocalServer|mode:function\(\)\{return "demo";\}/,game+' bridge must not fall back to demo');
  }
});

test('all 15 original game routes remain inaccessible without a private session',async()=>{
  const env = stagingEnv();
  for (const game of GAMES) {
    const request = new Request(
      'https://sharika-private-center-staging.soverixnet.workers.dev/games/'+game+'/index.html'
    );
    const response = await privateCenter.fetch(request,env);
    assert.equal(response.status,401,game+' must reject anonymous access');
  }
});
