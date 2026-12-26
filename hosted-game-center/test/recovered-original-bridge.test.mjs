import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  ARAB_NATIONS_BRIDGE,
  recoveredOriginalBridgeForPath
} from '../src/recovered-original-bridges.mjs';

test('Arab Nations bridge is served only for its private game bridge path',()=>{
  assert.equal(recoveredOriginalBridgeForPath('/games/arabnations/js/bridge.js'),ARAB_NATIONS_BRIDGE);
  assert.equal(recoveredOriginalBridgeForPath('/games/roulette/js/bridge.js'),null);
});

test('Arab Nations bridge is valid JavaScript and cannot fall back to demo mode',()=>{
  assert.doesNotThrow(()=>new vm.Script(ARAB_NATIONS_BRIDGE));
  assert.match(ARAB_NATIONS_BRIDGE,/sharika:original-request/);
  assert.match(ARAB_NATIONS_BRIDGE,/game:"arabnations"/);
  assert.match(ARAB_NATIONS_BRIDGE,/mode:function\(\)\{return "server";\}/);
  assert.doesNotMatch(ARAB_NATIONS_BRIDGE,/LocalServer|Math\.random|mode:function\(\)\{return "demo";\}/);
  assert.match(ARAB_NATIONS_BRIDGE,/players_request/);
  assert.match(ARAB_NATIONS_BRIDGE,/requestId:requestId/);
});
