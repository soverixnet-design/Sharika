import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const root=new URL('../../',import.meta.url);
const read=path=>readFileSync(new URL(path,root),'utf8');
const sourceLine=read('app/index.html').split('\n').find(line=>line.startsWith('var ROOM_HTML='));
const room=JSON.parse(sourceLine.slice('var ROOM_HTML='.length).replace(/;\s*$/,''));
const adapter=read('android-staging/staging-connection.js');
const gallery=adapter.slice(adapter.indexOf('async function showRoomThemeGallery'),adapter.indexOf('function pinnedExitRooms'));
const temp=mkdtempSync(join(tmpdir(),'sharika-theme-'));
try {
  for(const name of ['royal-room-ui.css','reference-room.css'])writeFileSync(join(temp,name),read('app/'+name));
  const css='<link rel="stylesheet" href="royal-room-ui.css"><link rel="stylesheet" href="reference-room.css">';
  writeFileSync(join(temp,'room.html'),room.replace('</head>',css+'</head>'));
  for(const [width,height] of [[360,800],[430,932],[800,430]]){
    const html=`<body style="margin:0"><iframe style="border:0;width:${width}px;height:${height}px" src="room.html"></iframe>
      <script>
      const session={user:{id:'owner'}},cur=window.cur={id:'10000001',owner_id:'owner'};
      const verifiedThemeUrl=url=>url;
      const api=async()=>({owned:[],themes:['Moon Garden','Crystal Falls','Rose Terrace','Star Palace'].map((name,i)=>({id:i+1,name,price:i%2?20000:15000,image_url:'sample.jpg'}))});
      ${gallery}
      window.onload=async()=>{
        const frame=document.querySelector('iframe').contentWindow,doc=frame.document;
        doc.documentElement.classList.add('royal-room');
        const app=doc.getElementById('app');
        app.classList.add('sh-royal-room','hasbg','sharika-hd-room-bg');
        app.style.setProperty('--sharika-shared-wallpaper','url("sample.jpg")');
        const full=el=>{const r=el.getBoundingClientRect();return r.width===${width}&&r.height===${height}&&r.x===0&&r.y===0};
        await showRoomThemeGallery(cur,frame);
        const cards=doc.querySelectorAll('.sh-theme-art'),galleryPage=doc.getElementById('sh-theme-gallery-page');
        const card=cards[0].getBoundingClientRect();
        const galleryOk=full(galleryPage)&&cards.length===4&&cards[1].getBoundingClientRect().y===card.y&&card.height>card.width;
        galleryPage.querySelector('header button').click();
        const preview=doc.createElement('dialog');preview.className='sh-theme-photo-preview';preview.innerHTML='<img><button>Apply</button>';doc.body.append(preview);preview.showModal();
        const checks={galleryOk,room:full(app),cover:frame.getComputedStyle(app).backgroundSize.split(',').every(size=>size.trim()==='cover')&&frame.getComputedStyle(app).backgroundImage.includes('sample.jpg'),preview:full(preview.querySelector('img'))};
        document.body.dataset.result=Object.values(checks).every(Boolean)?'passed':JSON.stringify(checks);
      };</script>`;
    const page=join(temp,'check.html');writeFileSync(page,html);
    const output=execFileSync('google-chrome',['--headless','--no-sandbox','--disable-gpu','--allow-file-access-from-files','--virtual-time-budget=2000','--dump-dom',pathToFileURL(page).href],{encoding:'utf8'});
    assert.match(output,/<body[^>]*data-result="passed"/,width+'x'+height+' '+output.match(/<body[^>]*>/)?.[0]);
    console.log(width+'x'+height+' passed');
  }
} finally {rmSync(temp,{recursive:true,force:true});}
