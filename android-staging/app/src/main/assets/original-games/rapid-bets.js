// Keep tap identity and selected chip through retries. A packet size is not a player limit.
window.createRoundTapQueue=function({send,openRound,onStatus}){
  const waiting=[];
  let active=false,reserved=0,count=0;
  // Keep network status observable by the game without creating a floating
  // overlay or repainting the whole game for every rapid tap.
  function status(){onStatus?.(count,reserved);}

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
              // The native bridge enforces its own network timeout.
              // Never race the actual send against an extra timer: on a fast
              // async response that timer can fire first and lose the receipt.
              result=await send(body);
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
