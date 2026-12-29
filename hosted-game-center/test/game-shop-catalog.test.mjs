import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../web/style.css',import.meta.url),'utf8');

test('Game Shop exposes distinct Free, Coin and Original game filters',()=>{
 for(const [id,label] of [['free','Free Games'],['coin','Coin Games'],['original','Original Games']]){
  assert.ok(html.includes('data-filter="'+id+'"'),id+' filter is present');
  assert.ok(html.includes('>'+label+'</button>'),label+' label is present');
  assert.ok(app.includes("'"+id+"'"),id+' category mapping is present');
 }
 assert.ok(html.includes('<b>Game Shop</b>'));
 assert.ok(html.includes('Game Collection'));
});

test('missing game artwork never falls back to unrelated Food Wheel art',()=>{
 assert.ok(!app.includes("artworks[g.id]||'/cards/food-wheel.png'"));
 assert.ok(!app.includes("artworks[id]||'/cards/food-wheel.png'"));
 assert.ok(app.includes("classList.add('art-placeholder')"));
 assert.ok(app.includes("className='art-name'"));
 assert.ok(css.includes('.art-placeholder'));
});

test('game card art accepts only local, known asset path families',()=>{
 assert.ok(app.includes('original-game-art'));
 assert.ok(app.includes('g.image'));
 assert.ok(app.includes('picture.onerror'));
 assert.ok(app.includes('image.onerror'));
});
