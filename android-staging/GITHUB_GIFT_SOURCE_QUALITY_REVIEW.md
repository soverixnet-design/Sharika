# Real GitHub gift animation readiness — Sharika (24 Nov 2026)

This inventory contains **original files hosted in other GitHub repositories**, not synthetic gift videos authored by Sharika. The source hashes and technical metadata were checked by [GitHub Actions run 45288659726](https://github.com/soverixnet-design/Sharika/actions/runs/45288659726), which contains a [preview artifact](https://github.com/soverixnet-design/Sharika/actions/runs/45288659726/artifacts/14873243192).

**Current release decision: zero of 14 approved for paid Special Gifts.** A repository's MIT/Apache code license does not alone establish that the included demo animation is the author's original artwork with transferable commercial rights. No videos or gift records have been activated. The previously rejected self-generated clips are not reused.

| GitHub source file | Verified file properties | Current technical / rights limitation |
|---|---|---|
| [Rocket gift](https://github.com/sureJiang/MSRocketGiftAnimation/blob/55f82d603e71df78a94b96f2b36d21c25d2c10bb/rocket.gif) | 331×586; 8.16 s | Low resolution for a 70vh overlay; alpha and reuse rights unknown |
| [Proposal animated WebP](https://github.com/xxycode/MP4GiftEffect/blob/e6628aed577f817cec7917dac73f97dd1ad0d4de/MP4Reader/%E7%A4%BC%E7%89%A9%E8%B5%84%E6%BA%90/%E6%B1%82%E5%A9%9Awebp/000_iSpt.webp) | Decoder failed | Cannot use until a real animation-frame decode and ownership check |
| [Luxury car](https://github.com/yylive/YYEVA-Android/blob/b31e2cf014b101c06ca4f543918fc575b77ba928/app/src/main/assets/car.mp4) | 1500×1624; 15.0 s | Promising candidate, but YYEVA alpha decoder, shortening and rights checks required |
| [City celebration](https://github.com/yylive/YYEVA-Android/blob/b31e2cf014b101c06ca4f543918fc575b77ba928/app/src/main/assets/city1.mp4) | 1504×2144; 10.04 s | Promising candidate, but YYEVA transparency and rights checks required |
| [Dynamic effect](https://github.com/yylive/YYEVA-Android/blob/b31e2cf014b101c06ca4f543918fc575b77ba928/app/src/main/assets/effect.mp4) | 1200×608; 3.33 s | Wide effect; needs actual frame review and YYEVA alpha handling |
| [Dynamic luxury](https://github.com/yylive/YYEVA-Android/blob/b31e2cf014b101c06ca4f543918fc575b77ba928/app/src/main/assets/test_dynamic_264_mid.mp4) | 1440×1280; 20.0 s | Far too long for requested 3–10 s gifts unless rights permit editing |
| [Tencent VAP sample 1](https://github.com/Tencent/vap/blob/3c4e6acd560302a9ff91a913f6946eafd3f15d83/images/anim1.gif) | 378×344; 6.24 s | Very low native resolution |
| [Tencent VAP sample 2](https://github.com/Tencent/vap/blob/3c4e6acd560302a9ff91a913f6946eafd3f15d83/images/anim2.gif) | 241×412; 7.12 s | Very low native resolution |
| [Tencent VAP sample 3](https://github.com/Tencent/vap/blob/3c4e6acd560302a9ff91a913f6946eafd3f15d83/images/anim3.gif) | 378×441; 3.69 s | Very low native resolution |
| [Tencent VAP sample 4](https://github.com/Tencent/vap/blob/3c4e6acd560302a9ff91a913f6946eafd3f15d83/images/anim4.gif) | 368×284; 3.88 s | Very low native resolution |
| [Tencent VAP sample 5](https://github.com/Tencent/vap/blob/3c4e6acd560302a9ff91a913f6946eafd3f15d83/images/anim5.gif) | 363×328; 8.58 s | Very low native resolution |
| [Castle SVGA](https://github.com/svga/SVGAPlayer-Android/blob/662d0dc11824e35a3f3fcd247f491efce2bf5ec5/app/src/main/assets/Castle.svga) | SVGA | Native decoder required; rights for bundled sample not established |
| [Rocket SVGA](https://github.com/svga/SVGAPlayer-Android/blob/662d0dc11824e35a3f3fcd247f491efce2bf5ec5/app/src/main/assets/Rocket.svga) | SVGA | Native decoder required; rights for bundled sample not established |
| [Heartbeat SVGA](https://github.com/svga/SVGAPlayer-Android/blob/662d0dc11824e35a3f3fcd247f491efce2bf5ec5/app/src/main/assets/heartbeat.svga) | SVGA | Native decoder required; rights for bundled sample not established |

## Half-screen acceptance criteria

- **Size:** center media within 50–70% of the available mobile room height with `object-fit: contain`, never stretch beyond native quality. Maintain live room audio and seat visibility.
- **Background:** inspect real decoded alpha, not merely `bgra` or `yuv420p` reported by ffprobe. YYEVA packed-alpha MP4s need their proper Android decoder, not ordinary HTML video. No fake alpha by hiding solid backgrounds.
- **Media:** only the selected gift's own media is shown after a verified paid send receipt; never substitute an old gift animation. Always retain IDs and prices for existing gifts.
- **Rights:** obtain an explicit license for each **media file**, check any embedded music/sound, keep attribution and permitted modifications; use no source marked non-commercial or all-rights-reserved.
- **Operations:** keep 12 planned new Special IDs disabled until each one has an approved original GitHub asset, poster, tested overlay and verified transaction path. Existing 29 gifts remain unchanged.

## Technical summary

- **10 previews extracted; 3 SVGA files not decoded; 1 animated WebP failed decoding** in the tested ffmpeg setup.
- **YYEVA samples:** ordinary H.264 `yuv420p` stream; their alpha may be packed into video layout. Requires YYEVA SDK validation, not proof of transparency from ffprobe.
- **GIF samples:** native sizes 241–378 px wide; half-screen enlargement may look blurry. Alpha pixel content has not yet been validated.
- **SVGA files:** require a compatible renderer (WebView does not decode SVGA natively).

This quality report must never be used as an authorization to publish, charge coins, or copy the demo clips into the production application.
