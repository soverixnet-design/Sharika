// Upload seven locally processed gifts to the isolated staging R2 bucket.
// Requires wrangler authenticated to the authorized Cloudflare account.
// Usage: node scripts/upload-seven-special-gifts.mjs /path/to/extracted/sharika_gifts_processed <staging-r2-bucket>
// Deliberately does NOT change D1, activate gifts, or touch production.
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const [root,bucket]=process.argv.slice(2);
if(!root||!bucket)throw Error('Provide extracted media directory and staging R2 bucket');
if(!/^[a-z0-9][a-z0-9-]{1,61}$/.test(bucket)||!bucket.includes('staging'))throw Error('Staging bucket required');
const gifts=[['20143',50000],['20144',75000],['20146',125000],['20150',175000],['20154',250000],['20153',600000],['20152',1500000]];
for(const [id] of gifts)for(const ext of ['webm','mp3']){
  const path=join(root,id+'.'+ext);
  if(!existsSync(path)||readFileSync(path).length<10000)throw Error('Missing/invalid '+path);
}
for(const [id,price] of gifts){
  for(const [ext,mime] of [['webm','video/webm'],['mp3','audio/mpeg']]){
    const key='special-gifts/20261124/'+id+'.'+ext;
    const args=['r2','object','put',bucket+'/'+key,'--file',join(root,id+'.'+ext),'--content-type',mime,'--remote'];
    const r=spawnSync('npx',['--yes','wrangler',...args],{stdio:'inherit'});
    if(r.status!==0)throw Error('Upload failed '+key+'; no gifts activated');
  }
  console.log('UPLOADED',id,'price_coins',price);
}
console.log('Media upload complete; verify public delivery URL and Android alpha/sound playback BEFORE admin gift creation/activation.');
