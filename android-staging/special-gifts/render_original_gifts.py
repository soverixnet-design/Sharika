#!/usr/bin/env python3
"""Original, vector-authored Sharika Special gift artwork & alpha VP9 video.
No third-party sample animation art or copyrighted elements are embedded.
"""
import argparse, math, random, subprocess, os, json, io
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import cairosvg

W,H=720,960
ITEMS=[
 ('sh-special-01','Rose Storm',100000,'🌹','#ee588d','rose'),
 ('sh-special-02','Love Heart Rain',100000,'💗','#fa65b9','heart'),
 ('sh-special-03','Magic Ring',500000,'💍','#d8bb66','ring'),
 ('sh-special-04','Diamond Blast',500000,'💎','#69dcf7','diamond'),
 ('sh-special-05','Royal Crown Special',1000000,'👑','#e9c46c','crown'),
 ('sh-special-06','Golden Car',1000000,'🏎️','#f5b854','car'),
 ('sh-special-07','Fantasy Castle',2000000,'🏰','#b996ff','castle'),
 ('sh-special-08','Angel Entry',2000000,'🪽','#fcddff','angel'),
 ('sh-special-09','Rocket Launch',5000000,'🚀','#fa9e70','rocket'),
 ('sh-special-10','King Throne',5000000,'🦁','#edd174','throne'),
 ('sh-special-11','Carnival Show',10000000,'🎆','#ffad83','carnival'),
 ('sh-special-12','Galaxy Universe',10000000,'🌌','#aaa2ff','galaxy')]

# Each silhouette and surface is composed from original primitives, not borrowed art.
def art(kind):
    if kind=='rose':
        return '''<path d="M0 153Q-18 28 20-100" stroke="#76c18c" stroke-width="25" fill="none"/><path d="M-3 59Q-112 31-118-27Q-28-8-3 59M8 92Q95 21 120 31Q81 100 8 92" fill="#3a9c77" stroke="#9de7a4" stroke-width="6"/>'''+''.join(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" transform="rotate({a} {x} {y})" fill="url(#rose)" stroke="#ffd0df" stroke-width="6"/>' for x,y,rx,ry,a in [(-40,-78,72,103,-35),(52,-91,73,93,43),(-7,-132,96,90,0),(-7,-87,54,77,12),(12,-131,36,46,-25)])
    if kind=='heart':
        return '''<path d="M0 137C-48 97-178 13-172-81C-169-157-71-180 0-105C69-177 166-166 171-78C175 9 67 95 0 137Z" fill="url(#rose)" stroke="#ffe1ee" stroke-width="12"/><path d="M-110-80Q-88-142-28-108" fill="none" stroke="white" stroke-width="18" stroke-linecap="round" opacity=".73"/><path d="M3 96C-13 64-94 8-92-39C-88-73-39-89-5-53C26-90 79-72 83-35C84 10 42 55 3 96Z" fill="#fff2fa" opacity=".3"/>'''
    if kind=='ring':
        return '''<ellipse cx="0" cy="70" rx="152" ry="105" fill="none" stroke="#ad7e33" stroke-width="48"/><ellipse cx="0" cy="65" rx="146" ry="101" fill="none" stroke="url(#gold)" stroke-width="34"/><ellipse cx="0" cy="65" rx="150" ry="104" fill="none" stroke="#fff1b2" stroke-width="5"/><path d="M0-192L86-104L52-17L-53-17L-91-104Z" fill="url(#ice)" stroke="#eafaff" stroke-width="10"/><path d="M-91-104L86-104M0-192L0-17M-91-104L52-17M86-104L-53-17" stroke="white" stroke-width="6" opacity=".8"/><circle cx="0" cy="-130" r="25" fill="white" opacity=".7"/>'''
    if kind=='diamond':
        return '''<path d="M-188-68L-109-154L107-154L186-68L0 166Z" fill="url(#ice)" stroke="#e9ffff" stroke-width="12"/><path d="M-188-68L186-68L0 166Z" fill="#4cb7ff" opacity=".42"/><path d="M-109-154L-50-68L0 166L64-68L107-154" fill="none" stroke="white" stroke-width="8" opacity=".85"/><path d="M-188-68L-50-68L64-68L186-68" fill="none" stroke="#d6faff" stroke-width="7"/>'''
    if kind=='crown':
        return '''<path d="M-177 108L-202-100L-101-21L-47-183L13-29L130-166L178-22L204-110L164 108Z" fill="url(#gold)" stroke="#fff3bb" stroke-width="12"/><rect x="-179" y="95" width="361" height="71" rx="16" fill="url(#gold)" stroke="#ffe0a7" stroke-width="9"/><circle cx="0" cy="35" r="43" fill="url(#ice)" stroke="#f5fdff" stroke-width="9"/><circle cx="-108" cy="45" r="27" fill="#cb416c" stroke="#ffd6ef" stroke-width="7"/><circle cx="110" cy="45" r="27" fill="#a54bec" stroke="#ffd6ef" stroke-width="7"/>'''
    if kind=='car':
        return '''<path d="M-230 87L-202-24L-113-66L-73-129L91-129L143-59L216-18L235 74L194 129L-182 129Z" fill="url(#gold)" stroke="#ffeeb3" stroke-width="10"/><path d="M-106-63L-59-115L87-115L128-63Z" fill="url(#ice)" stroke="#f1f7ff" stroke-width="8"/><path d="M-196 16L-133-6L-130 30L-208 54M198 16L127-6L129 30L215 54" fill="#e0f6ff"/><circle cx="-128" cy="123" r="49" fill="#322a47" stroke="#d8b477" stroke-width="12"/><circle cx="128" cy="123" r="49" fill="#322a47" stroke="#d8b477" stroke-width="12"/><circle cx="-128" cy="123" r="20" fill="#fff2c1"/><circle cx="128" cy="123" r="20" fill="#fff2c1"/>'''
    if kind=='castle':
        return '''<rect x="-151" y="-65" width="304" height="225" rx="6" fill="url(#violet)" stroke="#e0c7ff" stroke-width="9"/><rect x="-206" y="-145" width="106" height="304" fill="url(#violet)" stroke="#e4d4ff" stroke-width="9"/><rect x="105" y="-145" width="104" height="304" fill="url(#violet)" stroke="#e4d4ff" stroke-width="9"/><path d="M-228-140L-151-231L-82-140M90-140L156-232L232-140M-64-62L0-204L67-62" fill="url(#gold)" stroke="#fff1b6" stroke-width="9"/><path d="M-46 160L-46 47Q0-11 46 47L46 160Z" fill="#191434" stroke="#e9c375" stroke-width="12"/><rect x="-178" y="-50" width="42" height="69" rx="20" fill="#e4dfff"/><rect x="138" y="-50" width="42" height="69" rx="20" fill="#e4dfff"/>'''
    if kind=='angel':
        return '''<path d="M-12-37Q-220-190-234-59Q-231 99-21 107Q-149 10-132-55Q-65-37-12-37Z" fill="url(#ice)" stroke="#fff8ff" stroke-width="9"/><path d="M12-37Q220-190 234-59Q231 99 21 107Q149 10 132-55Q65-37 12-37Z" fill="url(#ice)" stroke="#fff8ff" stroke-width="9"/><ellipse cx="0" cy="-184" rx="76" ry="22" fill="none" stroke="url(#gold)" stroke-width="14"/><circle cx="0" cy="-116" r="43" fill="#f8e9d2" stroke="#ffffff" stroke-width="8"/><path d="M-84 162L-47-65L47-65L84 162Z" fill="url(#rose)" stroke="#fff5ff" stroke-width="9"/><path d="M-32 9L0 49L32 9" fill="none" stroke="#fff7e3" stroke-width="10"/>'''
    if kind=='rocket':
        return '''<path d="M-55 96L-127 161L-114 47L-73-6M55 96L127 161L114 47L73-6" fill="#b93e67" stroke="#ffd0d8" stroke-width="9"/><path d="M-79 103L-91-88Q-44-184 0-221Q47-177 88-88L80 103Z" fill="url(#ice)" stroke="#ffffff" stroke-width="12"/><path d="M-35 103L-16 202L0 165L18 202L39 103Z" fill="url(#fire)" stroke="#ffe1a5" stroke-width="8"/><circle cx="0" cy="-58" r="48" fill="#3286cc" stroke="#fff4ce" stroke-width="11"/><circle cx="-13" cy="-77" r="17" fill="#bafaff" opacity=".85"/>'''
    if kind=='throne':
        return '''<path d="M-145 121L-157-107L-101-161L-44-107L0-206L56-107L107-161L159-106L153 121Z" fill="url(#gold)" stroke="#fff1b8" stroke-width="12"/><rect x="-120" y="-84" width="240" height="225" rx="58" fill="url(#rose)" stroke="#f6df96" stroke-width="15"/><path d="M-183 48L-120 48L-105 141L-177 141Z M112 48L185 48L175 141L104 141Z" fill="url(#gold)" stroke="#ffeca0" stroke-width="8"/><rect x="-148" y="115" width="296" height="51" rx="15" fill="url(#gold)" stroke="#fff0b5" stroke-width="9"/><path d="M-117 162L-129 208M116 162L130 208" stroke="#e3b459" stroke-width="26"/><path d="M0-57l23 37-23 37-23-37Z" fill="#e9edff" stroke="white" stroke-width="5"/>'''
    if kind=='carnival':
        return '''<circle cx="0" cy="-27" r="145" fill="none" stroke="url(#gold)" stroke-width="13"/><path d="M0-172V117M-145-27H145M-105-132L105 78M105-132L-105 78" stroke="#ffd59d" stroke-width="9"/><path d="M-109 182L0-24L109 182" fill="none" stroke="#fff2c0" stroke-width="16"/><circle cx="0" cy="-27" r="37" fill="url(#rose)" stroke="white" stroke-width="9"/>'''+''.join(f'<circle cx="{round(145*math.cos(k*math.pi/4))}" cy="{round(-27+145*math.sin(k*math.pi/4))}" r="25" fill="url(#ice)" stroke="#ffffff" stroke-width="5"/>' for k in range(8))
    if kind=='galaxy':
        return '''<circle cx="0" cy="-32" r="128" fill="url(#violet)" stroke="#e0c7ff" stroke-width="9"/><ellipse cx="0" cy="-32" rx="237" ry="75" transform="rotate(-25 0 -32)" fill="none" stroke="url(#gold)" stroke-width="24"/><ellipse cx="0" cy="-32" rx="237" ry="75" transform="rotate(-25 0 -32)" fill="none" stroke="#fff5cc" stroke-width="6"/><circle cx="-112" cy="-163" r="49" fill="url(#ice)" stroke="white" stroke-width="7"/><circle cx="169" cy="129" r="31" fill="url(#rose)" stroke="white" stroke-width="6"/><path d="M-51-97Q26-150 95-69" fill="none" stroke="#efdeff" stroke-width="16" opacity=".7"/>'''
    raise ValueError(kind)

def source_svg(item):
    slug,name,price,emoji,color,kind=item
    letters=''.join(ch for ch in name.upper() if ord(ch)<128)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" viewBox="0 0 720 960">
<defs>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fffde9"/><stop offset=".32" stop-color="#e9c765"/><stop offset=".58" stop-color="#966028"/><stop offset=".77" stop-color="#ffe8a2"/><stop offset="1" stop-color="#bc8639"/></linearGradient>
  <linearGradient id="rose" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff2fe"/><stop offset=".27" stop-color="{color}"/><stop offset=".68" stop-color="#83265f"/><stop offset="1" stop-color="#ff9fc9"/></linearGradient>
  <linearGradient id="ice" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff"/><stop offset=".31" stop-color="#bcefff"/><stop offset=".66" stop-color="#658cda"/><stop offset="1" stop-color="#f5ffff"/></linearGradient>
  <linearGradient id="violet" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff1ff"/><stop offset=".3" stop-color="#b983fa"/><stop offset=".72" stop-color="#533d9c"/><stop offset="1" stop-color="#ded1ff"/></linearGradient>
  <linearGradient id="fire" x1="0" y1="0" x2="0" y2="1"><stop stop-color="white"/><stop offset=".3" stop-color="#ffe073"/><stop offset=".7" stop-color="#ff682e"/><stop offset="1" stop-color="#ff155c"/></linearGradient>
</defs>
<g transform="translate(360 439)">{art(kind)}</g>
<g fill="none" stroke="#f7daa6" opacity=".7" stroke-width="4">
 <path d="M180 666Q360 736 540 666"/><path d="M218 689Q360 750 502 689" stroke-width="2"/>
</g>
<text x="360" y="759" text-anchor="middle" font-size="37" font-weight="900" font-family="DejaVu Sans,sans-serif" fill="#ffe3a1" stroke="#925839" stroke-width="1" paint-order="stroke">{letters}</text>
<text x="360" y="804" text-anchor="middle" font-size="20" font-weight="bold" font-family="DejaVu Sans,sans-serif" fill="#fff4db">SHARIKA • SPECIAL GIFT</text>
</svg>'''

def render_one(item,dest,frames=84,preview_only=False):
    slug,name,price,emoji,color,kind=item
    stem=dest/slug
    image=Image.open(io.BytesIO(cairosvg.svg2png(bytestring=source_svg(item).encode('utf-8')))).convert('RGBA')
    # Genuine alpha on every poster; prevent opaque demo-video background rectangles.
    assert image.getpixel((0,0))[3]==0
    halo=image.filter(ImageFilter.GaussianBlur(26))
    halo.putalpha(halo.getchannel('A').point(lambda v:int(v*.48)))
    poster=Image.alpha_composite(halo,image)
    poster.save(str(stem)+'.png',optimize=True)
    if preview_only:return
    cmd=['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-y','-f','rawvideo','-vcodec','rawvideo',
        '-pix_fmt','rgba','-s','720x960','-r','24','-i','pipe:0','-an','-c:v','libvpx-vp9',
        '-deadline','realtime','-cpu-used','6','-threads','4','-row-mt','1','-auto-alt-ref','0',
        '-b:v','0','-crf','31','-pix_fmt','yuva420p',str(stem)+'.webm']
    run=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    rng=random.Random(int(slug[-2:])*1729)
    field=[(rng.random()*W,rng.random()*H,rng.uniform(1.5,5),rng.random()*math.tau) for _ in range(46)]
    rgb=tuple(int(color[h:h+2],16) for h in (1,3,5))
    try:
      for i in range(frames):
        t=i/24; p=i/max(1,frames-1)
        alpha=min(1,p*10,(1-p)*9)
        frame=Image.new('RGBA',(W,H))
        # Moving glow, orbit, shimmer, floating depth, and independent particles.
        glow=halo.copy()
        k=0.94+.075*math.sin(math.pi*p)
        if abs(k-1)>.001:
            sz=(int(W*k),int(H*k));glow=glow.resize(sz,Image.Resampling.BICUBIC)
            shifted=Image.new('RGBA',(W,H));shifted.alpha_composite(glow,((W-sz[0])//2,(H-sz[1])//2));glow=shifted
        frame.alpha_composite(glow)
        floating=image.rotate(2.6*math.sin(t*2.1),resample=Image.Resampling.BICUBIC)
        frame.alpha_composite(floating,(0,int(9*math.sin(t*2.7))))
        ink=Image.new('RGBA',(W,H));draw=ImageDraw.Draw(ink,'RGBA')
        for j,(x,y,r,phase) in enumerate(field):
            y=(y-38*t*(.5+r/4))%H
            x=x+32*math.sin(t*.85+phase)
            twinkle=.45+.55*math.sin(t*4.8+phase+j)**2
            op=int(185*twinkle*alpha)
            if op<5:continue
            draw.ellipse((x-r,y-r,x+r,y+r),fill=(255,246,205,op))
            if j%6==0:
                s=r*3.5
                draw.line((x-s,y,x+s,y),fill=(255,215,136,int(op*.8)),width=2)
                draw.line((x,y-s,x,y+s),fill=(255,215,136,int(op*.8)),width=2)
        # An orbiting comet highlights the subject; path is animated, not a video zoom of a static image.
        a=2*math.pi*(.12+t/3.5)
        x=360+212*math.cos(a);y=440+194*math.sin(a)
        draw.ellipse((x-17,y-17,x+17,y+17),fill=(*rgb,int(140*alpha)))
        draw.ellipse((x-6,y-6,x+6,y+6),fill=(255,255,245,int(245*alpha)))
        frame.alpha_composite(ink)
        if alpha<1:frame.putalpha(frame.getchannel('A').point(lambda v:int(v*alpha)))
        run.stdin.write(frame.tobytes())
      run.stdin.close()
      ret=run.wait(timeout=240)
      if ret!=0:raise RuntimeError(f'ffmpeg failed for {slug}: {ret}')
    except Exception:
      run.kill()
      raise
    webm=Path(str(stem)+'.webm')
    if not 10000<webm.stat().st_size<25*1024*1024:raise ValueError(f'invalid media size {slug}: {webm.stat().st_size}')
    probe=subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_name,width,height:stream_tags=alpha_mode','-of','json',str(webm)],text=True)
    track=json.loads(probe)['streams'][0]
    if track['codec_name']!='vp9' or track['width']!=W or track['height']!=H or track.get('tags',{}).get('alpha_mode')!='1':
       raise RuntimeError(f'alpha VP9 export failed {slug}: {track}')
    print(f'RENDERED {slug}: png {Path(str(stem)+".png").stat().st_size}, webm {webm.stat().st_size}',flush=True)

def main():
 p=argparse.ArgumentParser();p.add_argument('--output',default='/tmp/sharika-special-gifts');p.add_argument('--only',default='');p.add_argument('--preview-only',action='store_true');args=p.parse_args()
 dest=Path(args.output);dest.mkdir(parents=True,exist_ok=True)
 selected=[item for item in ITEMS if not args.only or item[0]==args.only]
 if not selected:raise SystemExit('unknown gift')
 for item in selected:render_one(item,dest,preview_only=args.preview_only)
 with open(dest/'render-manifest.json','w') as f:json.dump([{'slug':g[0],'name':g[1],'price_coins':g[2],'emoji':g[3]} for g in selected],f,indent=2)

if __name__=='__main__':main()