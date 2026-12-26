import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../web/style.css',import.meta.url),'utf8');

test('Game Shop exposes distinct Free, Coin and Original game filters',()=>{
 for(const [id,label] of [['free','Free Games'],['coin','Coin Games'],['original','Original Games']]){
  assert.match(html,new RegExp('data-filter="'+id+'"[^>]*>'+label));
  assert.match(app,new RegExp("dataset\\.category=.*'"+id+"'"));
 }
 assert.match(html,/<b>Game Shop<\\/b>/);
 assert.match(html,/Game Collection/);
});

test('missing game artwork never falls back to unrelated Food Wheel art',()=>{
 assert.doesNotMatch(app,/artworks\\[[^\\]]+\\]\\s*\\|\\|\\s*'\\/cards\\/food-wheel\\.png'/);
 assert.match(app,/classList\\.add\\('art-placeholder'\\)/);
 assert.match(app,/className='art-name'/);
 assert.match(css,/\\.art-placeholder/);
});

test('game card art accepts only local, known asset path families',()=>{
 assert.match(app,/\\^\\\\\\/(?:cards\\|original-game-art)/);
 assert.match(app,/g\\.image/);
});
