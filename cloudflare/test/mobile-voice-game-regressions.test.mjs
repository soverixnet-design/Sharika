import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const browser=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
const games=readFileSync(new URL('../../hosted-game-center/web/app.js',import.meta.url),'utf8');
function section(source,first,next) {
  const a=source.indexOf(first);
  const b=source.indexOf(next,a+1);
  assert.ok(a>=0&&b>a);
  return source.slice(a,b);
}

test('reuse rejects a closed or ICE-failed receiver even before any speakers publish',()=>{
  const context=createContext({});
  runInContext(section(browser,'  function sfuReceiverReusable','  function scheduleVoiceRetry'),context);
  context.state={canPublish:false,subscribed:new Set(),receivePC:{connectionState:'closed',iceConnectionState:'closed'}};
  assert.equal(runInContext('sfuReceiverReusable(state)',context),false);
  assert.equal(runInContext('sfuTransportHealthy(state)',context),false);
  context.state.receivePC={connectionState:'new',iceConnectionState:'failed'};
  assert.equal(runInContext('sfuTransportHealthy(state)',context),false);
  context.state.receivePC={connectionState:'new',iceConnectionState:'new'};
  assert.equal(runInContext('sfuTransportHealthy(state)',context),true);
  context.state.subscribed.add('test-remote-track');
  assert.equal(runInContext('sfuTransportHealthy(state)',context),false);
  context.state.receivePC={connectionState:'connected',iceConnectionState:'connected'};
  assert.equal(runInContext('sfuTransportHealthy(state)',context),true);
});

test('winner banner keys use the result round, never the active betting round',()=>{
  const keys=[];
  const context=createContext({bridge:true,showWinner(winner,key){keys.push([winner.win,key]);}});
  runInContext(section(games,' function showServerWinners',' function showSoloSpinWinner'),context);
  const run=data=>context.showServerWinners({id:'greedy-classic'},data);
  const winner={public_id:'9901',name:'QA winner',win:125};
  run({round:{round_no:2},previous_result:{winners:[winner]}});
  assert.deepEqual(keys,[]);
  run({round:{round_no:2},previous_result:{round_no:1,winners:[winner]}});
  run({round:{round_no:3},current_result:{round:'r-2',top:[{...winner,win:350}]}});
  assert.deepEqual(keys,[[125,'greedy-classic:1:9901:125'],[350,'greedy-classic:r-2:9901:350']]);
});

test('a late game receipt refreshes the same account wallet without messaging a closed frame',async()=>{
  for(const [closed,changeAccount,expected] of [
    [false,false,['wallet','sharika:original-response']],
    [true,false,['wallet']],
    [true,true,[]],
  ]){
    const actions=[];
    const context=createContext({actions,closed,changeAccount,reloadWallet:async()=>actions.push('wallet')});
    runInContext(`
      let session={user:{id:'qa-a'}};
      const target={postMessage(value){actions.push(value.type);}};
      let currentGameFrame={item:{id:'greedy-classic'},element:{contentWindow:target}};
      const overlay={classList:{contains:()=>true}};
      const api=async()=>{
        if(closed)currentGameFrame=null;
        if(changeAccount)session={user:{id:'qa-b'}};
        return {round_no:2};
      };
    `+section(browser,'    const onOriginalGameMessage=async function(event){',"    view.addEventListener('message',onOriginalGameMessage);"),context);
    await runInContext(`onOriginalGameMessage({source:target,data:{
      type:'sharika:original-request',id:1,game:'greedy-classic',action:'bet',method:'POST'
    }})`,context);
    assert.deepEqual(actions,expected);
  }
});

test('all hosted round engines display named positive winners, not zero or an older round',()=>{
  const keys=[];
  const context=createContext({bridge:true,showWinner(winner,key){keys.push(key);}});
  runInContext(section(games,' function showServerWinners',' function showSoloSpinWinner'),context);
  const old={round_no:2,top_winners:[{public_id:'5',name:'Old',win:400}]};
  const valid=[{public_id:'1',name:'Zero',win:0},{public_id:'2',name:'A',total_win:35},
    {userId:'3',name:'B',win:5}];
  for(const id of ['greedybaby','food-deluxe','greedy-wheel','greedy-classic','sovera-gaddy','sovera-food','night-food','jackpot-fruit','fruit-royale']){
    context.showServerWinners({id},{current_result:{round_no:3,top_winners:[]},previous_result:old});
    assert.equal(keys.length,0);
    context.showServerWinners({id},{current_result:{round_no:3,top_winners:valid},previous_result:old});
    assert.deepEqual(keys.splice(0),[id+':3:2:35',id+':3:3:5']);
  }
});
