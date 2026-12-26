// Server-authoritative engines for the five recovered Original slot games.
// Ported from the recovered ZEngine paytables/rules; no client RNG or demo wallet.
const LINE = {
 blackbeard:{bets:[100,200,400,1000,2000,4000,10000,20000],lines:20,maxWinX:5000,
  symbols:[['chest',[25,100,500]],['pirate',[25,70,300]],['sa',[20,50,200]],['sk',[10,30,150]],['sq',[5,20,100]],['sj',[5,20,100]],['s9',[5,20,100]]],
  wild:'wild',scatter:'free',bonus:'bonus',weights:{chest:[3,3,3,3,3],pirate:[4,4,4,4,4],sa:[6,6,6,6,6],sk:[7,7,7,7,7],sq:[9,9,9,9,9],sj:[9,9,9,9,9],s9:[9,9,9,9,9],wild:[0,4.25,4.25,4.25,0],free:[1.7,1.7,1.7,1.7,1.7],bonus:[1.5,1.5,1.5,1.5,1.5]},
  freeSpins:{3:10,4:15,5:25},freeMult:3,
  cannon:{values:[0,2,3,5,8,10,15,20,30,50],w:[28,18,14,11,8,6,4.5,2.8,1.8,1.1]},
  paylines:[[1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],[1,0,0,0,1],[1,2,2,2,1],[0,0,1,2,2],[2,2,1,0,0],[1,2,1,0,1],[1,0,1,2,1],[0,1,1,1,0],[2,1,1,1,2],[0,1,0,1,0],[2,1,2,1,2],[1,1,0,1,1],[1,1,2,1,1],[0,0,2,0,0],[2,2,0,2,2],[0,2,2,2,0]]},
 egyptianqueen:{bets:[100,200,400,1000,2000,4000,10000,20000],lines:20,maxWinX:5000,
  symbols:[['s1',[20,100,600]],['s2',[15,75,450]],['s3',[10,50,300]],['s4',[8,40,220]],['s5',[5,25,150]],['s6',[4,20,120]]],
  wild:'wild',scatter:'sc',bonus:null,weights:{s1:[8,8,8,8,8],s2:[11,11,11,11,11],s3:[14,14,14,14,14],s4:[17,17,17,17,17],s5:[18,18,18,18,18],s6:[20,20,20,20,20],wild:[0,0,4.7,4.7,4.7],sc:[3,3,3,3,3]},
  freeSpins:{3:15,4:15,5:15},retrigger:5,freeMult:2,
  paylines:[[1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],[0,0,1,2,2],[2,2,1,0,0],[1,0,0,0,1],[1,2,2,2,1],[0,1,1,1,0],[2,1,1,1,2],[1,0,1,2,1],[1,2,1,0,1],[0,0,0,1,2],[2,2,2,1,0],[1,1,0,1,2],[1,1,2,1,0],[0,1,0,1,0],[2,1,2,1,2],[1,0,2,0,1]]},
 zeustreasures:{bets:[100,200,400,1000,2000,4000,10000,20000],lines:20,maxWinX:5000,
  symbols:[['coin',[25,100,500]],['helmet',[25,70,300]],['sa',[20,50,200]],['sk',[10,30,150]],['sq',[5,20,100]],['sj',[5,20,100]],['s9',[5,20,100]]],
  wild:'wild',scatter:'free',bonus:'bonus',weights:{coin:[3,3,3,3,3],helmet:[4,4,4,4,4],sa:[6,6,6,6,6],sk:[7,7,7,7,7],sq:[9,9,9,9,9],sj:[9,9,9,9,9],s9:[9,9,9,9,9],wild:[0,4.25,4.25,4.25,0],free:[1.7,1.7,1.7,1.7,1.7],bonus:[1.5,1.5,1.5,1.5,1.5]},
  freeSpins:{3:10,4:15,5:25},freeMult:3,
  jars:{count:4,values:[5,8,10,15,20,25,40,50,80,100],w:[24,20,16,13,9,7,5,3,2,1]},
  paylines:[[1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],[1,0,0,0,1],[1,2,2,2,1],[0,0,1,2,2],[2,2,1,0,0],[1,2,1,0,1],[1,0,1,2,1],[0,1,1,1,0],[2,1,1,1,2],[0,1,0,1,0],[2,1,2,1,2],[1,1,0,1,1],[1,1,2,1,1],[0,0,2,0,0],[2,2,0,2,2],[0,2,2,2,0]]}
};
const CLUSTER_CONFIG={bets:[50,100,200,500,1000,2000,5000,10000],cols:6,rows:5,minCount:8,maxWinX:5000,
 symbols:[['crown',[10,25,50],3],['vase',[2.5,10,25],4],['ring',[2,5,15],4.6],['goblet',[1.5,2,12],5.2],['red',[1,1.5,10],7],['purple',[.8,1.2,8],7.8],['gold',[.5,1,5],8.6],['green',[.4,.9,4],9.4],['blue',[.25,.75,2],10.2]],
 scatter:{w:1.3,pays:{4:3,5:5,6:100},trigger:4,freeSpins:15,retrigger:3,extra:5},
 mult:{chanceBase:.0092,chanceFree:.0205,values:[2,3,4,5,6,8,10,12,15,20,25,50,100,250,500],w:[30,22,16,12,9,7,5,4,3,2.2,1.6,.5,.18,.05,.015]}};
const SLOT_GAMES=new Set(['blackbeard','egyptianqueen','zeustreasures','gateszagros','kawayasngar']);
const enc=new TextEncoder();
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
async function digest(s){return new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));}
async function rngFromSeed(seed){const bytes=await digest(seed),s=[0,1,2,3].map(i=>((bytes[i*4]<<24)|(bytes[i*4+1]<<16)|(bytes[i*4+2]<<8)|bytes[i*4+3])>>>0);if(s.every(x=>x===0))s[0]=0x9e3779b9;return ()=>{let t=s[3],v=s[0];s[3]=s[2];s[2]=s[1];s[1]=v;t^=t<<11;t^=t>>>8;s[0]=(t^v^(v>>>19))>>>0;return s[0]/4294967296;};}
function pick(values,weights,rnd){let total=weights.reduce((a,b)=>a+b,0),n=rnd()*total;for(let i=0;i<weights.length;i++){n-=weights[i];if(n<=0)return values[i];}return values[values.length-1];}
function lineEngine(cfg,bet,rnd){
 const ids=Object.keys(cfg.weights),pay=Object.fromEntries(cfg.symbols.map(([id,p])=>[id,p]));
 function fill(){const grid=[];for(let x=0;x<5;x++){const w=ids.map(id=>cfg.weights[id][x]),col=[];let special=false;for(let y=0;y<3;y++){let sym=pick(ids,w,rnd);while((sym===cfg.scatter||sym===cfg.bonus)&&special)sym=pick(ids,w,rnd);if(sym===cfg.scatter||sym===cfg.bonus)special=true;col.push(sym);}grid.push(col);}return grid;}
 function find(grid,sym){const cells=[];grid.forEach((col,x)=>col.forEach((v,y)=>{if(v===sym)cells.push([x,y]);}));return cells;}
 function spin(isFree){const grid=fill(),wins=[];let lineTotal=0;for(let line=0;line<cfg.paylines.length;line++){const path=cfg.paylines[line],symbols=path.map((row,x)=>grid[x][row]);let first=null;for(const sym of symbols){if(sym===cfg.scatter||sym===cfg.bonus)break;if(sym!==cfg.wild){first=sym;break;}}const sym=first||cfg.symbols[0][0];let count=0;for(const item of symbols){if(item===sym||item===cfg.wild)count++;else break;}if(count>=3&&pay[sym]){const value=pay[sym][count-3]*(bet/cfg.lines);const win={line,sym,count,pay:Math.round(value*100)/100,cells:path.slice(0,count).map((row,x)=>[x,row])};wins.push(win);lineTotal+=win.pay;}}
 const scatters=find(grid,cfg.scatter),bonusCells=cfg.bonus?find(grid,cfg.bonus):[];
 const awarded=scatters.length>=3?(isFree?(cfg.retrigger||0):(cfg.freeSpins[Math.min(5,scatters.length)]||0)):0;
 let bonus=null;if(cfg.bonus&&!isFree&&bonusCells.length>=3){const n=cfg.cannon?Math.min(5,bonusCells.length):Math.min(3,bonusCells.length-2);const values=[];for(let i=0;i<(cfg.cannon?.values? n:cfg.jars.count);i++)values.push(pick(cfg.cannon?.values||cfg.jars.values,cfg.cannon?.w||cfg.jars.w,rnd));const total=Math.round(values.slice(0,n).reduce((a,v)=>a+v*bet,0));bonus=cfg.cannon?{shots:n,values,total}:{picks:n,values,total};}
 const mult=isFree?cfg.freeMult:1,win=Math.round(lineTotal*mult+(bonus?.total||0));
 return {bet,free:isFree,grid,lines:wins,lineWin:Math.round(lineTotal*100)/100,mult,scatters,bonusCells,freeSpinsAwarded:awarded,bonus,win};
 }
 const base=spin(false),free=[];let left=base.freeSpinsAwarded,freeWin=0,steps=0;
 while(left>0&&steps++<120){const next=spin(true);if(base.win+freeWin+next.win>cfg.maxWinX*bet){next.win=Math.max(0,cfg.maxWinX*bet-base.win-freeWin);next.capped=true;}free.push(next);freeWin+=next.win;left+=next.freeSpinsAwarded-1;if(next.capped)break;}
 return {bet,base,free,freeWin:Math.round(freeWin),total:Math.round(Math.min(cfg.maxWinX*bet,base.win+freeWin))};
}
function clusterEngine(bet,rnd){
 const c=CLUSTER_CONFIG,ids=c.symbols.map(x=>x[0]).concat(['scatter']),weights=c.symbols.map(x=>x[2]).concat([c.scatter.w]);
 function cell(isFree){return rnd()<(isFree?c.mult.chanceFree:c.mult.chanceBase)?{m:pick(c.mult.values,c.mult.w,rnd)}:{s:pick(ids,weights,rnd)};}
 function fill(isFree){return Array.from({length:c.cols},()=>Array.from({length:c.rows},()=>cell(isFree)));}
 function evaluate(grid){const counts={},cells={};for(let x=0;x<c.cols;x++)for(let y=0;y<c.rows;y++){const sym=grid[x][y].s;if(!sym||sym==='scatter')continue;counts[sym]=(counts[sym]||0)+1;(cells[sym]=cells[sym]||[]).push([x,y]);}const wins=[];let total=0;for(const [sym,pays] of c.symbols){const n=counts[sym]||0;if(n<c.minCount)continue;const odds=n>=12?pays[2]:n>=10?pays[1]:pays[0];const pay=Math.round(bet*odds*100)/100;wins.push({sym,count:n,odds,pay,cells:cells[sym]});total+=pay;}return {wins,total:Math.round(total*100)/100};}
 function tumble(grid,wins,isFree){const removed={};for(const win of wins)for(const [x,y] of win.cells)removed[x+','+y]=1;const next=[],drops=[];for(let x=0;x<c.cols;x++){const kept=[];for(let y=0;y<c.rows;y++)if(!removed[x+','+y])kept.push(grid[x][y]);const count=c.rows-kept.length;drops.push(count);const fresh=Array.from({length:count},()=>cell(isFree));next.push(fresh.concat(kept));}return {grid:next,drops};}
 function mults(grid){const out=[];grid.forEach((col,x)=>col.forEach((v,y)=>{if(v.m)out.push({x,y,v:v.m});}));return out;}
 function countScatter(grid){let n=0;for(const col of grid)for(const v of col)if(v.s==='scatter')n++;return n;}
 function spin(isFree,acc=0,freeTotal=0){let grid=fill(isFree),steps=[],tumbleWin=0,loops=0;while(loops++<60){const e=evaluate(grid);if(!e.wins.length){steps.push({grid,wins:[],win:0});break;}tumbleWin+=e.total;const next=tumble(grid,e.wins,isFree);steps.push({grid,wins:e.wins,win:e.total,next:next.grid,drops:next.drops});grid=next.grid;}
 const multipliers=mults(grid),multSum=multipliers.reduce((a,x)=>a+x.v,0),scatters=countScatter(grid);
 let scatterWin=0,freeSpinsAwarded=0;if(isFree){if(scatters>=c.scatter.retrigger)freeSpinsAwarded=c.scatter.extra;}else{scatterWin=(scatters>=6?c.scatter.pays[6]:scatters===5?c.scatter.pays[5]:scatters===4?c.scatter.pays[4]:0)*bet;if(scatters>=c.scatter.trigger)freeSpinsAwarded=c.scatter.freeSpins;}
 let accAfter=acc,win;if(isFree){if(tumbleWin>0&&multSum>0)accAfter=acc+multSum;win=tumbleWin*(accAfter>0&&tumbleWin>0?accAfter:1);}else win=tumbleWin*(multSum>0&&tumbleWin>0?multSum:1);
 win+=scatterWin;let capped=false;const cap=c.maxWinX*bet;if(win+freeTotal>cap){win=Math.max(0,cap-freeTotal);capped=true;}
 return {bet,free:isFree,first:steps[0]?.grid||grid,steps,tumbleWin:Math.round(tumbleWin*100)/100,mults:multipliers,multSum,accBefore:acc,acc:accAfter,scatters,scatterWin,freeSpinsAwarded,win:Math.round(win),capped};
 }
 const base=spin(false),free=[];let left=base.freeSpinsAwarded,acc=0,freeWin=0,loops=0;while(left>0&&loops++<200){const next=spin(true,acc,freeWin);free.push(next);acc=next.acc;freeWin+=next.win;left+=next.freeSpinsAwarded-1;if(next.capped)break;}
 return {bet,base,free,freeWin,total:Math.round(Math.min(c.maxWinX*bet,base.win+freeWin))};
}
export async function createRecoveredOriginalSlotRound(game,bet,seedHex){
 if(!SLOT_GAMES.has(game))throw new Error('slot_game_not_supported');
 const cfg=LINE[game]||CLUSTER_CONFIG;if(!cfg.bets.includes(bet))throw new Error('invalid_bet');
 const seed=seedHex||hex(crypto.getRandomValues(new Uint8Array(32)));
 const rnd=await rngFromSeed(seed);
 const round=LINE[game]?lineEngine(cfg,bet,rnd):clusterEngine(bet,rnd);
 return {round,seed_hex:seed,commit_sha256:hex(await digest(seed))};
}
export function recoveredOriginalSlotGames(){return [...SLOT_GAMES];}
