import assert from 'node:assert/strict';

const BASE = new URL(process.env.ORIGINAL_GAME_ASSET_BASE || 'https://sharika-games-demo-18.soverixnet.workers.dev');
const GAMES = [
  'greedy','geyzargreedy','roulette','lucky77','teenpatti','crashrocket','kurdishwolf',
  'arabnations','luckywheel','b45','oceanhunter','mrmar','kurdistanbridge',
  'egyptianqueen','blackbeard','zeustreasures','gateszagros','kawayasngar'
];
const timeoutMs = 25000;
const failures = [];
const warnings = [];
const results = [];

async function fetchAsset(url, label) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'Sharika-Original-18-Staging-Asset-QA/1.0', accept: '*/*' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!response.ok || bytes.length === 0) {
    const sample = new TextDecoder().decode(bytes.slice(0, 180)).replace(/\s+/g, ' ');
    throw new Error(label + ': HTTP ' + response.status + (sample ? ' · ' + sample : ''));
  }
  return { response, bytes };
}

function refsFromHtml(html, pageUrl, slug) {
  const refs = [];
  const pattern = /<(script|link|img|audio|source|video|iframe|embed|object)\b[^>]*?>/gi;
  let match;
  while ((match = pattern.exec(html))) {
    const tag = match[1].toLowerCase();
    const attr = tag === 'link' ? 'href' : 'src';
    const value = /\b(?:src|href)\s*=\s*["']([^"']+)["']/i.exec(match[0])?.[1];
    if (!value || /^(?:data:|javascript:|mailto:|#|blob:)/i.test(value)) continue;
    let url;
    try { url = new URL(value, pageUrl); } catch { continue; }
    if (url.origin !== BASE.origin && url.hostname !== 'www.dubluv.com') {
      const note = slug + ': external ' + tag + ' dependency ' + url.href;
      if (tag === 'iframe' || tag === 'script' || (tag === 'link' && /stylesheet/i.test(match[0]))) failures.push(note);
      else warnings.push(note);
      continue;
    }
    const prefix = '/play/' + slug + '/';
    if (!url.pathname.startsWith(prefix)) {
      if (url.pathname.startsWith('/play/' + slug)) {
        url.pathname = prefix + url.pathname.slice(('/play/' + slug).length).replace(/^\//, '');
      } else if (url.origin === BASE.origin || url.hostname === 'www.dubluv.com') {
        url.pathname = prefix + url.pathname.replace(/^\//, '');
      }
    }
    url.protocol = BASE.protocol;
    url.host = BASE.host;
    refs.push({ tag, url, critical: tag === 'script' || tag === 'iframe' || (tag === 'link' && /stylesheet/i.test(match[0])) });
  }
  return refs;
}

async function checkGame(slug) {
  const pageUrl = new URL('/play/' + slug + '/index.html', BASE);
  const { response, bytes } = await fetchAsset(pageUrl, slug + ' index.html');
  const html = new TextDecoder().decode(bytes);
  if (slug === 'kurdistanbridge' || slug === 'mrmar') console.log('ORIGINAL_GAME_PAGE_SAMPLE ' + slug + ' ' + html.slice(0,900).replace(/\s+/g, ' '));
  assert.match(response.headers.get('content-type') || '', /text\/html|application\/xhtml/i,
    slug + ' index must be HTML');
  assert.match(html, /<html[\s>]/i, slug + ' index must contain an HTML document');
  assert.doesNotMatch(html, /Asset missing from Cloudflare storage/i,
    slug + ' returned the asset-missing fallback');

  if (slug === 'kurdistanbridge' || slug === 'mrmar') {
    const scriptPaths = refsFromHtml(html, pageUrl, slug)
      .filter(item => item.tag === 'script').map(item => item.url.pathname);
    console.log('ORIGINAL_GAME_SCRIPT_PATHS ' + slug + ' ' + JSON.stringify(scriptPaths));
    const inspectFiles = slug === 'kurdistanbridge' ? ['js/server.js','js/game.js'] : ['js/game.js'];
    for (const relative of inspectFiles) {
      try {
        const { bytes: sourceBytes } = await fetchAsset(new URL('/play/' + slug + '/' + relative, BASE), slug + ' ' + relative);
        const source = new TextDecoder().decode(sourceBytes);
        const markers = [...new Set((source.match(/API|startRun|endRun|leaderboard|host_init|WebSocket|socket|cashout|trace/gi) || []).map(x => x.toLowerCase()))];
        const snippets = source.split(/\\r?\\n/).filter(line => /API|startRun|endRun|leaderboard|host_init|WebSocket|socket|cashout|trace/i.test(line)).slice(0, 12);
        console.log('ORIGINAL_GAME_CLIENT_MARKERS ' + slug + ' ' + relative + ' ' + JSON.stringify(markers));
        if (snippets.length) console.log('ORIGINAL_GAME_CLIENT_SNIPPETS ' + slug + ' ' + relative + ' ' + JSON.stringify(snippets));
        if (relative === 'js/server.js') console.log('ORIGINAL_GAME_SERVER_TAIL ' + slug + ' ' + source.slice(-650).replace(/\\s+/g, ' '));
      } catch (error) {
        failures.push(slug + ' ' + relative + ': ' + String(error.message || error));
      }
    }
  }
  const refs = refsFromHtml(html, pageUrl, slug);
  const unique = [...new Map(refs.map(item => [item.url.href, item])).values()];
  const assetResults = await Promise.all(unique.map(async item => {
    try {
      const { response: assetResponse, bytes: assetBytes } = await fetchAsset(item.url, slug + ' ' + item.tag + ' ' + item.url.pathname);
      return { ok: true, tag: item.tag, critical: item.critical, bytes: assetBytes.length, status: assetResponse.status };
    } catch (error) {
      if (item.critical) failures.push(String(error.message || error));
      else warnings.push(String(error.message || error));
      return { ok: false, tag: item.tag, critical: item.critical };
    }
  }));
  const criticalCount = unique.filter(item => item.critical).length;
  const criticalOk = assetResults.filter(item => item.critical && item.ok).length;
  results.push({ game: slug, pageBytes: bytes.length, directAssets: unique.length, criticalAssets: criticalCount, criticalOk });
  console.log('ORIGINAL_GAME_ASSET_OK ' + slug + ' page=' + bytes.length + 'B assets=' + unique.length + ' critical=' + criticalOk + '/' + criticalCount);
}

for (const slug of GAMES) {
  try {
    await checkGame(slug);
  } catch (error) {
    failures.push(slug + ': ' + String(error.message || error));
    console.error('ORIGINAL_GAME_ASSET_FAIL ' + slug + ': ' + String(error.message || error));
  }
}

console.log(JSON.stringify({ checked: GAMES.length, passed: results.length, failures, warnings: warnings.slice(0, 40), results }, null, 2));
if (failures.length) process.exitCode = 1;
