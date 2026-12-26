export const OCEAN_HUNTER_FISH = [
 {id:'clownfish',name:'Clownfish',mult:2,kind:'side',speed:92,school:true},
 {id:'blue_tang',name:'Blue Tang',mult:3,kind:'side',speed:88,school:true},
 {id:'angelfish',name:'Angelfish',mult:4,kind:'side',speed:80,school:true},
 {id:'lionfish',name:'Lionfish',mult:5,kind:'side',speed:64},
 {id:'pufferfish',name:'Pufferfish',mult:6,kind:'puff',speed:56},
 {id:'sea_turtle',name:'Sea Turtle',mult:8,kind:'glide',speed:50},
 {id:'manta_ray',name:'Manta Ray',mult:10,kind:'glide',speed:62},
 {id:'octopus',name:'Octopus',mult:12,kind:'pulse',speed:42},
 {id:'lobster',name:'Lobster',mult:15,kind:'rigid',speed:48},
 {id:'silver_fish',name:'Silver Fish',mult:18,kind:'side',speed:74},
 {id:'blue_shark',name:'Blue Shark',mult:20,kind:'side',speed:70},
 {id:'orca',name:'Orca',mult:25,kind:'side',speed:58},
 {id:'great_white',name:'Great White',mult:30,kind:'side',speed:56},
 {id:'jellyfish',name:'Jellyfish',mult:40,kind:'pulse',speed:36,boss:true},
 {id:'golden_arowana',name:'Golden Arowana',mult:50,kind:'side',speed:48,boss:true},
 {id:'blue_whale',name:'Blue Whale',mult:60,kind:'side',speed:34,boss:true},
 {id:'golden_dragon',name:'Golden Dragon',mult:80,kind:'side',speed:40,boss:true},
 {id:'golden_shark',name:'Golden Shark',mult:100,kind:'side',speed:42,boss:true}
];
export const OCEAN_HUNTER_TABLES=[
 {id:'beginner',name:'Beginner',min:10,max:100,step:10},
 {id:'normal',name:'Normal',min:100,max:1000,step:100},
 {id:'vip',name:'VIP',min:1000,max:10000,step:1000}
];
const WIDTH=720,HEIGHT=1000,CLAMP=(v,a,b)=>Math.max(a,Math.min(b,v));
function rngFrom(seed){
 let x=0x9e3779b9;
 for(let i=0;i<seed.length;i++)x=Math.imul(x^seed.charCodeAt(i),0x85ebca6b);
 return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296};
}
const between=(r,a,b)=>a+r()*(b-a);
const cubic=(p,t)=>{const q=1-t;return [
 q*q*q*p[0]+3*q*q*t*p[2]+3*q*t*t*p[4]+t*t*t*p[6],
 q*q*q*p[1]+3*q*q*t*p[3]+3*q*t*t*p[5]+t*t*t*p[7]
]};
function pathLength(path){let n=0,last=cubic(path,0);for(let i=1;i<=20;i++){const p=cubic(path,i/20);n+=Math.hypot(p[0]-last[0],p[1]-last[1]);last=p;}return n;}
function makePath(fish,r){
 const half=90,dir=r()<.5,from=dir?-half:WIDTH+half,to=dir?WIDTH+half:-half;
 let y=between(r,90,740),end=CLAMP(y+between(r,-230,230),80,750);
 if(fish.kind==='pulse'){y=between(r,420,750);end=between(r,90,380);}
 return [from,y,from+(to-from)*between(r,.26,.4),CLAMP(y+between(r,-140,140),80,750),
  from+(to-from)*between(r,.6,.74),CLAMP(end+between(r,-140,140),80,750),to,end];
}
function makeOne(fish,delay,path,duration,r,uid,now){
 const p=path||makePath(fish,r),speed=fish.speed*between(r,.9,1.1);
 return {uid,id:fish.id,path:p,dur:Math.round(duration||pathLength(p)/speed*1000),t0:now+(delay||0)};
}
function makeSchool(fish,r,uid,now){
 const count=Math.round(between(r,4,7)),size=100,path=makePath(fish,r),speed=fish.speed*between(r,.95,1.05),duration=pathLength(path)/speed*1000;
 let delay=0;const out=[];
 for(let i=0;i<count;i++){
  const offset=i?between(r,-1,1)*size*1.35:0;
  if(i)delay+=between(r,.55,1.15)*size;
  const p=path.slice();
  p[1]+=offset;p[7]+=offset;p[3]+=offset+between(r,-14,14);p[5]+=offset+between(r,-14,14);
  out.push(makeOne(fish,delay/speed*1000,p,duration*between(r,.985,1.015),r,uid++,now));
 }
 return {fish:out,nextUid:uid};
}
function weightedFish(r,fish){
 const pool=fish.filter(f=>!f.boss),weights=pool.map(f=>f.school?9:Math.max(.6,7/Math.sqrt(f.mult)));
 let total=weights.reduce((a,b)=>a+b,0),v=r()*total;
 for(let i=0;i<pool.length;i++){v-=weights[i];if(v<=0)return pool[i];}
 return pool[0];
}
export function createOceanHunterWave({seed,now=Date.now(),first=false,nextUid=1,count}={}){
 if(typeof seed!=='string'||seed.length<8)throw new TypeError('seed_required');
 const r=rngFrom(seed),out=[];let uid=nextUid;
 const target=count??(first?16:22),fish=OCEAN_HUNTER_FISH.filter(f=>!f.boss);
 while(out.length<target){
  const chosen=weightedFish(r,OCEAN_HUNTER_FISH);
  if(chosen.school&&r()<.75){
   const school=makeSchool(chosen,r,uid,now);out.push(...school.fish);uid=school.nextUid;
  }else out.push(makeOne(chosen,0,null,null,r,uid++,now));
 }
 const visible=out.slice(0,target);if(first)for(const item of visible)item.t0-=Math.round(between(r,.1,.55)*item.dur);return {fish:visible,nextUid:uid};
}
export function createOceanHunterBoss({seed,now=Date.now(),nextUid=1}={}){
 if(typeof seed!=='string'||seed.length<8)throw new TypeError('seed_required');
 const r=rngFrom(seed),boss=OCEAN_HUNTER_FISH.filter(f=>f.boss);
 const weights=boss.map(f=>1000/f.mult);let total=weights.reduce((a,b)=>a+b,0),v=r()*total,chosen=boss[0];
 for(let i=0;i<boss.length;i++){v-=weights[i];if(v<=0){chosen=boss[i];break;}}
 const delay=3000,fish=makeOne(chosen,delay,null,null,r,nextUid,now);
 return {boss:{id:chosen.id,in:3},fish,nextUid:nextUid+1,nextBossAt:now+between(r,38000,55000)};
}
export function oceanHunterFishPosition(fish,atMs){
 const t=(atMs-fish.t0)/fish.dur;if(t<0||t>1)return null;
 const p=cubic(fish.path,t);return {x:p[0],y:p[1]+Math.sin(atMs*.0013)*2};
}
export function oceanHunterCatch(seed,fish,shot){
 if(typeof seed!=='string'||seed.length<8)throw new TypeError('seed_required');
 if(!fish||!shot||!Number.isSafeInteger(shot.amount)||shot.amount<1)throw new TypeError('invalid_catch');
 const r=rngFrom(seed+'|catch|'+shot.id+'|'+fish.uid);
 const caught=r()<.96/fish.mult;
 return {caught,uid:fish.uid,fishId:fish.id,mult:fish.mult,win:caught?Math.floor(shot.amount*fish.mult):0};
}
export function oceanHunterShotPosition(shot,atMs){
 const elapsed=Math.max(0,(atMs-shot.firedAt)/1000),distance=880*elapsed,muzzle=350;
 let x=360+Math.sin(shot.angle)*muzzle,y=872-Math.cos(shot.angle)*muzzle;
 x+=Math.sin(shot.angle)*distance;y-=Math.cos(shot.angle)*distance;
 const reflect=(v,min,max)=>{const span=max-min,raw=(v-min)%(2*span);const n=(raw+2*span)%(2*span);return min+(n<=span?n:2*span-n)};
 return {x:reflect(x,10,710),y:reflect(y,10,880)};
}
export const OCEAN_HUNTER_RULES={fireRate:{normal:3.2,fast:6},maxBullets:20,bulletSpeed:880,bulletLife:12,maxBetPerShot:10000};
