import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

// Stay below the R2 upload API's 300 MB hard limit.
const MAX_BYTES = 275_000_000;
const targets = {
  staging: { db: 'b2c62252-12a5-4740-90c7-01a536d9a39a', bucket: 'sharika-d1-staging-private-backups' },
  production: { db: '44425c0a-c691-4e39-a11a-a6e29089d1a3', bucket: 'sharika-d1-private-backups' },
};
const digest = (b) => createHash('sha256').update(b).digest('hex');

async function limitedBody(response, phase) {
  if (!response.ok || !response.body) throw new Error(phase + ': HTTP ' + response.status);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error(phase + ': over safety size limit');
    chunks.push(chunk);
  }
  if (!size) throw new Error(phase + ': empty body');
  return Buffer.concat(chunks, size);
}

export async function privateBackup(env, request = fetch, wait = sleep) {
  const name = env.SHARIKA_BACKUP_TARGET;
  const target = Object.hasOwn(targets, name) ? targets[name] : null;
  if (!target || env.SHARIKA_PRIVATE_BACKUP_ENABLED !== 'true' || env.GITHUB_REF !== 'refs/heads/main') {
    throw new Error('Backup not explicitly enabled for a valid target on main');
  }
  const exportToken = env.SHARIKA_D1_EXPORT_TOKEN, r2 = env.SHARIKA_R2_BACKUP_TOKEN;
  if (!exportToken || !r2 || exportToken === r2 ||
      !/^\d+$/.test(env.GITHUB_RUN_ID ?? '') || !/^\d+$/.test(env.GITHUB_RUN_ATTEMPT ?? '')) {
    throw new Error('Two separate backup credentials and a valid run ID are required');
  }
  const api = 'https://api.cloudflare.com/client/v4/accounts/d81cf7c48fb9b36d468cb0a08720cd74';
  const bucket = '/r2/buckets/' + target.bucket;
  const exportPath = '/d1/database/' + target.db + '/export';
  const send = (url, { timeout = 90_000, ...opts } = {}) => request(url, {
    ...opts, redirect: 'error', signal: AbortSignal.timeout(timeout),
  });
  const apiRequest = (path, token, opts = {}) => send(api + path, {
    ...opts, headers: { Authorization: 'Bearer ' + token, ...opts.headers },
  });
  const json = async (path, token, phase, opts) => {
    const response = await apiRequest(path, token, opts);
    if (!response.ok) throw new Error(phase + ': HTTP ' + response.status);
    const j = await response.json();
    if (j.success !== true || !j.result) throw new Error(phase + ': unexpected API result');
    return j.result;
  };

  const domains = async () => {
    const [managed, custom] = await Promise.all([
      json(bucket + '/domains/managed', r2, 'Read managed domain'),
      json(bucket + '/domains/custom', r2, 'Read custom domains'),
    ]);
    if (managed.enabled !== false || !Array.isArray(custom.domains) || custom.domains.length !== 0) {
      throw new Error('R2 privacy check failed; no upload');
    }
  };

  await domains();
  const poll = (bookmark) => json(exportPath, exportToken, 'D1 export', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ output_format: 'polling', ...(bookmark ? { current_bookmark: bookmark } : {}) }),
  });
  let state = await poll();
  const bookmark = state.at_bookmark;
  for (let i = 0; state.status !== 'complete' && i < 90; i++) {
    if (state.status !== 'active' || state.success === false || !bookmark) throw new Error('D1 export failed');
    await wait(3000);
    state = await poll(bookmark);
  }
  const signedUrl = state.result?.signed_url;
  if (state.status !== 'complete' || state.success !== true || !signedUrl) throw new Error('D1 export not completed');
  const url = new URL(signedUrl);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid D1 download address');
  const dump = await limitedBody(await send(url, { timeout: 180_000 }), 'Download SQL');
  const head = dump.subarray(0, 2048).toString('utf8');
  if (!/^\s*(?:PRAGMA|CREATE|INSERT|BEGIN|--)/i.test(head)) throw new Error('Unrecognized SQL dump; no upload');
  await domains();
  const key = name + '-' + new Date().toISOString().slice(0, 10)
      + '-' + env.GITHUB_RUN_ID + '-' + env.GITHUB_RUN_ATTEMPT + '.sql';
  const path = bucket + '/objects/' + key;
  const uploaded = await apiRequest(path, r2, {
    method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: dump, timeout: 180_000,
  });
  if (!uploaded.ok) throw new Error('R2 upload failed: HTTP ' + uploaded.status);
  const retrieved = await limitedBody(await apiRequest(path, r2, { timeout: 180_000 }), 'Verify R2 snapshot');
  if (digest(retrieved) !== digest(dump)) throw new Error('R2 snapshot verification failed');
  return { target: name, key, bytes: dump.length };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { target, bytes } = await privateBackup(process.env);
    console.log('Verified private ' + target + ' backup (' + bytes + ' bytes).');
  } catch {
    // Don't print tokens, SQL, response bodies, or provider-signed URLs.
    console.error('Private D1 backup failed. Check enable flag, separate credentials, R2 privacy and D1 export permissions.');
    process.exitCode = 1;
  }
}
