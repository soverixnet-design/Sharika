import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const activity = readFileSync(
  new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java',import.meta.url),'utf8');
const adapter = readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
const worker = readFileSync(new URL('../src/index.mjs',import.meta.url),'utf8');

test('room ranking API query is permitted by native bridge BEFORE generic query denial',()=>{
  const begin=activity.indexOf('private boolean allowedApi(');
  const guard=activity.indexOf('if (path.contains("?")) return false;',begin);
  assert.ok(begin>0 && guard>begin);
  const permitted=activity.slice(begin,guard);
  const javaPatterns=[...permitted.matchAll(
    /if \(path\.matches\("([^"]*\/contributors[^"]*)"\)\)\s*return method\.equals\("GET"\);/g
  )].map(match=>new RegExp(JSON.parse('"'+match[1]+'"')));
  assert.equal(javaPatterns.length,2,'room-ranking query routes must be before query-string denial');

  const allowed=(method,path)=>method==='GET'&&javaPatterns.some(re=>re.test(path));
  const route='/api/v1/rooms/10000001/contributors';
  for(const kind of ['riches','lucky']){
    for(const period of ['daily','weekly','monthly']){
      assert.equal(allowed('GET',route+'?period='+period+'&offset=0&kind='+kind),true);
      assert.equal(allowed('GET',route+'?period='+period+'&offset=30&kind='+kind),true);
    }
  }
  assert.equal(allowed('GET',route+'?period=weekly'),true);
  assert.equal(allowed('POST',route+'?period=weekly&offset=0&kind=riches'),false);
  assert.equal(allowed('GET',route+'?period=yearly&offset=0&kind=riches'),false);
  assert.equal(allowed('GET',route+'?period=weekly&offset=0&kind=riches&admin=true'),false);
  assert.equal(allowed('GET','/api/v1/rooms/not-an-id/contributors?period=weekly&offset=0&kind=riches'),false);
});

test('room ranking UI calls the verified Worker contributors endpoint, not an offline leaderboard',()=>{
  assert.match(adapter,/loadRankings:\(period,offset=0,kind='riches'\)=>api\('GET','\/rooms\/'\+room\.id\+/);
  assert.match(adapter,/\/contributors\?period=/);
  assert.match(worker,/action==='contributors' && request\.method==='GET'/);
  assert.match(worker,/FROM sharika_gift_transactions t/);
  assert.match(worker,/JOIN sharika_users u ON u\.auth_uid=t\.sender_uid/);
});
