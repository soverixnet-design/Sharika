import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');

test('Star 777 Pro receives the redeemed Sharika game session as its Lumen launch token',()=>{
 const start=source.indexOf("if(bridge&&isPrivateCenter&&STAR_GAME_IDS.has(game.id))");
 const end=source.indexOf("   // In-room games use only the existing",start);
 assert.ok(start>=0&&end>start,'Star game launch branch must exist');
 const branch=source.slice(start,end);
 assert.match(branch,/if\(game\.id==='star-777-pro'\)/);
 assert.match(branch,/redeemed\.game_session/);
 assert.match(branch,/url\.searchParams\.set\('token',redeemed\.game_session\)/);
 assert.match(branch,/\^\[A-Za-z0-9_-\]\{43\}\$/);
});
