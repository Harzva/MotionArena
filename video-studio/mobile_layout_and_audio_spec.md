# Mobile-First Visual Layout, Audio Mastering & 60fps Render Spec

Engineering specification for producing mobile-legible `1080×1920` 60fps videos and companion `1080×1350` mobile article infographics with zero rework.

---

## 1. Mobile-First 9:16 Video Layout (`1080×1920`)

On a typical smartphone (`360–430 CSS px` wide), a `1080px` canvas renders at **~1/3 physical scale**. Anything smaller than `24px` on the 1080p canvas shrinks below `8px` on phones and becomes unreadable noise.

### Vertical Pixel Budget (`1920px` Total)

| Band | Y Range | Height | Share | Design Rule |
| :--- | :---: | :---: | :---: | :--- |
| **Top Safe Margin** | `0..63` | `64px` | `3.3%` | Keep clear of status bar / platform notch |
| **Header + Giant Score Strip** | `64..268` | `204px` | `10.6%` | Single punchy headline + max 4–6 bold mono counters (no tiny 18px sub-rows) |
| **Primary Visual Stage** | `284..1324` | **`1040px`** | **`54.2%`** | **Hard floor `>= 52%` (`>= 1000px`)**; crop & zoom active arena `1.8×–2.4×` if needed |
| **Single-Line Tactical Ribbon** | `1342..1426` | `84px` | `4.4%` | Short `4–10` char tactic or round callout only |
| **Giant Primary Subtitles** | `1460..1590` | `130px` | `6.8%` | Auto-wrap `<= 14` chars/line; **hide completely during pure-OST climax drops** |
| **Bottom Platform UI Safe Zone** | `1620..1920` | `300px` | `15.6%` | Clear of Douyin/Channels/Shorts captions, avatars, and progress bars |

### Typography Hard Floors (`1080×1920` Canvas)

| Layer | Canvas Font Size | Effective `360px` Phone Size | Styling Notes |
| :--- | :---: | :---: | :--- |
| Main Title / Cover Hook | `54–64px` Heavy | `18–21px` | `<= 13` chars per line, zero horizontal squash (`maxWidth` squeezing forbidden) |
| Primary Subtitle | `50–56px` Heavy | `17–19px` | `8–10px` high-contrast dark stroke; max 2 lines |
| Top Roster / Score Numbers | `36–42px` Bold Mono | `12–14px` | Short label + 1 big metric only |
| In-Stage Callouts / Thought Bubbles | `30–38px` Bold | `10–13px` | Rendered natively at 1080p (never rely on scaled tiny canvas text) |

### Visual Hygiene Rules
- **No stacked double text boxes at the bottom**: Never stack a 3-line commentary panel above the subtitle bar.
- **No unzoomed 2×2 postage-stamp grids**: Suppress tiny native canvas nameplates and draw crisp vector callouts on the 1080p overlay.
- **Dual Covers Rendered Deterministically from Code**:
  - `1080×1920` (`9:16`) for WeChat Channels, Douyin, YouTube Shorts.
  - `1080×1440` (`3:4`) for Xiaohongshu and Bilibili vertical feed cards.
  - Cover numbers and standings must bind directly to `match_sim.json` (zero hardcoded mismatches).
- **Mandatory `360px` Phone Contact Sheet QA**: Before running a full 60fps render, render `8–12` keyframe PNGs plus a `360px`-wide downscaled contact sheet (`scale=360:640:flags=lanczos`) and inspect every frame visually.

---

## 2. Companion Mobile Article Infographics (`1080×1350`)

For WeChat Official Account and Zhihu mobile reading (effective phone body width `~350 CSS px`):
- **Aspect Ratio**: Use `1080×1350` (`4:5`), `1080×1080` (`1:1`), or `1080×1440` (`3:4`). Strictly enforce **`W / H <= 1.40`** (never drop `16:9` or `16:10` desktop slide charts into a mobile article).
- **Minimum Font Sizes (`1080px` wide canvas)**:
  - Headline `>= 56px` (~18 CSS px on phone)
  - Card title `>= 40px` (~13 CSS px)
  - Body / insight text **`>= 36px`** (~11.7 CSS px; hard floor `>= 34px`, `< 28px` fails)
  - Footer / caption `>= 30px` (~9.7 CSS px)
- **Compact Cards (Zero Wasted White Boxes)**: Never stretch empty fixed-height cards; text must occupy **`>= 60%`** of card height with **`<= 25%`** bottom blank margin.
- **Dark-Mode & Size Safety**: Always render with an opaque background (never transparent PNG with dark ink that vanishes in dark mode), use real system CJK fonts (zero missing-glyph tofu boxes), and keep every image strictly **`< 1 MB`**.

---

## 3. Audio-First OST, SFX & Single-Track Mastering Spec

### Step A — Voiceover Timing (`timeline.json`)
1. Synthesize each cue at **`1.0x` native speed** (never apply `atempo > 1.05`; trim script word count instead).
2. Insert natural `0.65–0.90s` breath gaps between narration beats and deliberate **`8–35s` pure-OST drops** at climax peaks.
3. Measure exact clip durations via `ffprobe` to emit `timeline.json` (start/end seconds and frame indices at `60fps`) and `.srt` subtitles simultaneously.

### Step B — Multi-Cue OST Crossfading
Normalize each music segment (`loudnorm=I=-18:TP=-2.0:LRA=9`, `48kHz stereo`), extend each non-final cue by the next cue's crossfade duration `xfade` (default `1.6s`) so total duration stays millisecond-exact, and chain with triangular crossfades:

```text
acrossfade=d=1.6:c1=tri:c2=tri
```

| Dramatic Mood | Cue Strategy | Relative Gain |
| :--- | :--- | :---: |
| Opening Hook | Iconic recognizable motif | `0.0 dB` |
| Setup / Mid-Game | Steady rhythmic groove | `-0.5 dB` |
| Betrayal / Blunder | Abrupt `0.4s` silence + ironic/tense cue | `+0.5 dB` |
| Final Showdown / Collapse | High-energy climax track (voice drops out!) | `+1.0 dB` |
| Leaderboard / Outro | Resolution theme with `2.2s` smooth fade-out | `0.0 dB` |

### Step C — Sidechain Ducking + Tactile SFX + Two-Pass `-16 LUFS` Mastering
- **Strip raw game foreground noise** when narration is present so two foreground tracks never fight.
- Layer synced `48kHz` stereo micro-SFX (slash, radar ping, coin clack, alarm, gavel, elimination bass drop) on non-overlapping visual impact frames.
- Duck BGM smoothly under voiceover (`-16.5` to `-20 dB` base gain + `sidechaincompress`), apply a soft true-peak limiter, and run two-pass linear `loudnorm`:

```bash
# Example single-track sidechain ducking + safety limiter + two-pass loudnorm
# Pass 1: measure true loudness stats
ffmpeg -hide_banner -i narration.wav -i ost_full.wav -i sfx_mix.wav \
  -filter_complex "\
    [0:a]asplit=2[v_main][v_sc]; \
    [1:a]volume=-16.5dB[bgm_lvl]; \
    [bgm_lvl][v_sc]sidechaincompress=threshold=0.02:ratio=5.5:attack=15:release=260:makeup=1[bgm_duck]; \
    [v_main][bgm_duck][2:a]amix=inputs=3:duration=longest:dropout_transition=0:normalize=0, \
    alimiter=limit=0.60:level=false:attack=1.5:release=50, \
    loudnorm=I=-16.0:TP=-2.5:LRA=11:print_format=json" \
  -f null -

# Pass 2: apply linear=true with measured_I / measured_TP / measured_LRA / measured_thresh
# Target final muxed AAC loudness: I = -16.0 +/- 1.5 LUFS, TP <= -1.5 dBFS
```

---

## 4. Broadcast 60fps Parallel Rendering & FFmpeg 9 Encoding

### Two-Phase Render Architecture
1. **Phase 1 (`--preview --render-covers`)**: ~15s. Render 8–12 keyframes, `360px` phone readability sheet, and both `9:16` + `3:4` covers. Fix all visual bugs before Phase 2.
2. **Phase 2 (`--render-video --workers 4..6`)**: Partition `[0, totalFrames)` into `N` equal chunks. Each worker drives a Headless Chromium + Canvas 2D page piping frames into its own closed-GOP FFmpeg encoder, followed by lossless `concat` and audio muxing.

### FFmpeg 9 Safe Broadcast Flags

> **FFmpeg 9 Pitfalls Avoided**:
> 1. Never use removed `-vsync cfr`; always use **`-fps_mode cfr`**.
> 2. Never pipe raw `mjpeg` straight into `libx264` without range conversion — it emits `yuvj420p` (full range) and fails broadcast/platform gates. Always force `in_range=full:out_range=tv,format=yuv420p`.

```bash
# Per-chunk video worker (closed GOP 60 for seamless lossless concat)
ffmpeg -y -f image2pipe -vcodec mjpeg -framerate 60 -i pipe:0 \
  -vf "scale=1080:1920:in_range=full:out_range=tv,format=yuv420p" \
  -c:v libx264 -profile:v high -level:v 4.2 -crf 17 -preset medium \
  -r 60 -fps_mode cfr -g 60 -keyint_min 60 -sc_threshold 0 \
  -pix_fmt yuv420p -color_range tv \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -bsf:v "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0" \
  chunk_00.mp4

# Lossless concat + single-track 48kHz stereo AAC mux
ffmpeg -y -f concat -safe 0 -i chunks.txt -i audio/final_mix.wav \
  -map 0:v:0 -map 1:a:0 -c:v copy \
  -c:a aac -b:a 192k -ar 48000 -ac 2 \
  -movflags +faststart -shortest \
  exports/<slug>/<slug>-final-v01.mp4
```
