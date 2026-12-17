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

### Set up tracking

1. Open a video on the direct HTTPS site. In **More → Anime Tracking → Configure accounts**, copy the displayed redirect URL, including the trailing slash. On production it is `https://heavenly-player.vercel.app/`. Always sign in from the same browser tab. Reopen the local file after returning.
2. For **AniList**, open [Developer Settings](https://anilist.co/settings/developer), create a client named Heavenly Player, and enter the copied redirect. Paste the numeric client ID into the player, then select **Sign in with AniList** and approve access.
3. For **MyAnimeList**, register a web app in [API settings](https://myanimelist.net/apiconfig) and use the same redirect. Prepare the connector below. Paste the public client ID and the connector base URL into the player, then choose **Sign in with MyAnimeList** and approve access.
4. Check that each desired provider shows **Connected** and is enabled. Search the title and choose the correct season. An AniList result can carry both service IDs. A local-only match has no remote ID. Confirming a match can set the show to Watching. Confirm **Watched** at the end to advance progress. Check the per-service results before retrying.
5. If a login expires, reconnect. Disconnect on shared devices. The browser stores account tokens locally and excludes them from profile backups. Revoking access in the provider’s settings also invalidates its authorization.

### Run the MyAnimeList connector

The static site needs a separate HTTPS Node service for MAL. It handles the code exchange and forwards list requests. Only use a service you control or trust with account tokens.

- Use this repository as the service source, with its root as the working directory and Node 22 or newer. Install with `npm install` and start with `node connectors/mal-oauth-proxy/server.mjs`.
- Set `MAL_CLIENT_ID` to the registered ID, `MAL_CLIENT_SECRET` to the app secret, and `ALLOWED_ORIGINS` to `https://heavenly-player.vercel.app` without a trailing slash. Use the host's assigned `PORT` or the default 8787. Store secrets only in the connector's server environment.
- Check `https://YOUR-HOST/api/health` for `configured: true`. Paste only `https://YOUR-HOST` in the player. For a failed exchange, check the exact redirect, allowed origin and matching client IDs. Changing the connector disconnects the old account.

### Playback controls

- For a black or frozen picture, use **Color & Shaders → Shaders → Refresh picture** or **More → Refresh picture** on narrow screens. The player reopens the same source at your position, keeps your tracks, turns off the upscaler and visualizer, and shows Original. Pick a preset or move a slider to see colors again. If Safari suspends audio, tap Play. If the picture stays black, choose **Reload & reimport**. This saves your position, reloads the entire page and opens Continue Watching. Select **Reimport folder** and choose the season folder in Files. The player checks the episode by content before seeking and restores the sorted queue and matching sidecar subtitles. If Safari closes the tab, open Continue Watching manually.
- On iPad, select MKV videos directly from Files. If a provider still grays out the file, use **Open folder** or **Continue Watching → Reimport folder**. The video stays on your device. Seek previews on iPad use frames already played to avoid a second decoder.
- The magnifier button and audio visualizer start off. Enable the visualizer in **Player settings → Gestures → Audio energy visualizer**.
- Right-click the video to toggle the magnifier. Show or hide its movable button in **Color & Shaders → Framing**. Drag the button to reposition it. Enable touch lens mode to drag the lens itself on a touchscreen.
- In **Subtitles → Tracks**, change size and placement for ordinary bottom-center dialogue. Standard at 100% restores authored styling. Positioned signs, drawings, karaoke and other detected typesetting keep their authored layout. Backdrop choices apply to plain text.
- In **Audio**, try Clear for speech or Leveler for volume normalization. Speech clarity adds a frequency adjustment over the saved equalizer. Leveler uses gated, smoothed RMS gain. DRC+ uses stronger Web Audio compression. These controls work on decoded audio and cannot isolate individual voices.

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
