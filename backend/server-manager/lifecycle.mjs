// Provider-independent server lifecycle policy. No network or SSH side effects.
export const roles = Object.freeze(['api','voice','games','media','messaging','admin','database','backup']);
const transitions = {REGISTERED:['PROVISIONING'],PROVISIONING:['VERIFYING','QUARANTINED'],VERIFYING:['READY','QUARANTINED'],READY:['ACTIVE','DISABLED','QUARANTINED'],ACTIVE:['DRAINING','QUARANTINED'],DRAINING:['ACTIVE','DISABLED','QUARANTINED'],DISABLED:['VERIFYING'],QUARANTINED:['VERIFYING']};
export function registerServer({id,host,services}) {
 if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw Error('Invalid server ID');
 if(typeof host!=='string'||!host.length||host.length>253||!/^[a-zA-Z0-9.:-]+$/.test(host)) throw Error('Invalid host');
 if(!Array.isArray(services)||!services.length||services.some(s=>!roles.includes(s))) throw Error('Invalid services');
 return {id,host,services:[...new Set(services)],state:'REGISTERED',revision:0};
}
export function transition(server,next,{verified=false,drained=false,healthyPeers=[],expectedRevision}={}) {
 if(expectedRevision!==server.revision) throw Error('Revision conflict');
 if(!transitions[server.state]?.includes(next)) throw Error('Invalid transition');
 if(['READY','ACTIVE'].includes(next)&&verified!==true) throw Error('Verification required');
 if(next==='DRAINING'||(next==='DISABLED'&&server.state==='DRAINING')){
  if(!server.services.every(role=>healthyPeers.some(p=>p.id!==server.id&&p.state==='ACTIVE'&&p.verified===true&&p.services.includes(role)))) throw Error('No verified replacement');
 }
 if(next==='DISABLED'&&server.state==='DRAINING'&&!drained) throw Error('Drain incomplete');
 return {...server,state:next,revision:server.revision+1};
}
