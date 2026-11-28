import { createAdminHandler } from '../../backend/server-manager/admin-api.mjs';
import { registerServer } from '../../backend/server-manager/lifecycle.mjs';

export async function handleServerManager(request, env) {
  if (!env.SERVER_MANAGER_DB || !env.SHARIKA_API) {
    return Response.json({error: 'Server Manager staging database is not configured'}, {status: 503});
  }
  const db = env.SERVER_MANAGER_DB;
  const registry = {
    async list() {
      const {results} = await db.prepare('SELECT id,host,state,revision,services_json FROM managed_servers ORDER BY id').all();
      return results.map(({services_json,...row}) => ({...row,services: JSON.parse(services_json)}));
    },
    async register(input, actor) {
      const server = registerServer(input);
      await db.batch([
        db.prepare('INSERT INTO managed_servers(id,host,services_json) VALUES(?,?,?)').bind(server.id,server.host,JSON.stringify(server.services)),
        db.prepare("INSERT INTO server_manager_audit(server_id,actor_id,action,to_state) VALUES(?,?,'REGISTER','REGISTERED')").bind(server.id,actor)
      ]);
      return server;
    }
  };
  async function authenticate() {
    const authorization = request.headers.get('authorization') || '';
    if (!/^Bearer [^\s]+$/.test(authorization)) return null;
    const status = await env.SHARIKA_API.fetch(new Request('https://sharika-api-staging.soverixnet.workers.dev/api/v1/admin/status', {headers:{authorization}}));
    if (!status.ok) return null;
    const actor = await status.json();
    if (actor.role !== 'super' || !/^\d{8}$/.test(actor.public_id)) return null;
    // The status service verifies this same bearer before its signed claims are read.
    const encoded = authorization.slice(7).split('.')[1];
    const claims = JSON.parse(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')));
    const age = Date.now()/1000 - claims.auth_time;
    if (!Number.isSafeInteger(claims.auth_time) || age < 0 || age > 300 || !claims.firebase?.sign_in_second_factor) return null;
    return {id:'staging-super:'+actor.public_id,role:'super_admin',mfa:true};
  }
  const url = new URL(request.url);
  url.pathname = '/api/server-manager/servers';
  return createAdminHandler({origin:url.origin,registry,authenticate})(new Request(url,request));
}
