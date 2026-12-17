# Heavenly Player

An iPad- and desktop-friendly static web player for local anime, movies, and TV files — designed for free GitHub Pages hosting with zero required backend, API key, or database.

## Engine Selection & Playback Architecture

- **MKV & multi-track containers (`MoviPlayer 0.4.1`)**: Demuxes local `File` streams via bounded reads, prefers hardware WebCodecs decoding with FFmpeg WASM fallback, switches audio tracks cleanly, and exposes its Web Audio clock so both **5-band Equalizer** and **true signed ± audio delay** (delaying *and* advancing sound relative to the picture) work seamlessly.
- **Common web containers (`.mp4`, `.m4v`, `.mov`, `.webm`)**: Opens on the lightweight native `<video>` path when supported, with automatic fallback to `MoviPlayer` if the browser rejects the video/audio codec — plus a one-click engine switch in the Audio menu if signed negative audio advance is needed.
- **Styled ASS Subtitles (`JASSUB` libass WASM + Matroska Font Attachments)**: `@cryguy/mkv-subtitle-extractor@1.0.1` runs over a local `Blob.slice()` adapter (zero network requests) to extract full ASS scripts and attached `.ttf`/`.otf` fonts from MKV files and feed them into `JASSUB`. Toggle `libass` off at any time for a readable basic text fallback, or import local `.ass`/`.srt`/`.vtt` files.
- **Color & Shaders**: The preview keeps the original framing and brightness. The **Anime 4K** preset blends Crisp Anime and Vivid Pop and switches off upscaling. It changes playback colors only. Choose a shader separately to combine the look with upscaling.
- **Lite (WebGL2)**: A single pass combines bilinear scaling, bounded sharpening and color adjustment. A 640×360 source becomes 1280×720 and 1280×720 becomes 1920×1080. Larger sources retain their native size. Lite uses no CNN models.
- **Anime4K v4 (WebGL2)**: Modes A, B, C, A+A, B+B and C+A use the M or VL shader chains. Upscaling is off by default. The original video remains available when WebGL2 is unsupported.
- **Static Subpath Hosting**: `vite.config.ts` sets `base: './'`, and all WASM/worker/font assets live under `public/vendor/` resolved relative to `document.baseURI` so GitHub Pages repository subpaths (e.g. `https://<user>.github.io/heavenly-player/`) work out of the box.

## Commands

```bash
npm install
npm run dev                         # Local dev server on port 3000
npm run lint                        # TypeScript check
npx tsx --test src/lib/core.test.ts # Unit tests (parsers, resume, subtitle auto-picker, anime sync, School Mode)
npm run build                       # Static production bundle in dist/
bash scripts/generate-fixtures.sh   # Regenerate original MP4, dual-audio ASS+font MKV, and malformed MKV fixtures
```

## Optional OAuth Configuration (AniList & MyAnimeList)

Both trackers start **off** by default. Ordinary local playback, resume, subtitles, and audio never require an account.

- **AniList**: Create an AniList OAuth client whose redirect URI matches your directly hosted HTTPS URL, paste the Client ID into **Anime Tracking → Configure accounts**, and sign in.
- **MyAnimeList**: MAL blocks browser CORS preflights on its token and API v2 endpoints. Deploy the optional standalone connector in `connectors/mal-oauth-proxy/server.mjs` with `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, and `ALLOWED_ORIGINS` set in server environment variables, then paste its URL into the MAL connector field. Never put client secrets in the static frontend.

## Real-Device iPad Acceptance Checklist (9th-Gen iPad · iPadOS 26.6.1 · Safari)

1. Open the GitHub Pages URL in Safari on the 9th-generation iPad and import your local Re:Zero MKV from Files.
2. Verify visible video frames, sound, and smooth motion; check **Settings → Diagnostics** for container, codec, decoder path, and presented/dropped frames.
3. Switch between available audio tracks and confirm playhead continuity.
4. Verify styled ASS subtitles and embedded fonts render crisply over bright and dark scenes; pause, seek to middle and near the end, and rotate between portrait and landscape.
5. Verify tap-to-reveal controls, bottom-sheet menus, and Full-Window / Fullscreen transitions keep custom controls and captions reachable.
6. Lock the iPad or switch apps briefly, return to Safari, and verify Tap-to-Play or Reselect-file recovery preserves the saved resume position.
7. Open **Color & Shaders** on a paused frame. Check brightness and framing before and after opening, then compare **Off**, **Lite** and **Mode A**. Choose **Presets → Anime 4K** and confirm the shader switches to Off. Verify playback, seeking and compare on both video engines.

## Known Gaps & Proxy Notes

- Physical 9th-generation iPad Safari playback of your private Re:Zero MKV and live signed-in AniList/MAL OAuth remain manual release checks.
- Proxy compatibility (Node Unblocker, Scramjet, eProxy/libcurl): Heavenly Player uses purely relative static paths (`./vendor/...`) and warns users before OAuth if a proxy path wrapper is detected. Live proxy verification requires an external test deployment.
