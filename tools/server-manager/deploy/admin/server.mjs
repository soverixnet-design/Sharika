// Node 24 adapter for the same admin Worker, bound only to this VPS's local recovery API.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const root=new URL('../../../../',import.meta.url);
const assets=new Map([
 ['./admin-index.html','admin/index.html'],['./admin-connection.txt','admin/connection.js'],
 ['./vps-onboarding.txt','cloudflare/src/vps-onboarding.txt']
]);
const entry=new URL('cloudflare/src/admin-frontend-worker.mjs',root).href;
const hooks=registerHooks({resolve(spec,context,next){
  if(context.parentURL===entry&&assets.has(spec)){
    const text=readFileSync(new URL(assets.get(spec),root),'utf8');
    return {url:'data:text/javascript;base64,'+Buffer.from('export default '+JSON.stringify(text)).toString('base64'),shortCircuit:true};
  }
  return next(spec,context);
}});
const {default:admin}=await import(entry);
hooks.deregister();
export async function startAdmin(settings){
 const origin=new URL(settings.ADMIN_ORIGIN).origin;
 const writable=settings.VPS_WRITER==='enabled';
 const {database}=await import(pathToFileURL(resolve(settings.RECOVERY_ROOT,'backend/vps/sqlite.mjs')).href);
 const db=database(settings.VPS_DATABASE,{readOnly:!writable});
 const env={ADMIN_ON_VPS:true,STAGING_DB:db,SHARIKA_API:{fetch(req){
   const target=new URL(req.url);
   const url='http://127.0.0.1:'+Number(settings.API_PORT||8795)+target.pathname+target.search;
   return fetch(url,{method:req.method,headers:req.headers,body:req.body,duplex:'half',redirect:'error',signal:req.signal});
 }}};
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,origin);
   if(url.origin!==origin){res.writeHead(400).end();return;}
   const mutation=!['GET','HEAD'].includes(req.method);
   if(mutation&&!writable){res.writeHead(503).end('Backup admin is read-only');return;}
   const request=new Request(url,{method:req.method,headers:req.headers,...(mutation?{body:Readable.toWeb(req),duplex:'half'}:{})});
   const result=await admin.fetch(request,env);
   res.writeHead(result.status,Object.fromEntries(result.headers));
   if(result.body)await pipeline(Readable.fromWeb(result.body),res);else res.end();
  }catch{if(!res.headersSent)res.writeHead(503);res.end();}
 });
 server.once('close',()=>db.close());
 return server.listen(Number(settings.ADMIN_PORT??8796),'127.0.0.1');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await startAdmin(process.env);
