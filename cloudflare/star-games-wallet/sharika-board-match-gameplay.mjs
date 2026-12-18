const SAFE=[0,8,13,21,26,34,39,47];
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const rand=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const phase=m=>m.phase==='running'?'active':m.phase;
const playersView=ps=>ps.map(p=>({uid:p.auth_uid,name:p.display_name,color:Number(p.seat),seat:Number(p.seat),ready:true}));
const ludoLegal=(p,d,mode)=>p.tokens.map((v,i)=>i).filter(i=>{const v=p.tokens[i];if(v>=57)return false;if(v<0)return d===6;if(mode==='master'&&!p.captures&&v<52)return true;return v+d<=57});
function ludoMove(st,idx,token){
 const p=st.players[idx],from=p.tokens[token],d=Number(st.dice);
 const to=(st.mode==='master'&&!p.captures&&from>=0&&from<52)?(from+d)%52:(from<0?0:from+d);
 if(to>57)throw Error('Cannot overshoot home');
 p.tokens[token]=to;p.moves=Number(p.moves||0)+1;const track=(p.color*13+to)%52;let capture=false;
 if(to<52&&!SAFE.includes(track))for(const enemy of st.players){if(enemy.uid===p.uid)continue;enemy.tokens.forEach((v,j)=>{if(v>=0&&v<52&&(enemy.color*13+v)%52===track){enemy.tokens[j]=-1;capture=true}})}
 if(capture)p.captures++;
 if(p.tokens.filter(v=>v===57).length>=(st.mode==='classic'?4:1)){st.phase='finished';st.winner=p.uid;st.message='Winner'}
 else if(d===6||capture||to===57){st.phase='roll';st.dice=null;st.message='Bonus turn — rol --- TRUNCATED --- 25,139 chars