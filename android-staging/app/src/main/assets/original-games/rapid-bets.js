// Keep tap identity and selected chip through retries. A packet size is not a player limit.
window.createRoundTapQueue=function({send,openRound,onStatus}){
  const waiting=[];
  let active=false,reserved=0,count=0;
  let indicator;
  function status(){
    onStatus?.(count,reserved);
    if(typeof document==='undefined'||!document.body)return;
    if(!indicator){
      indicator=document.createElement('output');
      // Non-blocking acknowledgement on the *same tap*, before any network reply.
      // A bet is not accepted until the server confirms its receipt.
      indicator.setAttribute('role','status');
      indicator.setAttribute('aria-live','polite');
      indicator.style.cssText='position:fixed;left:50%;bottom:12px;transform:translateX(-50%);'+
        'z-index:2147483646;background:#271c27f5;color:#fff;padding:8px 14px;'+
        'border:1px solid #ffd76a;border-radius:12px;font:600 14px/1.3 system-ui,sans-serif;'+
        'white-space:nowrap;max-width:94vw;box-sizing:border-box;pointer-events:none';
      document.body.append(indicator);
    }
    indicator.hidden=!count;
    indicator.textContent='Tap received · '+count+' awaiting server confirmation';
  }
  async function flush(){
    if(active)return;
    active=true;
    try{
      while(waiting.length){
        const round=waiting[0].round;
        const packet=[];
        while(waiting.length&&waiting[0].round===round&&packet.length<24)packet.push(waiting.shift());
        let result;
        try{
          if(!openRound(round))throw Error('betting_closed');
          const body={round_no:round,taps:packet.map(job=>job.tap)};
          for(let attempt=0;;attempt++){
            try{
              // A stalled fetch must not hold every later tap forever.
              // Retry the SAME request IDs: never create a second charge.
              let deadline;
              try {
                result=await Promise.race([
                  Promise.resolve().then(()=>send(body)),
                  new Promise((_,reject)=>{
                    deadline=setTimeout(()=>reject(Error('bet_network_timeout')),4500);
                  })
                ]);
              } finally {
                if(deadline!==undefined)clearTimeout(deadline);
              }
              if(!Number.isSafeInteger(result?.coins)||result.round_no!==round||
                 result.receipts?.length!==packet.length||result.receipts.some((r,i)=>
                   r.request_id!==packet[i].tap.request_id||(!r.error&&!Number.isSafeInteger(r.bet_id))))
                throw Error('invalid_receipt');
              break;
            }catch(error){
              const reason=String(error?.message||error);
              // Authorization, wallet, closed-round and malformed-receipt errors
              // are definitive: retrying them cannot make the bet succeed.
              if(/invalid_bet|insufficient_(coins|balance)|betting_closed|idempotency_conflict|invalid_receipt|games?_adult_only|game_not_eligible|profile_(required|unavailable)|game_disabled|invalid_json|method_not_allowed|permission_denied|forbidden/i.test(reason))
                throw error;
              // Retry the SAME 128-bit request IDs for an uncertain network
              // response. Never spend forever on a dead server: an unbounded
              // retry blocked every newer tap and the next round.
              // After a bounded recovery, ask the player to check their
              // authoritative wallet; NEVER invent a second request ID.
              if(attempt>=3||!openRound(round))
                throw Error('bet_status_unknown_check_wallet');
              onStatus?.(count,reserved,'Checking pending bets');
              await new Promise(resolve=>setTimeout(resolve,Math.min(2000,400*(attempt+1))));
            }
          }
          packet.forEach((job,i)=>{
            const receipt=result.receipts[i];
            if(receipt.error)job.reject(Error(receipt.error));
            else job.resolve({...receipt,coins:result.coins,round_no:round,myBets:result.myBets});
          });
        }catch(error){packet.forEach(job=>job.reject(error));}
        reserved-=packet.reduce((sum,job)=>sum+job.tap.amount,0);
        count-=packet.length;status();
        await Promise.resolve();
      }
    }finally{active=false;}
  }
  return function enqueue(round,pick,amount,balance){
    if(!openRound(round))return Promise.reject(Error('betting_closed'));
    if(amount>balance-reserved)return Promise.reject(Error('insufficient_coins'));
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    const request_id=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    return new Promise((resolve,reject)=>{
      waiting.push({round,tap:{pick,amount,request_id},resolve,reject});
      reserved+=amount;count++;status();
      if(!active&&waiting.length===1)setTimeout(flush,0);
    });
  };
};
