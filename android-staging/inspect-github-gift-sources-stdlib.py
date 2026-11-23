#!/usr/bin/env python3
"""Audit upstream GitHub gift videos (no generation, no media publication).
Uses Python stdlib and preinstalled ffmpeg, not pip or third party assets.
"""
import hashlib, json, subprocess, sys, urllib.parse, urllib.request
from pathlib import Path

CONFIG=Path("android-staging/special-gifts-github-sources.json")
OUT=Path(sys.argv[1] if len(sys.argv)>1 else "/tmp/sharika-source-audit-light")
OUT.mkdir(parents=True,exist_ok=True)
catalog=json.loads(CONFIG.read_text(encoding="utf-8"))
assert not catalog["commercial_publish_approved"]
assert not catalog["staging_gift_activation_approved"]
report=[]
def cmd(args):
    return subprocess.run(args,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
def expected_git_sha(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()
for idx,source in enumerate(catalog["sources"]):
    name=source["id"]
    upstream=f"https://raw.githubusercontent.com/{source['repo']}/{source['commit']}/{urllib.parse.quote(source['path'],safe='/')}"
    request=urllib.request.Request(upstream,headers={"User-Agent":"Sharika-Real-Github-Source-Audit/1.0"})
    with urllib.request.urlopen(request, timeout=55) as response:
        payload=response.read(source["bytes"]+1)
    if len(payload)!=source["bytes"] or expected_git_sha(payload)!=source["blob_sha"]:
        raise ValueError("Upstream source mismatch; refused: "+name)
    raw=OUT/(name+"."+source["format"]);raw.write_bytes(payload)
    metadata={}
    if source["format"]!="svga":
        try:
            p=cmd(["ffprobe","-v","error","-show_entries",
                "stream=codec_name,width,height,pix_fmt,duration:stream_tags=alpha_mode",
                "-of","json",str(raw)])
            metadata=(json.loads(p.stdout).get("streams") or [{}])[0]
        except Exception as e:
            metadata={"probe_error":str(e)[:180]}
        frame=OUT/(f"{idx:02d}-"+name+".png")
        try:
            cmd(["ffmpeg","-hide_banner","-loglevel","error","-nostdin","-y",
              "-ss","0.7","-i",str(raw),"-frames:v","1",
              "-vf","scale=320:240:force_original_aspect_ratio=decrease,"
                     "pad=320:240:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
              str(frame)])
            metadata["frame_extracted"]=frame.is_file() and frame.stat().st_size>1000
        except Exception as e:
            metadata["frame_error"]=str(e)[:180]
    else:
        metadata={"codec":"svga","frame_extracted":False,
                  "note":"Native SVGA decoder required; ffmpeg is not a trustworthy SVGA renderer"}
    row={**{k:source[k] for k in ("id","repo","commit","path","blob_sha","bytes","format","repo_license","status")},
        "source_url":source["url"],"media_commercial_permission_verified":False,
        "activated_in_sharika":False,"inspection":metadata}
    print(json.dumps(row,ensure_ascii=False),flush=True)
    report.append(row)
(OUT/"verified-github-source-inspection.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
frames=sorted(OUT.glob("[0-9][0-9]-*.png"))
if frames:
    # These are screenshots of real GitHub source animations, NOT generated gifts.
    cmd(["ffmpeg","-hide_banner","-loglevel","error","-nostdin","-y",
       "-framerate","1","-pattern_type","glob","-i",str(OUT/"[0-9][0-9]-*.png"),
       "-vf","tile=4x3:padding=10:margin=10:color=0x242136",
       "-frames:v","1",str(OUT/"github-gift-source-frames.jpg")])
assert len(report)==14 and len({x["blob_sha"] for x in report})==14
print("REAL_GITHUB_SOURCE_FILES_VERIFIED_14",len(frames),flush=True)
