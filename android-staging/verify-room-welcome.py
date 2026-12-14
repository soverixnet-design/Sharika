from playwright.sync_api import sync_playwright
from pathlib import Path
import json,shutil
room=json.loads(Path('app/index.html').read_text().split('var ROOM_HTML=',1)[1].splitlines()[0].rstrip(';'))
src=Path('android-staging/staging-connection.js').read_text()
ui=Path('app/royal-room-ui.js').read_text()
def seg(s,a,b):return s[s.index(a):s.index(b,s.index(a))]
js=seg(src,'function showRoomWelcome','function attachFrame')+seg(ui,'const promoImagePattern','async function refreshRoomBanners')
js+="""
const byId=id=>document.getElementById(id),sprite=()=>document.createElement('span');
const roomDoc=document,frame={$:byId},visitIsActive=()=>true;
window.enter=()=>{"""+seg(src,"frame.$?.('chat')?.replaceChildren();","// Queue the first snapshot")+"""};
let firstChatSync=true;
window.syncChat=()=>{let messages=[1];"""+seg(src,'if(firstChatSync && visitIsActive()', '      })();')+"""};
window.draw=renderRoomBanners;
"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('google-chrome'),args=['--no-sandbox'])
 for width in [320,390,430]:
  p=b.new_page(viewport={'width':width,'height':820})
  p.route('**/*',lambda r:r.abort())
  p.set_content(room.split('<script')[0])
  p.add_style_tag(content=Path('app/reference-room.css').read_text())
  p.evaluate("""()=>{window.app=document.getElementById('app');app.classList.add('sh-royal-room');let btn=document.createElement('button');btn.id='sh-reference-game-banner';app.append(btn)}""")
  p.evaluate('()=>{'+js+'}')
  for title,hidden in [(' Room ',True),('Weekly Gift Events',False),('room',True)]:
   p.evaluate("""t=>draw([{id:1,title:t,placement:'event',active:1,image_url:'https://sharika-api-staging.soverixnet.workers.dev/api/v1/room-banners/1/image?v=1'}])""",title)
   assert p.evaluate("()=>document.querySelector('#sh-reference-event-banner').childElementCount===0")==hidden
  for i in range(3):
   p.evaluate('()=>{enter(); syncChat(); syncChat()}')
   n=p.locator('.sys.sh-room-welcome')
   assert n.count()==1 and n.inner_text()=='🌸 Welcome to Sharika! Please keep the room friendly — politics, abusive language and harassment are strictly prohibited. Violating the rules will result in permanent account suspension.' and n.is_visible()
   assert n.evaluate('e=>e.scrollWidth<=e.clientWidth')
   p.evaluate("()=>{document.querySelector('#chat').replaceChildren();syncChat()}")
   assert n.count()==0
  print(width,'PASS')
