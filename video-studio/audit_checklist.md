# MotionArena Release Audit Checklist & `MA-VQ v1.0` Scorecard

Every video bundle and companion article must pass both automated checks and direct human/multimodal sight-and-sound verification before delivery.

---

## 1. `MA-VQ v1.0` 100-Point Video Quality Rubric

| Dimension | Max | Scoring Breakdown |
| :--- | :---: | :--- |
| **1. Experimental Integrity & Track Purity** | **25** | Zero cheating / zero fabricated stats (`12`) + clear `Cross-Model` or `Cross-Harness` disclosure (`8`) + honest failure/timeout reporting (`5`) |
| **2. Hook, Contrast & Story Payoff** | **20** | `0–3s` high-stakes hook (`6`) + genuine highlight moments & inner-monologue contrast (`10`) + true elimination / decisive finale & leaderboard (`4`) |
| **3. Audio Purity & Musical Breathing** | **20** | Natural `1.0x` clear voice(s) (`7`) + zero clashing tracks & mastered `-16 LUFS` single stereo AAC (`7`) + emotional OST cues with real pure-music breathing (`6`) |
| **4. Mobile Visual Legibility & 60fps Craft** | **20** | Broadcast `1080×1920 @ 60fps CFR bt709` (`6`) + zero occlusion of focal stage/units (`7`) + readable at `360px` phone width with zero orphan single-char lines (`7`) |
| **5. Covers & Delivery Completeness** | **15** | Clean `9:16` + `3:4` conflict covers matching real standings (`6`) + complete subtitles, QA sheet, production record & verified SHA-256 (`9`) |

- **Pass Threshold**: **`>= 85 / 100`** and **`0 VETO`**
- **Flagship Target**: **`>= 95 / 100`** and **`0 VETO`**

### Hard `VETO` Triggers (Any Single Hit = Immediate Rework)
1. Any score, turn number, quote, or winner contradicts the saved `.jsonl` trace.
2. Mixing `Cross-Harness` and `Cross-Model` claims in title, narration, or leaderboard.
3. Robotic OS speech synthesis or forced speed-up (`atempo > 1.05`).
4. Dual foreground audio tracks clashing, clipping (`TP > -1.0 dBFS`), or missing pure-OST breathing room (`> 88%` wall-to-wall voiceover).
5. Non-compliant video stream (`yuvj420p`, VFR, missing `bt709` tags, wrong aspect ratio).
6. Popups, banners, or captions covering active characters, boards, or decisive visual action.
7. Unreadable `< 9px` equivalent ant text on the `360px` phone preview sheet or missing-glyph tofu boxes.
8. Developer/engineering notes or AI-generation remarks left in audience-facing titles, subtitles, or covers.
9. Any secret credential, auth header, cookie, or private local filesystem path leaked into public artifacts or traces.

---

## 2. Export Package Completeness Checklist

```text
exports/<episode-slug>/
├── <episode-slug>-final-v01.mp4       # Master 1080x1920 60fps H.264 + 1x 48kHz stereo AAC
├── covers/                            # Both 9:16 (1080x1920) & 3:4 (1080x1440) PNG covers
├── <episode-slug>.zh-Hans.srt         # Frame-synced primary subtitles (optional .en.srt)
├── qa/
│   ├── <episode-slug>_grid.jpg        # 4x4 uniform frame contact sheet
│   └── <episode-slug>_qa.mp3          # Quick audition audio bounce
├── production-record.md               # Includes promo-video-taxonomy/1.0 JSON + verified stats
└── checksums.sha256                   # Passes `shasum -a 256 -c checksums.sha256`
```

---

## 3. Copy-Paste Automated Verification Commands

### 3.1 Video & Audio Broadcast Spec (`ffprobe`)
```bash
ffprobe -v error -show_format -show_streams -of json exports/<slug>/<slug>-final-v01.mp4
```
Verify:
- Video: `1` stream, `1080×1920`, `h264`, `r_frame_rate = 60/1`, `pix_fmt = yuv420p`, `color_range = tv`, `color_space = bt709`, `color_primaries = bt709`, `color_transfer = bt709`.
- Audio: `1` stream, `aac`, `sample_rate = 48000`, `channels = 2`.

### 3.2 Integrated Loudness & True Peak (`ffmpeg loudnorm`)
```bash
ffmpeg -hide_banner -i exports/<slug>/<slug>-final-v01.mp4 \
  -af "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json" -f null -
```
Verify: `input_i` in **`[-17.5, -14.5]` LUFS** (target `-16.0`), `input_tp <= -1.0 dBFS` (target `<= -1.5 dBFS`).

### 3.3 Checksum Integrity
```bash
(cd exports/<slug> && shasum -a 256 -c checksums.sha256)
```

### 3.4 Secret & Private-Path Leak Scan (Must Return 0 Hits)
Run a recursive grep over `video-studio/` and `traces/` to confirm **zero hits** for:
- Home or mounted-volume absolute paths (macOS/Linux user home directories, external volume mount prefixes, or Windows drive paths)
- Provider API keys, personal access tokens, cloud access key IDs, authorization headers, cookies, or query-string session credentials
- Localhost service ports or internal private workspace slugs

### 3.5 Audience-Facing Copy Cleanliness Scan (Must Return 0 Hits)
Scan `.srt`, titles, descriptions, and article HTML for forbidden engineering remarks and AI cliches:
- Dev/tool leaks: `1080p`, `2160p`, `4K`, `TTS`, `AI生成`, `Google Flow`, `NEW RELEASE`, `TODO`, `FIXME`, `draft.json`, `[E1]`.
- Cliches: `值得一提的是`, `总而言之`, `不难发现`, `让我们一起探索`, `在这个快节奏的时代`.
- Xiaohongshu check: title strictly **`1–20` characters**, **`<= 4` hashtags**, zero off-platform solicitation.

---

## 4. Mandatory Sight-and-Sound Sign-Off

Automated scripts cannot catch visual clutter or awkward TTS pronunciation. Before marking any release done:
1. **Inspect Visuals Directly**: Open the `360px` phone preview sheet, the `4×4` QA contact sheet, and BOTH `9:16` and `3:4` covers — verify crisp CJK rendering, clear focal contrast, and zero overlap.
2. **Audition Audio Directly**: Listen to at least 3 segments (opening hook, mid-video music transition/character dialogue, climax drop + outro) — verify distinct voices, natural `1.0x` pacing, zero clipping, and clean OST ducking.

---

## 5. Companion Mobile Article 5-Gate Summary

When shipping a companion WeChat Official Account article alongside the video:
1. **Platform Compliance**: Title `1–32` chars, single-line plain-text digest `20–120` chars, HTML `<= 20,000` chars, no `<script>`/`<style>`/inline `<svg>`, no secrets or solicitation spam.
2. **Formula & Image Safety**: Zero raw `$...$`/`$$...$$`/LaTeX, images PNG/JPG `< 1 MB`, opaque backgrounds safe in dark mode.
3. **Zero Dev-Note Leaks**: Zero tool names, internal IDs, workflow filenames, or local paths in prose or attributes.
4. **Anti-Over-Annotation**: `<= 1` explicit note marker (`注：`/`说明：`), max `44` chars per parenthetical, `<= 2` per paragraph, parenthetical ratio `<= 18%`, zero AI meta-chatter.
5. **Mobile Image Readability**: Non-cover diagrams `W/H <= 1.40` (recommended `1080×1350`), body text `>= 36px` (`>= 11 CSS px` at `350px` phone width), and compact cards (`>= 60%` vertical text fill, `<= 25%` bottom void).
