import {registerServer,transition} from './lifecycle.mjs';
// Adapter for Node SQLite DatabaseSync; caller must enforce super-admin authentication.
export function createRegistry(db) {
 const decode=r=>r&&({id:r.id,host:r.host,services:JSON.parse(r.services_json),state:r.state,revision:r.revision});
 const get=id=>decode(db.prepare('SELECT * FROM managed_servers WHERE id=?').get(id));
 function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
 function audit(id,actor,action,from,to){db.prepare('INSERT INTO server_manager_audit(server_id,actor_id,action,from_state,to_state) VALUES(?,?,?,?,?)').run(id,actor,action,from,to);}
 function actorCheck(actor){if(typeof actor!=='string'||!actor.trim())throw Error('Actor required');}
 return {
 get,
 list:()=>db.prepare('SELECT * FROM managed_servers ORDER BY id').all().map(decode),
 register(input,actor){actorCheck(actor);const s=registerServer(input);return transaction(()=>{db.prepare('INSERT INTO managed_servers(id,host,services_json,state,revision) VALUES(?,?,?,?,?)').run(s.id,s.host,JSON.stringify(s.services),s.state,s.revision);audit(s.id,actor,'REGISTER',null,s.state);return s;});},
 // Evidence must originate from a trusted provisioning/health controller, never browser input.
 change(id,next,evidence,actor){actorCheck(actor);return transaction(()=>{const s=get(id);if(!s)throw Error('Unknown server');const n=transition(s,next,evidence);const r=db.prepare('UPDATE managed_servers SET state=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND revision=?').run(n.state,n.revision,id,s.revision);if(Number(r.changes)!==1)throw Error('Revision conflict');audit(id,actor,'TRANSITION',s.state,n.state);return n;});}
 };
}
