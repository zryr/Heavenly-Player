# Heavenly Player — Remaining Manual & Device Verification Items

Items listed here are genuinely unverified or browser/hardware-dependent in the headless Linux Chromium build container.

## 1. Physical iPad Acceptance Check (iPad 9th Generation · iPadOS 26.6.1 · Safari)
- **MKV + Styled ASS Subtitles**: Verify real Re:Zero MKV file playback, embedded audio track switching, and `jassub` (libass WebAssembly) styled subtitle rendering on physical iPad Safari.
- **WebGL2 Anime4K Thermal & Frame-Rate Stability**: Validate Anime4K modes (`A`, `B`, `C`, `A+A`, `B+B`, `C+A`) at both `Mid-range` and `High-end` quality tiers on Apple A13 GPU in Safari, including sustained FPS stability and automatic fallback if frame drops occur.
- **Touch Gestures & Two-Tap Lock**: Confirm left brightness drag, right app-volume drag, horizontal seek preview/cancel, hold-to-speed + drag-up (`2×`–`4×`/`5×`), explicit Touch Magnifier mode, and two-tap Screen Lock do not conflict with iPadOS Safari edge-swipe navigation or scrolling.
- **Local Folder / Multi-File Import**: Verify Files app multi-file selection and `webkitdirectory` folder import behavior on iPadOS Safari (which does not expose `window.showDirectoryPicker()`), including re-importing after reload.
- **Native Picture-in-Picture vs. In-Page Mini-Player**: Verify Safari native PiP on native MP4/MOV playback and seamless In-Page Mini-Player fallback on MoviPlayer MKV playback without duplicate audio sessions.

## 2. Browser API Platform Limitations
- **Battery Status API on Safari / iPadOS**: `navigator.getBattery()` is supported in Chromium-based browsers and verified there, but is not exposed by WebKit/Safari on macOS or iPadOS. The top-right Battery Overlay intentionally stays hidden when `navigator.getBattery` is unavailable rather than displaying placeholder data.
- **MoviPlayer 5× Playback Rate**: The underlying MoviPlayer WASM audio/clock engine caps playback speed at `4×` (enforced honestly in `src/lib/playbackRateLogic.ts` and surfaced in the UI); `5×` is available on native `<video>` playback.
