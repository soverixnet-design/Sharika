import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
const setupStart=source.indexOf('    let verifiedGiftCatalog=[];');
const senderStart=source.indexOf("    frame.document.addEventListener('click',async event=>{",setupStart);
const senderEnd=source.indexOf('    function appendGiftChatReceipt(event){',senderStart);
assert.ok(setupStart>0 && senderStart>setupStart && senderEnd>senderStart,
  'Test must bind the actual room gift sender, not a mock implementation');
const sender=source.slice(senderStart,senderEnd);
assert.ok(sender.includes('    },true);'),'Expected actual capture-phase gift sender');
assert.doesNotMatch(sender,/\bgifts\s*\[\s*chosen\s*\]/,
  'The click callback cannot see gifts scoped inside openVerifiedGiftBox');

async function clickGift({gift={id:'crown',price_coins:1000000,tab:1,emoji:'👑'},
  recipients=['10000003'],self='10000003',coins=103488026731,quantity=1}={}){
  const requests=[],toasts=[],actions=[];
  let listener;
  let requestCounter=0;
  const button={disabled:false,isConnected:true};
  const balance={coins,xp:0};
  const frame={
    gsel:0,qty:quantity,S:{},seats:[],G:[],
    document:{addEventListener(type,fn,capture){
      assert.equal(type,'click');assert.equal(capture,true);listener=fn;
    }},
    __sharikaGiftRecipients:()=>recipients.slice(),
    __sharikaGiftActionUpdate:()=>actions.push('update'),
    toast:message=>toasts.push(message),
    close:()=>actions.push('closed')
  };
  const sandbox={
    frame,session:{},profile:{public_id:self},room:{id:'10000001'},
    verifiedGiftCatalog:[gift],queuedGifts:0,giftQueue:Promise.resolve(),pendingGiftRequest:null,
    balance,window:{cur:{id:'10000001'}},
    nextWalletRequestId:()=> 'gift:scope-test:'+(++requestCounter),
    errText:error=>String(error?.message||error),
    pollGiftEvents:async()=>{},
    refreshWalletAfterConfirmedTransaction:async()=>{balance.coins=coins-quantity*gift.price_coins*recipients.length;},
    api:async(method,path,body)=>{
      requests.push({method,path,body});
      if(method==='GET' && path==='/wallet')return {coins};
      if(method==='POST' && path==='/rooms/10000001/gifts')return {
        spent_coins:quantity*gift.price_coins*body.recipient_public_ids.length,
        gift:{emoji:gift.emoji},coins:coins-quantity*gift.price_coins*recipients.length
      };
      throw Error('Unexpected API request '+method+' '+path);
    }
  };
  runInNewContext(sender,sandbox,{timeout:2000,filename:'real-room-gift-click-listener.js'});
  assert.equal(typeof listener,'function','Actual send-click listener was not registered');
  await listener({
    target:{closest:selector=>selector==='#snd'?button:null},
    preventDefault(){},stopImmediatePropagation(){}
  });
  return {requests,toasts,actions,balance,button};
}

test('Royal Crown self-gift reaches verified POST without ReferenceError',async()=>{
  const result=await clickGift();
  const posts=result.requests.filter(r=>r.method==='POST');
  assert.equal(posts.length,1);
  assert.equal(posts[0].path,'/rooms/10000001/gifts');
  assert.equal(posts[0].body.gift_id,'crown');
  assert.equal(posts[0].body.quantity,1);
  assert.deepEqual(Array.from(posts[0].body.recipient_public_ids),['10000003']);
  assert.ok(result.toasts.some(t=>t.includes('Gift sent to 1 members')),result.toasts.join('; '));
  assert.ok(!result.toasts.some(t=>t.includes('not defined')),result.toasts.join('; '));
  assert.equal(result.balance.coins,103488026731-1000000);
  assert.equal(result.button.disabled,false);
});

test('Lucky gift cannot be sent to oneself and never calls POST',async()=>{
  const result=await clickGift({gift:{id:'lucky',price_coins:200,tab:2,emoji:'🍀'}});
  assert.equal(result.requests.filter(r=>r.method==='POST').length,0);
  assert.ok(result.toasts.some(t=>t.includes('Lucky Gift cannot be sent to yourself')));
});

test('All select of 25 online recipients sends 20+5 verified batches',async()=>{
  const recipients=Array.from({length:25},(_,i)=>String(10000011+i));
  const result=await clickGift({recipients,self:'10000003',quantity:1});
  const posts=result.requests.filter(r=>r.method==='POST');
  assert.equal(posts.length,2);
  assert.deepEqual(posts.map(x=>x.body.recipient_public_ids.length),[20,5]);
  assert.equal(new Set(posts.map(x=>x.body.request_id)).size,2);
  assert.ok(result.toasts.some(t=>t.includes('Gift sent to 25 members')),result.toasts.join('; '));
});

test('Insufficient balance stops multi-batch sends before any coin debit request',async()=>{
  const result=await clickGift({coins:500000,recipients:Array.from({length:21},(_,i)=>String(10000100+i))});
  assert.equal(result.requests.filter(r=>r.method==='POST').length,0);
  assert.ok(result.toasts.some(t=>t.includes('Not enough coins')));
});
