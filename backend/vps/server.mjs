import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import worker from '../../cloudflare/src/index.mjs';
import {database} from './sqlite.mjs';
import {mediaBucket} from './media.mjs';

function limiter(max){
  const counts=new Map();let window=-1;
  return {limit({key}){
    const minute=Math.floor(Date.now()/60000);
    if(minute!==window){counts.clear();window=minute;}
    const count=(counts.get(key)||0)+1;counts.set(key,count);
    return {success:count<=max};
  }};
}
export function start(settings){
  const origin=new URL(settings.PUBLIC_ORIGIN).origin;
  const writable=settings.VPS_WRITER==='enabled';
  const db=database(settings.VPS_DATABASE,{readOnly:!writable});
  const env={...settings,DB:db,SHARIKA_ID_DB:db,SHARIKA_ENV:'staging',
    REALTIME_SFU_APP_ID:'',REALTIME_SFU_APP_SECRET:'',SHARIKA_COINS_CASH_REDEEMABLE:'false',
    SHARIKA_PLAY_BILLING_ENABLED:'false',SHARIKA_ACTION_RATE_LIMIT:limiter(120),SHARIKA_FINANCE_RATE_LIMIT:limiter(20),
    MEDIA_BUCKET:mediaBucket(settings.VPS_MEDIA_DIR,!writable)};
  const ctx={waitUntil:promise=>Promise.resolve(promise).catch(()=>console.error('Background job failed'))};
  const server=createServer(async(req,res)=>{
    try{
      if(!req.url.startsWith('/')||req.url.startsWith('//')){res.writeHead(400).end();return;}
      const url=new URL(req.url,origin);
      if(url.origin!==origin){res.writeHead(400).end();return;}
      const extended=!['GET','HEAD'].includes(req.method);
      if(!writable&&extended){res.writeHead(503,{'cache-control':'no-store'}).end('Standby is read-only');return;}
      const request=new Request(url,{method:req.method,headers:req.headers,...(extended?{body:Readable.toWeb(req),duplex:'half'}:{})});
      const response=await worker.fetch(request,env,ctx);
      res.writeHead(response.status,Object.fromEntries(response.headers));
      if(response.body)await pipeline(Readable.fromWeb(response.body),res);else res.end();
    }catch{if(!res.headersSent)res.writeHead(500);res.end();}
  });
  const timer=writable?setInterval(()=>worker.scheduled({},env,ctx),300000):null;
  server.once('close',()=>{clearInterval(timer);db.close();});
  return server.listen(Number(settings.PORT??8795),'127.0.0.1');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)start(process.env);
