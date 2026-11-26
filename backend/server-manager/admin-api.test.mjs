import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminHandler} from './admin-api.mjs';

test('admin API awaits registry writes and reads and enforces MFA',async()=>{
  const origin='https://admin.example';
  const url=origin+'/api/server-manager/servers';
  const row={id:'qa',host:'qa.example',services:['api']};
  let mfa=false;
  const handler=createAdminHandler({origin,
    registry:{list:async()=>[row],register:async()=>row},
    authenticate:async()=>({role:'super_admin',id:'admin',mfa})});
  assert.equal((await handler(new Request(url))).status,403);
  mfa=true;
  assert.deepEqual(await (await handler(new Request(url))).json(),{servers:[row]});
  const result=await handler(new Request(url,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(row)}));
  assert.equal(result.status,201);
  assert.deepEqual(await result.json(),{server:row});
});
