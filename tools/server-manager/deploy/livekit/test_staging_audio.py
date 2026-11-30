"""Exercise synthetic two-way audio and re-entry on a disposable staging host."""
import asyncio
from array import array
import base64
import hashlib
import hmac
import json
import math
import time
from pathlib import Path
from livekit import rtc

def token(keys, app, identity):
    key = next(k for k in keys if k.startswith(app + "_"))
    def encode(raw):
        return base64.urlsafe_b64encode(raw).rstrip(b"=")
    claims = {"iss": key, "sub": identity, "exp": int(time.time()) + 120,
              "video": {"room": app + ":voice-qa", "roomJoin": True, "canPublish": True,
                        "canSubscribe": True, "canPublishSources": ["microphone"], "canPublishData": False}}
    data = b".".join(encode(json.dumps(obj).encode()) for obj in ({"alg": "HS256", "typ": "JWT"}, claims))
    return (data + b"." + encode(hmac.digest(keys[key].encode(), data, hashlib.sha256))).decode()

async def exchange(keys, app):
    clients = [rtc.Room(), rtc.Room()]
    sources = [rtc.AudioSource(48000, 1) for _ in clients]
    tracks = []
    tasks = []
    received = [asyncio.Event(), asyncio.Event()]
    async def listen(track, event):
        stream = rtc.AudioStream(track)
        try:
            async for packet in stream:
                if any(abs(s) > 1000 for s in packet.frame.data):
                    event.set()
                    return
        finally:
            await stream.aclose()
    try:
        for i, room in enumerate(clients):
            def subscribed(track, publication, participant, index=i):
                if participant.identity == f"user-{1-index}":
                    tasks.append(asyncio.create_task(listen(track, received[index])))
            room.on("track_subscribed", subscribed)
            await room.connect("ws://127.0.0.1:17880", token(keys, app, f"user-{i}"))
        for room, source in zip(clients, sources):
            track = rtc.LocalAudioTrack.create_audio_track("microphone", source)
            tracks.append(track)
            await room.local_participant.publish_track(track, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE))
        pcm = array("h", [int(12000*math.sin(2*math.pi*500*i/48000)) for i in range(960)]).tobytes()
        for _ in range(300):
            await asyncio.gather(*(source.capture_frame(rtc.AudioFrame(pcm, 48000, 1, 960)) for source in sources))
            if all(event.is_set() for event in received):
                return
            await asyncio.sleep(0.02)
        raise AssertionError(f"{app} did not receive audio in both directions")
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await asyncio.gather(*(room.disconnect() for room in clients))
        for source in sources:
            await source.aclose()

async def main():
    keys = json.loads(Path("/etc/sharika-staging-voice/config.json").read_text())["keys"]
    for app in ("sharika", "fuvy"):
        for visit in range(2):
            await asyncio.wait_for(exchange(keys, app), timeout=35)
            print(f"{app}: two-way audio verified on visit {visit+1}", flush=True)

if __name__ == "__main__":
    asyncio.run(main())
