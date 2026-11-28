// Framework-neutral admin endpoint. Authentication is deliberately fail-closed.
// authenticate(request) must validate a fresh, MFA-backed super-admin session.
// No lifecycle transition or SSH credential submission is exposed here.
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
export function createAdminHandler({registry,authenticate,origin}){
 if(!registry||typeof authenticate!=='function'||typeof origin!=='string'||new URL(origin).origin!==origin)throw Error('Missing admin configuration');
 return async function handle(request){
  const path=new URL(request.url).pathname;
  if(path!=='/api/server-manager/servers')return json({error:'Not found'},404);
  let user;
  try{user=await authenticate(request);}catch{return json({error:'Unauthorized'},401);}
  if(!user||user.role!=='super_admin'||user.mfa!==true||typeof user.id!=='string'||!user.id.trim())return json({error:'Forbidden'},403);
  if(request.method==='GET')return json({servers:await registry.list()});
  if(request.method!=='POST')return json({error:'Method not allowed'},405);
  if(request.headers.get('origin')!==origin)return json({error:'Origin mismatch'},403);
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return json({error:'JSON required'},415);
  let body;
  try{
   const reader=request.body?.getReader();if(!reader)throw Error();
   let size=0;const chunks=[];
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return json({error:'Request too large'},413);}chunks.push(value);}
   const buf=new Uint8Array(size);let offset=0;for(const chunk of chunks){buf.set(chunk,offset);offset+=chunk.length;}
   body=JSON.parse(new TextDecoder().decode(buf));
   if(!body||Object.keys(body).some(k=>!['id','host','services'].includes(k)))throw Error();
   return json({server:await registry.register(body,user.id)},201);
  }catch{return json({error:'Invalid or duplicate registration'},400);}
 };
}
