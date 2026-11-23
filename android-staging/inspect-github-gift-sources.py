#!/usr/bin/env python3
"""Inspect genuine pinned GitHub gift-animation binaries; never create a new gift.
Outputs an inspectable contact sheet, extracted source frames and codec/alpha report.
No Cloudflare D1/R2 access, uploads or commercial publication.
"""
import argparse
import hashlib
import json
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

def call(args):
    return subprocess.run(args, check=True, capture_output=True, text=True)

def git_blob_sha(data):
    h=hashlib.sha1()
    h.update(b"blob "+str(len(data)).encode()+b"\0")
    h.update(data)
    return h.hexdigest()

def probe_video(path):
    try:
        obj=json.loads(call(["ffprobe","-v","error","-show_entries",
            "stream=codec_name,width,height,pix_fmt,duration:stream_tags=alpha_mode",
            "-of","json",str(path)]).stdout)
        return (obj.get("streams") or [{}])[0]
    except (subprocess.CalledProcessError,ValueError):
        return {}

def grab_video_frame(source,dest):
    call(["ffmpeg","-hide_banner","-loglevel","error","-nostdin","-y",
        "-ss","0.8","-i",str(source),"-frames:v","1",str(dest)])

def raster_image(source,dest):
    with Image.open(source) as im:
        count=getattr(im,"n_frames",1)
        im.seek(min(count-1,max(0,count//3)))
        im.convert("RGBA").save(dest)
        return count

def make_card(png, caption, alpha_status):
    card=Image.new("RGB",(360,340),(22,20,34))
    dr=ImageDraw.Draw(card)
    for y in range(10,300,20):
        for x in range(10,350,20):
            shade=69 if (x//20+y//20)%2 else 97
            dr.rectangle((x,y,x+20,y+20),fill=(shade,shade,shade))
    if png.is_file():
        with Image.open(png) as frame:
            rgba=frame.convert("RGBA")
            rgba.thumbnail((334,275),Image.Resampling.LANCZOS)
            card.paste(rgba,((360-rgba.width)//2,(300-rgba.height)//2+8),rgba)
    dr.rectangle((0,300,360,340),fill=(30,25,47))
    dr.text((9,303),caption[:39],fill=(255,225,160))
    dr.text((9,319),alpha_status[:54],fill=(200,213,240))
    return card

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--manifest",default="android-staging/special-gifts-github-sources.json")
    p.add_argument("--output",default="/tmp/sharika-github-gifts")
    a=p.parse_args()
    manifest=json.loads(Path(a.manifest).read_text(encoding="utf-8"))
    assert manifest["commercial_publish_approved"] is False
    assert manifest["staging_gift_activation_approved"] is False
    sources=manifest["sources"]
    assert len(sources)>=10 and len(set(x["id"] for x in sources))==len(sources)
    output=Path(a.output);output.mkdir(parents=True,exist_ok=True)
    report=[]
    cards=[]
    for i,s in enumerate(sources):
        label=s["id"]
        data_path=output/(label+"."+s["format"])
        frame_path=output/(label+".png")
        quoted=urllib.parse.quote(s["path"],safe="/")
        url=f'https://raw.githubusercontent.com/{s["repo"]}/{s["commit"]}/{quoted}'
        print("Inspecting upstream GitHub asset:",label,url,flush=True)
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Sharika-Source-QA/1.0"}),timeout=45) as f:
            data=f.read(s["bytes"]+1)
        if len(data)!=s["bytes"] or git_blob_sha(data)!=s["blob_sha"]:
            raise RuntimeError(f"Upstream byte/hash mismatch for {label}; refusing to use")
        data_path.write_bytes(data)
        row={"id":label,"repo":s["repo"],"commit":s["commit"],
             "path":s["path"],"source_github_url":s["url"],
             "source_blob_sha1":s["blob_sha"],"bytes":len(data),
             "format":s["format"],"repo_license":s["repo_license"],
             "rights_status":"sample-media-provenance-not-yet-cleared",
             "app_activation":False}
        if s["format"] in ("gif","webp"):
            try:
                frames=raster_image(data_path,frame_path)
                with Image.open(frame_path) as im:
                    alpha=im.getchannel("A")
                    extrema=alpha.getextrema()
                    transparent=extrema[0]<255
                row.update({"frames":frames,"sample_alpha_extrema":extrema,
                    "sample_has_transparency":transparent,
                    "playback_status":"convert-to-approved-WebM-after-license-check" if transparent else "background-matting-needed"})
            except Exception as e:
                row.update({"image_error":str(e)[:180],"playback_status":"manual-review"})
        elif s["format"]=="mp4":
            row["codec"]=probe_video(data_path)
            try:
                grab_video_frame(data_path,frame_path)
            except Exception as e:
                row["frame_error"]=str(e)[:180]
            row["playback_status"]="specialized-YYEVA-VAP-alpha-review-required"
        else:
            row["playback_status"]="native-SVGA-player-or-approved-conversion-required"
        cards.append(make_card(frame_path,label,row["playback_status"]))
        report.append(row)
        print(json.dumps(row,ensure_ascii=False),flush=True)
    columns=4
    contact=Image.new("RGB",(columns*360,((len(cards)+columns-1)//columns)*340),(22,20,34))
    for i,card in enumerate(cards):
        contact.paste(card,((i%columns)*360,(i//columns)*340))
    contact.save(output/"github-actual-source-contact-sheet.jpg",quality=90)
    (output/"github-source-inspection.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    (output/"README.txt").write_text(
        "Source-inspection artifacts for original GitHub media: NO synthetic media generated.\n"
        "No source binaries have been licensed or approved for app-wide monetized publication.\n"
        "Inspect actual video content and determine separate asset provenance before selecting a gift.\n",encoding="utf-8")
    print("INSPECTED_PINNED_REAL_GITHUB_GIFT_MEDIA",len(report),flush=True)
if __name__=="__main__": main()
