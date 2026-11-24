# Special gift overlay sources

Transparent WebM derivatives prepared for the Sharika staging room on 2026-11-24.

* Golden Car, Fantasy Castle and Love Heart Rain use posche.svga, Castle.svga and heartbeat.svga from https://github.com/svga/SVGAPlayer-Android/tree/master/app/src/main/assets (repository license: https://github.com/svga/SVGAPlayer-Android/blob/master/LICENSE). Original motion and alpha are rendered to VP9. Heartbeat includes the original audio.
* Carnival Show uses city1.mp4 from https://github.com/yylive/YYEVA-Android/tree/main/app/src/main/assets (repository license: https://github.com/yylive/YYEVA-Android/blob/main/LICENSE). The output composites the source RGB and alpha rectangles and omits the auxiliary dynamic-material area.
* Rocket Launch uses the original rocket and six jet images from https://github.com/sureJiang/MSRocketGiftAnimation/tree/master/MSRocketGiftAnimation/resource/Assets.xcassets and adapts the original ascent, vibration and launch to a transparent canvas.
* Diamond Blast uses Google's animated Noto gem (U+1F48E), https://fonts.gstatic.com/s/e/notoemoji/latest/1f48e/512.webp . Animation source mirror: https://github.com/rbozan/animated-emojis-rs/tree/main/static/noto_animated_emoji/lottie/1f48e . Repeated three times for room playback.
