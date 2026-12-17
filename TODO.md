# Heavenly Player — Remaining Manual & Device Verification Items

Items listed here are genuinely unverified or browser/hardware-dependent in the headless Linux Chromium build container.

## 1. Physical iPad Acceptance Check (iPad 9th Generation · iPadOS 26.6.1 · Safari)
- [ ] In iPadOS Files, check direct MKV selection from On My iPad and iCloud Drive. After **Reload & reimport**, try a wrong folder, then the correct season folder. Check saved time, next episode, sidecar subtitles, and behavior when Safari evicts the tab.
- [ ] Test **Refresh picture** on a physical iPad after sustained playback, rotation and backgrounding. Check native MP4, MKV with embedded and external subtitles, and a seekable stream. Confirm timestamps, paused/playing state and track offsets survive. Test memory fallback to Lite above the 96 MiB shader buffer estimate. Safari tab termination requires reopening the page.
- [ ] Check gamma, cool/warm balance and preset preview on physical Safari with shaders off and Lite enabled.
- **MKV + Styled ASS Subtitles**: Verify real Re:Zero MKV file playback, embedded audio track switching, and `jassub` (libass WebAssembly) styled subtitle rendering on physical iPad Safari.
- **WebGL2 Anime4K Thermal & Frame-Rate Stability**: Validate Anime4K modes (`A`, `B`, `C`, `A+A`, `B+B`, `C+A`) at both `Mid-range` and `High-end` quality tiers on Apple A13 GPU in Safari, including sustained FPS stability and automatic fallback if frame drops occur.
- **Touch Gestures & Two-Tap Lock**: Confirm left brightness drag, right app-volume drag, horizontal seek preview/cancel, hold-to-speed + drag-up (`2×`–`4×`/`5×`), explicit Touch Magnifier mode, and two-tap Screen Lock do not conflict with iPadOS Safari edge-swipe navigation or scrolling.
- **Local Folder / Multi-File Import**: Verify Files app multi-file selection and `webkitdirectory` folder import behavior on iPadOS Safari (which does not expose `window.showDirectoryPicker()`), including re-importing after reload.
- **Native Picture-in-Picture vs. In-Page Mini-Player**: Verify Safari native PiP on native MP4/MOV playback and seamless In-Page Mini-Player fallback on MoviPlayer MKV playback without duplicate audio sessions.

## 2. Browser API Platform Limitations
- **Battery Status API on Safari / iPadOS**: `navigator.getBattery()` is supported in Chromium-based browsers and verified there, but is not exposed by WebKit/Safari on macOS or iPadOS. The top-right Battery Overlay intentionally stays hidden when `navigator.getBattery` is unavailable rather than displaying placeholder data.
- **MoviPlayer 5× Playback Rate**: The underlying MoviPlayer WASM audio/clock engine caps playback speed at `4×` (enforced honestly in `src/lib/playbackRateLogic.ts` and surfaced in the UI); `5×` is available on native `<video>` playback.

## 3. Playback follow-up for physical devices

- [ ] On iPad 9 Safari and a low-end Chromebook, play the same 24 fps 720p and 1080p clips for ten minutes with Off, Lite, A and C. Compare FPS, dropped frames, heat and battery use. Check native video and MoviPlayer separately. If a frame counter stalls, inspect the media-clock fallback in `src/engine/anime4kPipeline.ts` before changing quality limits.
- [ ] Test OS PiP on Safari and Chrome with native MP4 and MKV canvas playback. Close from the OS window, switch files, retry after denial, and background the tab. Confirm one audio stream, no leftover mirror tracks and no frozen picture. Check the in-page mini-player where native PiP is blocked. Styled subtitles and filters remain in the player tab.
- [ ] Try a real mixed ASS track with attached fonts, dialogue, karaoke and signs. Check Low, Raised and 75–160% size while paused, playing and seeking. Confirm no movement in signs. Ambiguous signs authored like ordinary dialogue cannot be identified reliably. Consider a per-style opt-out for those files.
- [ ] Listen to speech, silence and loud action across both engines. Check Leveler pumping and clipping with extra boost. Measure perceived volume before changing gain limits. Codec-native E-AC3 metadata processing is outside the current Web Audio path.
- [ ] Verify both OAuth flows with owner-controlled test accounts and a configured MAL connector. Check matching IDs, Watching, Watched, retry, disconnect and expired credentials. Do not log codes or tokens. Real account writes require explicit permission.
