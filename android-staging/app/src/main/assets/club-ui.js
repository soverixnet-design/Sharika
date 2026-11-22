(function(){
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-label','My Club');
  dialog.style.cssText='width:min(94vw,560px);max-height:90vh;overflow:auto;border:1px solid #af8248;border-radius:18px;background:#251425;color:#fff2da;padding:18px';
  document.body.append(dialog);
  const text=(tag,value,parent=dialog)=>{
    const el=document.createElement(tag);
    el.textContent=value;parent.append(el);return el;
  };
  function emblem(name,alt,width,parent=dialog){
    const img=document.createElement('img');img.alt=alt;img.src='./'+name+'.webp';img.width=width;img.style.verticalAlign='middle';parent.append(img);return img;
  }
  const button=(label,fn,parent=dialog)=>{
    const el=text('button',label,parent);
    el.style.cssText='padding:8px 12px;border-radius:10px;margin:3px;background:#573049;color:#fff4db;border:1px solid #997048';
    if(label==='Create club · 10M'||label==='Apply to join'){
      el.textContent='';el.setAttribute('aria-label',label);
      emblem(label==='Apply to join'?'join-club':'create-club',label,155,el);
      if(label==='Create club · 10M')text('small',' 10M coins',el);
    }
    el.onclick=async()=>{
      if(el.disabled)return;
      el.disabled=true;
      try{await fn();}catch(e){text('p',e.message||'Action failed');}finally{el.disabled=false;}
    };
  };
  const field=(label,max)=>{
    const wrap=text('label',label+' ');
    wrap.style.display='block';
    const el=document.createElement('input');el.maxLength=max;wrap.append(el);return el;
  };
  const api=(method,action,body)=>window.sharikaAgencyApi(method,'/clubs/'+action,body);
  async function change(action,club,user){
    await api('POST',action,{club,user});await home();
  }
  function header(){
    dialog.replaceChildren();
    button('Close',()=>dialog.close());
    button('Bonus rules',()=>{
      const frame=document.createElement('iframe');frame.title='Club bonus table';frame.src='./club-rules.html';
      frame.style.cssText='width:100%;height:65vh;border:0';
      dialog.replaceChildren();button('Back',home);dialog.append(frame);
    });
    text('h2','My Club');
  }
  let generation=0,countdown;dialog.addEventListener('close',()=>clearInterval(countdown));
  async function home(){
    clearInterval(countdown);const version=++generation;
    header();
    const message=text('p','Loading clubs…');
    let state;
    try{state=await api('GET','home');}catch(e){message.textContent=e.message||'Unable to load clubs';return;}
    if(version!==generation||!dialog.open)return;
    message.remove();
    const {mine,clubs,invites,pending,members,ranking,awards,transfer}=state;
    if(mine){
      const level=['Bronze','Silver','Gold','Diamond'][[20000000,100000000,1000000000].filter(n=>mine.exp>=n).length];
      const badge=document.createElement('img');badge.width=94;badge.src='./club-'+level+'.webp';badge.alt=level;dialog.append(badge);
      if(mine.avatar){
        const holder=text('span','');holder.style.cssText='display:inline-block;position:relative;width:105px;height:88px;vertical-align:middle';
        const avatar=document.createElement('img');avatar.alt='Club avatar';avatar.src=mine.avatar;avatar.style.cssText='position:absolute;left:22%;top:17%;width:56%;height:63%;object-fit:cover';holder.append(avatar);
        const frame=emblem('club-frame','',105,holder);frame.style.cssText='position:absolute;inset:0;width:100%;height:100%';
      }
      text('h3',mine.name+' · '+level);
      text('p',mine.medal+' · '+mine.exp.toLocaleString()+' EXP · '+mine.role);
      text('p',mine.announcement);
      if(transfer?.to_me)button('Accept ownership',()=>change('take',mine.id));
      if(mine.role!=='Member'){
        const note=field('Announcement',50);note.value=mine.announcement;
        button('Save announcement',async()=>{await api('POST','announce',{club:mine.id,announcement:note.value});await home();});
        const id=field('User ID',16);
        button('Invite member',()=>change('invite',mine.id,id.value));
        for(const p of pending){text('p',p.name+' · application');for(const a of ['approve','reject'])button(a,()=>change(a,mine.id,p.public_no));}
      }
      text('h3','This week');
      text('p','Club contribution · '+state.progress.club_score.toLocaleString());
      text('p','My contribution · '+state.progress.my_score.toLocaleString());
      const clock=text('p','');
      function tick(){const t=Math.max(0,Math.floor((Date.parse(state.week_end)-Date.now())/1000));clock.textContent='Week ends in '+Math.floor(t/86400)+'d '+Math.floor(t/3600)%24+'h '+Math.floor(t/60)%60+'m';}
      tick();countdown=setInterval(tick,30000);
      if(!ranking.length)text('p','No contributions yet.');
      ranking.forEach((r,i)=>{
        const row=text('p','');if(i<3)emblem(['rank-one','rank-two','rank-three'][i],'Rank '+(i+1),42,row);
        text('span',' '+(i+1)+'. '+r.name+' · '+r.score.toLocaleString(),row);
      });
      text('h3','Last week’s awards');
      if(!awards.length)text('p','No awards recorded.');
      awards.forEach(r=>text('p',(r.place?'Top '+r.place:'Owner')+' · '+r.name+' · '+r.coins.toLocaleString()+' coins'));
      text('h3','Members · '+members.length);
      for(const m of members){
        const row=text('p',m.name+' · '+m.public_no+' · '+m.role+' ');
        if(m.role==='Owner'||m.role==='Admin')emblem(m.role==='Owner'?'role-owner':'role-admin',m.role,75,row);
        if(mine.role==='Owner'&&m.role!=='Owner'){
          const a=m.role==='Member'?'promote':'demote';
          button(a==='promote'?'Make admin':'Remove admin role',()=>change(a,mine.id,m.public_no));
          button('Offer ownership',()=>change('offer',mine.id,m.public_no));
        }
        if(mine.role!=='Member'&&m.role==='Member')button('Remove member',()=>{if(confirm('Remove this member?'))return change('remove',mine.id,m.public_no);});
      }
      if(mine.role!=='Owner')button('Leave club',()=>{if(confirm('Leave and forfeit the current weekly ranking?'))return change('leave',mine.id);});
    }else{
      for(const i of invites){text('p',i.name+' · invitation');for(const a of ['accept','decline'])button(a,()=>change(a,i.id));}
      button('Create club · 10M',()=>{
        header();const name=field('Club name',8),medal=field('Medal name',8),note=field('Announcement',50);
        const photo=document.createElement('input');photo.type='file';photo.accept='image/*';photo.setAttribute('aria-label','Club avatar');dialog.append(photo);
        const key=crypto.randomUUID();
        button('Create · 10,000,000 coins',async()=>{
          if(!name.value.trim()||!medal.value.trim())throw Error('Enter club and medal names.');
          if(!confirm('Spend 10,000,000 Main Wallet coins to create this club?'))return;
          let avatar='';
          if(photo.files[0]){
            const img=await createImageBitmap(photo.files[0]);const side=Math.min(img.width,img.height);
            const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
            canvas.getContext('2d').drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,128,128);img.close();
            avatar=canvas.toDataURL('image/webp',0.65);
          }
          await api('POST','create',{name:name.value,medal:medal.value,announcement:note.value,key,avatar});await home();
        });button('Back',home);
      });
    }
    text('h3','Club ranking');
    if(!clubs.length)text('p','No clubs yet.');
    for(const c of clubs){text('p',c.name+' · '+c.members+' members · '+c.exp.toLocaleString()+' EXP');if(!mine)button('Apply to join',()=>change('apply',c.id));}
  }
  document.addEventListener('click',event=>{
    if(!event.target.closest('[data-sharika-club]'))return;
    event.preventDefault();event.stopImmediatePropagation();
    dialog.showModal();home();
  },true);
})();
