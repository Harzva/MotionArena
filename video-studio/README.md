# MotionArena Video Studio — Open-Source AI Battle Video Production Kit

Turn real, unscripted AI game traces from [`../traces/`](../traces/) (`CC-BY-4.0`) into broadcast-grade **9:16 60fps** viral short and mid-form videos for Douyin, WeChat Channels, Bilibili, Xiaohongshu, and YouTube.

This pack distills a battle-tested, non-parametric production pipeline (**VPA v1.0** + **MA-VQ v1.0**) designed for both human creators and autonomous coding/video agents (`Claude Code`, `Codex CLI`, `Gemini CLI`, `OpenClaw`).

---

## Core Production Principles (Non-Negotiable)

1. **Strict Track Isolation (`Cross-Harness` vs `Cross-Model`)**
   - **Series A (`cross-harness`)**: Lock the exact same base model, seed, and tool whitelist across all seats; vary only the reasoning harness (`Direct`, `ReAct`, `Plan-Exec`, `Reflexion`).
   - **Series B (`cross-model`)**: Lock the exact same harness, prompt, seed, and tool whitelist; compare real frontier and open-weight models head-to-head.
   - Never conflate the two tracks in titles, covers, voiceovers, or production records.
2. **Zero-Cheating Real Matches & Honest Failure Reporting**
   - Disable built-in demo/bot auto-loops on page load before stepping any LLM seat, and assert a pristine Turn-0 state.
   - Never fabricate moves, silently substitute a stronger model mid-run, or hide timeouts/truncations — honest failures and bizarre reasoning loops often create the strongest moments.
3. **Audio-First "Breath-and-Drop" Pacing**
   - Generate voiceover lines at natural `1.0x` native speed (never `atempo > 1.05` and never robotic OS TTS), measure exact millisecond timestamps, and build `timeline.json` *before* rendering a single video frame.
   - Never narrate wall-to-wall over the climax: preserve **25%–75% pure-OST + tactile SFX breathing room** so music drops and decisive plays shine.
4. **Mobile-First Giant Typography (`360px` Scale Rule)**
   - Phones render `1080×1920` video at roughly **1/3 scale (~360px wide)**. Main stage height must occupy **`>= 52%` (`>= 1000px`)** of the screen, main titles `>= 54px`, subtitles `>= 50px`, and HUD counters `>= 36px`.
   - Always inspect a `360px`-wide preview sheet before launching a full 60fps render.
5. **Single-Track `-16 LUFS` Mastering & Broadcast 60fps CFR**
   - Strip raw clashing game foreground noise when adding narration; sidechain-duck multi-cue music under voice + crisp synced SFX; master to **`I = -16.0 ± 1.5 LUFS`**, **`TP <= -1.5 dBFS`**, single `48kHz` stereo AAC track.
   - Encode `1080×1920 @ 60fps CFR`, `H.264 High@4.2`, `yuv420p`, `tv` range, `bt709×3`, closed GOP 60 for lossless parallel chunk concatenation.
6. **Audience-First Copy & Zero-Leak Hygiene**
   - Write directly for viewers — zero engineering/AI-tool remarks (`1080p`, `60fps`, `AI-generated`, `TTS`, internal workflow IDs) in titles, subtitles, or covers.
   - Keep all public traces, scripts, and docs 100% free of API keys, auth tokens, cookies, and private local filesystem paths.

---

## Kit Contents

| File | Purpose |
| :--- | :--- |
| [`VPA_v1_formulas.md`](./VPA_v1_formulas.md) | **Viral Pipeline Algorithm (`VPA v1.0`)**: 6-stage closed loop (`Discover -> Deconstruct -> Formula -> Synthesize -> Reward -> Update`), 4-channel search matrix, composite viral scoring formula, 6D teardown benchmarks, and `F1–F5` structural recipes. |
| [`video_script_prompts.md`](./video_script_prompts.md) | **Copy-Paste Prompt Templates**: Fair-locked live match simulation (strategy, social deduction, game theory), trace highlight mining, `F1`/`F2` Breath-and-Drop voiceover scripting, multi-platform audience copy, and dual-cover framing. |
| [`mobile_layout_and_audio_spec.md`](./mobile_layout_and_audio_spec.md) | **Engineering & Creative Spec**: `1080×1920` vertical pixel budget, `360px` phone legibility thresholds, dual covers (`9:16` + `3:4`), companion `1080×1350` mobile article infographics, Audio-First OST crossfade & sidechain-ducking math, and FFmpeg 9 parallel closed-GOP encoding commands. |
| [`audit_checklist.md`](./audit_checklist.md) | **Release Gate & `MA-VQ v1.0` Scorecard**: 100-point rubric (`>= 85` pass / `>= 95` flagship), hard `VETO` triggers, delivery package manifest, copy-pasteable `ffprobe` / `loudnorm` / privacy audit commands, and sight-and-sound QA sign-off. |

---

## 6-Stage End-to-End Production SOP

| Stage | Inputs | Outputs | Hard Gate |
| :--- | :--- | :--- | :--- |
| **1. Discover & Select Formula** | Topic + cross-domain isomorphic terms | Ranked reference teardown + selected `F1–F5` recipe | 6D teardown completed (`F_hook <= 3s`, `F_clutter <= 2`) |
| **2. Live Fair-Locked Match** | `index.html` or standalone game harness + LLM API | `sim/match_sim.json` + sanitized `traces/*.jsonl` | Anti-autoLoop asserted, Turn-0 clean, 0 leaks |
| **3. Audio-First Script & Mix** | Trace highlights + natural `1.0x` voice + OST + SFX | `timeline.json` + `audio/final_mix.wav` + `.srt` | `-16 ± 1.5 LUFS`, `TP <= -1.5 dBFS`, pure-OST breathing met |
| **4. Preview QA First** | Renderer `--preview` mode + `timeline.json` | 8–12 keyframes + `360px` phone sheet + `9:16`/`3:4` covers | Visual inspection confirms 0 overlap, 0 clipping, readable at `360px` |
| **5. Parallel 60fps Render** | 4–6 Chromium/Canvas workers + FFmpeg closed GOP 60 | `exports/<slug>/<slug>-final-v01.mp4` | `1080×1920`, `60fps CFR`, `yuv420p`, `tv`, `bt709×3`, 1× AAC |
| **6. Audit & Feedback Loop** | Export bundle + `checksums.sha256` + `production-record.md` | Verified release package + 24h/72h `viral-feedback-ledger.jsonl` | `MA-VQ >= 85` (target `>= 95`), `0 VETO`, `0 FAIL` |

---

## Quickstart Directory Layout (Per Episode)

```text
episodes/<episode-slug>/
├── episode-manifest.json      # Track lock, model roster, formula_id, audio/video spec
├── sim/
│   └── match_sim.json         # Full deterministic state snapshots + real model thoughts
├── audio/
│   ├── segs/                  # Per-cue 1.0x voiceover clips
│   ├── sfx/                   # 48kHz stereo tactile sound effects
│   ├── bgm_plan.json          # Multi-cue OST crossfade timeline
│   └── final_mix.wav          # Mastered -16 LUFS single-track stereo mix
├── timeline.json              # Frame-accurate 60fps audio-driven scene schedule
├── render/
│   └── render_episode.mjs     # Supports --preview, --render-covers, --workers N
└── exports/
    ├── <slug>-final-v01.mp4
    ├── covers/                # 1080x1920 (9:16) & 1080x1440 (3:4)
    ├── <slug>.zh-Hans.srt
    ├── qa/                    # 4x4 contact sheet, 360px phone check, _qa.mp3
    ├── production-record.md
    └── checksums.sha256
```

---

## License

- **Prompts, Formulas, Specs & Templates (`video-studio/`)**: `MIT`
- **MotionArena Match Traces & Replays (`../traces/`)**: `CC-BY-4.0` — free for commercial and non-commercial video creation with attribution to `https://github.com/Harzva/MotionArena`.
- **Music Boundary**: Commercial game soundtracks remain the property of their respective copyright holders. For commercial external distribution, swap `bgm_plan.json` cues to royalty-free or locally synthesized tracks before mastering.
