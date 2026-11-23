import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const assets=resolve(root,'android-staging/app/src/main/assets');
const files={
  'welcome-new-user-frame.gif':'44d05a02a6d2758441e31f1cb95d2bc00de6e06c8f49d9fd8e4a0d0fddf0ba9d',
  'welcome-new-user-amethyst-frame.gif':'2d629fafed383a75ddb50b6f7a4c31376a5dbf6da44eba7eabdc8e4b906a757f',
  'welcome-new-user-tag.gif':'958c9f4cf1c82fa872df19501974c2a114a60acb39598d70bab5fde9a687d4ee',
  'welcome-new-user-medal.gif':'2a33008c8e8d6e90d6cf67495b1956d2055714879d272631a3b7ddf6f4233f60',
  'coin-fire-phoenix-frame.gif':'f4335c3e5424f2f7eedbe577fc81fd4caaf8eabb10fbd060d084e103f39cf2b0',
  'coin-diamond-glow-frame.gif':'ec0a6d55410ddc56b8030be073a017e571a29d0bd3b1942556b246d5d38bc57f',
  'coin-celestial-dragon-frame.gif':'60bfaa733bc6885c040c4e580605146e71cab3a74117306215fce083f3fde0c3',
  'coin-royal-gold-frame.gif':'1475bf4b0c58447434e1e9f258bbd2ee4c7f7b90f0d4e4df1963d735dff56752'
};

test('bundled GIFs exactly match supplied animations',()=>{
  assert.equal(Object.keys(files).length,8);
  for(const [name,expected] of Object.entries(files)){
    const data=readFileSync(resolve(assets,name));
    assert.equal(data.toString('ascii',0,6),'GIF89a',name);
    assert.equal(createHash('sha256').update(data).digest('hex'),expected,name);
    assert.ok(data.length>500_000,name);
    assert.ok(data.readUInt16LE(6)>=360&&data.readUInt16LE(8)>=360,name);
  }
});

test('Android profile, entry and claim modal select the uploaded GIFs',()=>{
  const bridge=readFileSync(resolve(root,'android-staging/staging-connection.js'),'utf8');
  const claim=readFileSync(resolve(assets,'welcome-new-user.js'),'utf8');
  for(const file of [
    'welcome-new-user-frame.gif','welcome-new-user-amethyst-frame.gif',
    'welcome-new-user-medal.gif','welcome-new-user-tag.gif'
  ])assert.ok(bridge.includes(file),'bridge missing '+file);
  for(const id of ['royal-gold','diamond-glow','fire-phoenix','celestial-dragon'])
    assert.ok(bridge.includes(id),'coin GIF selector missing '+id);
  assert.ok(bridge.includes("if(seatImage||/\\.(?:svg|gif)"),'GIF must render as img, not CSS background');
  assert.ok(claim.includes("image.src = './welcome-new-user-' + src + '.gif'"));
  assert.ok(claim.includes("card('frame','amethyst-frame'"));
  assert.ok(claim.includes("card('medal','medal'"));
});
