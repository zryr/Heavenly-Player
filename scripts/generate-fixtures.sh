#!/usr/bin/env bash
set -euo pipefail

mkdir -p fixtures
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

FONT_PATH="/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
if [ ! -f "$FONT_PATH" ]; then
  FONT_PATH="$(find /usr/share/fonts -name "*.ttf" | head -n 1)"
fi

# 1. Create bright (0-4s) and dark (4-8s) video segments, concatenated to 8s 720p H.264
ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "color=c=#e8edf7:s=1280x720:d=4:r=24,drawbox=x=80:y=80:w=1120:h=560:color=#c9d5ee@0.8:t=fill,drawbox=x=160:y=160:w=960:h=400:color=#f5f7fc@0.9:t=fill" \
  -f lavfi -i "color=c=#0a0b12:s=1280x720:d=4:r=24,drawbox=x=120:y=100:w=1040:h=520:color=#151726@0.9:t=fill" \
  -filter_complex "[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]" \
  -map "[v]" -c:v libx264 -profile:v high -level 4.0 -pix_fmt yuv420p -g 24 -crf 24 -preset veryfast \
  "$TMP_DIR/video.mp4"

# 2. Generate two distinguishable AAC audio tracks (440Hz = jpn, 660Hz = eng)
ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "sine=frequency=440:sample_rate=48000:duration=8" \
  -af "volume=0.2" -c:a aac -b:a 96k -ac 2 "$TMP_DIR/audio_jpn.m4a"

ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "sine=frequency=660:sample_rate=48000:duration=8" \
  -af "volume=0.2" -c:a aac -b:a 96k -ac 2 "$TMP_DIR/audio_eng.m4a"

# 3. Create styled ASS subtitle tracks referencing DejaVu Serif Bold
cat > "$TMP_DIR/dialogue.ass" <<'EOF'
[Script Info]
Title: Heavenly Player Reference Track
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVu Serif,44,&H00FFFFFF,&H000000FF,&H0012101C,&H80000000,-1,0,0,0,100,100,0,0,1,3,1.5,2,48,48,42,1
Style: Sign,DejaVu Serif,36,&H00FFDFC8,&H000000FF,&H00221834,&H80000000,-1,0,0,0,100,100,1.5,0,1,2.5,0,8,30,30,32,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 1,0:00:00.20,0:00:03.80,Sign,,0,0,0,,{\an8\pos(640,68)}EPISODE 03 · DAYLIGHT VERIFICATION SCENE
Dialogue: 0,0:00:00.40,0:00:02.60,Default,Hero,0,0,0,,This bright frame checks subtitle contrast over daylight skies.
Dialogue: 0,0:00:02.80,0:00:05.20,Default,Companion,0,0,0,,Switching to evening light—styled libass borders stay crisp.
Dialogue: 1,0:00:04.20,0:00:07.80,Sign,,0,0,0,,{\an8\pos(640,68)}NIGHTFALL · EMBEDDED FONT TEST
Dialogue: 0,0:00:05.40,0:00:07.70,Default,Hero,0,0,0,,Use Align here in the transcript to lock timing to the millisecond.
EOF

cat > "$TMP_DIR/signs.ass" <<'EOF'
[Script Info]
Title: Signs and Songs
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sign,DejaVu Serif,36,&H00E4DDFF,&H000000FF,&H00181228,&H80000000,-1,0,0,0,100,100,1.5,0,1,2.5,0,8,30,30,32,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 1,0:00:00.20,0:00:03.80,Sign,,0,0,0,,{\an8\pos(640,68)}[SIGN] DAYLIGHT VERIFICATION SCENE
Dialogue: 1,0:00:04.20,0:00:07.80,Sign,,0,0,0,,{\an8\pos(640,68)}[SIGN] NIGHTFALL · EMBEDDED FONT TEST
EOF

# 4. Mux standard MP4 fixture
ffmpeg -y -hide_banner -loglevel error \
  -i "$TMP_DIR/video.mp4" -i "$TMP_DIR/audio_jpn.m4a" \
  -map 0:v -map 1:a -c copy -movflags +faststart \
  "fixtures/sample-standard.mp4"

# 5. Mux dual-audio + dual-ASS + attached-font MKV fixture
ffmpeg -y -hide_banner -loglevel error \
  -i "$TMP_DIR/video.mp4" \
  -i "$TMP_DIR/audio_jpn.m4a" \
  -i "$TMP_DIR/audio_eng.m4a" \
  -i "$TMP_DIR/dialogue.ass" \
  -i "$TMP_DIR/signs.ass" \
  -map 0:v -map 1:a -map 2:a -map 3:s -map 4:s \
  -c:v copy -c:a copy -c:s ass \
  -metadata:s:a:0 language=jpn -metadata:s:a:0 title="Japanese Stereo" \
  -metadata:s:a:1 language=eng -metadata:s:a:1 title="English Dub" \
  -metadata:s:s:0 language=eng -metadata:s:s:0 title="English Full Dialogue" \
  -metadata:s:s:1 language=eng -metadata:s:s:1 title="Signs & Songs" \
  -attach "$FONT_PATH" -metadata:s:t:0 mimetype=application/x-truetype-font -metadata:s:t:0 filename=DejaVuSerif-Bold.ttf \
  "fixtures/[Heavenly] Sample Anime - 03v2 (720p H264 Dual-Audio) [A1B2C3D4].mkv"

# 6. Create malformed MKV fixture for error/recovery testing
printf '\x1a\x45\xdf\xa3CORRUPT_HEAVENLY_FIXTURE_NOT_A_VALID_MATROSKA_STREAM_0000' > "fixtures/malformed-corrupt.mkv"

ls -lh fixtures/
