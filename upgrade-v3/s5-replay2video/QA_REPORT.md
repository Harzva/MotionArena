# MotionArena M3 (`s5-replay2video`) Independent QA & Acceptance Report

> **Verifier:** `s5-qa` (independent read-only QA; zero implementation files modified)  
> **Date:** `2026-12-26`  
> **Overall Verdict:** **PASS — ALL GATES GREEN (10/10 unit & live integration tests, `ui-kb audit` exit 0, empty-dir Chrome CDP check clean, 5/5 real MP4s + 5/5 `.contact.png` + 5/5 `.cover240.png` + 5/5 `.mix.wav` inspected)**

---

## 1. Gate Summary Matrix

| Gate | Status | Exact Evidence |
| :--- | :--- | :--- |
| **`node --test test_replay2video.mjs`** | **PASS** | `tests 10 · pass 10 · fail 0 · skipped 0 · duration_ms 11437.493875` (exit `0`) |
| **Zero-Per-Game-Glue Audit** | **PASS** | Comments stripped across `replay2video.mjs`, `replay-v2-adapter.mjs`, `highlight-detector.mjs`, `frame-renderer.mjs`, `arena-power-card.mjs`: `0` hardcoded game IDs, `0` `game_id ===` / `switch(game_id)` branches |
| **`replay-v2-adapter.mjs`** | **PASS** | All 5 real orthogonal traces parse, normalize to `motionarena.match_replay.v2`, validate `Telemetry Pulse` 4-tuple (`score_norm`, `progress_pct`, `danger_index`, `terminal_state`, `win_prob`), round-trip cleanly, normalize `DS快版`/`千问Max`/`千问35B`, reject corrupt JSONL honestly, leak zero `/Users/` or `/Volumes/` paths |
| **`highlight-detector.mjs`** | **PASS** | Top-3 non-overlapping windows sorted descending by `rank_score` (`rank` 1..K, `top_swing` matches #1), dual-track routing (`deterministic_resim` vs `lockstep_frame_stream`) exercised on synthetic & all 5 real traces, `buildClipPlan` emits 60fps master clock + 3 QA timestamps |
| **`copy-linter.mjs`** | **PASS** | Blocks `DS快版`/`千问Max`/`千问35B`, blocks `03-yunzhou`/`zh_male_yunzhou_jupiter_bigtts`/`Kore`/`gemini-3.8-flash-tts`/`/usr/bin/say`, blocks dev notes (`Google Flow 生成`, `1080p`, `NEW RELEASE`, `多智能体协同调度`, `高音质真人配音`, `Gemini TTS`), strips `/`, `_`, `-`, `.`, `?`, `&`, `=`, `斜杠`/`下划线`/`横杠`, enforces `<=42` chars @ `16s` and `<=48` chars @ `20s`; honestly permits legacy exact API ID `deepseek-flash` / `DeepSeek-Flash` with warning (never fabricates `V4.1`) |
| **`sfx-synth.mjs` & `audio-mixer.mjs`** | **PASS** | `SAMPLE_RATE=48000`, `CHANNELS=2`, `applyNativeSfxDuck` strictly clamped `<= -24 dB` (`-Infinity` when stripped), `atempo=1.0` (`<= 1.05`), single stereo 48kHz WAV & AAC output, `measureLoudness` within `-16.0 ± 1.5 LUFS` |
| **`arena-power-card.mjs`** | **PASS** | Valid standalone 6-axis SVG (`data-zero-cpu="true"`, `data-dewhaled="true"`), `#FFFFFF`/`#F9F9F9` palette, `0` dark/military green or `#090d16`/`#0d1117` hits, `0` private paths |
| **`routes.mjs` (`/api/v3/media/*`)** | **PASS** | Ephemeral `node:http` check across `health`, `catalog` (5 ready items, zero leaks), `card` (`server_cpu_cost: 0`), `highlights` (flat `capture_mode`, top-level array, honored `duration_s=15`), `lint-copy`, `queue` POST/GET/QA/DELETE (`l0`/`free`/`byok` -> `402`/`403` + `client_svg_card`, `idempotency_key` dedup, `3/10min` rate limit -> `429 Retry-After`, terminal-state cancel `409`, active cancel `200`), raw + encoded `../` traversal blocking (`400`/`403`/`404`), HTTP Range `206` (`bytes=0-1023`, 1024B), poster & contact-sheet `image/png`, non-media pass-through `false`, malformed JSON `400` |
| **Live 5-Video Batch (`ffprobe` + `blackdetect` + receipts)** | **PASS** | All 5 real MP4s: `1080×1920`, `h264`, `yuv420p`, `r_frame_rate == avg_frame_rate == 60/1` CFR, `bt709`/`bt709`/`bt709`/`tv`, exactly `1` audio stream (`aac`, `2ch`, `48000Hz`), `16.0s`, `>1.3MB`, `black_frames_detected: false`, `atempo: 1`, `zero_glue: true`, `glue_lines: 0`, zero banned voices/aliases; covers both `deterministic_resim` (4) and `lockstep_frame_stream` (1) |
| **Real Visual Inspection (`read_file`)** | **PASS** | All 5 `.contact.png` + all 5 `.cover240.png` (plus refreshed `qipashuo-debate` v2 and refreshed `preview-1440x900-light.png` / `preview-1440x900-dark.png` + `preview-1440x900-qa-drawer.png` + `preview-390x844.png` + `preview-320x568.png`): crisp pure-white `#FFFFFF` / Codex Gray `#F9F9F9` (and Carbon dark `#111315`/`#181B1F`), zero AI-demo dark blue, zero dark/military green, readable at 240px, official model names, zero garbled CJK |
| **Real Audio Audition (`read_file`)** | **PASS** | All 5 `.mix.wav` files listened (including re-rendered `qipashuo-debate.mix.wav`): warm natural `1.0x` Doubao 3.0 voices (`02-vivi`, `01-xiaohe`, `04-xiaotian`), crisp UI SFX cues, single foreground narration, zero dual-track clash, zero chipmunk distortion, zero literal "斜杠/点/横杠/下划线" readout |
| **Empty-Dir `preview.html` Chrome CDP Check** | **PASS** | Copied `preview.html` alone to `/tmp/ma-s5-empty-preview-check/preview.html` (cleaned up after run): 6/6 `<img>` satisfy `isData: true, complete: true, naturalWidth: 760/840`, `PAGE_ERRORS: []`, `scrollW: 741 <= innerW: 756`, `has82Swing: false`, `hasUsersOrVolumes: false`, `hasBannedAlias: false` |
| **`ui-kb audit --style-advisory`** | **PASS** | `exit 0` · `PASS runtime .../preview.html · hard failures: 0 · warnings: 0` across `1440×900`, `768×900`, `390×844` (`search_boxes: 1`, `grid_orphan: none`, `focus_visible: 8 tab stops`, `touch_target_min >= 44px`, `css_prehide_opacity: none`, `console_errors: 0`) |
| **Frontend Module VM Load & Static Hygiene** | **PASS** | `js/v3-replay2video-studio.js` loads cleanly in `node:vm`, registers all 7 functions on `window.MotionArenaV3.replay2video`, zero `/Users/` or `/Volumes/` paths, zero banned dark/military greens or `#090d16`/`#0d1117`, all `preview.html` `<img>` tags use `data:image/` |

---

## 2. Verified Live 5-Video Artifact Matrix

Root: `./local-videos/` (`batch_manifest.json`, `gates_passed: true`)

| Slug | Capture Mode | Voice | Size (Bytes) | Spec | MP4 / WAV LUFS | Atempo | Top-Swing (`delta_win_prob`) | Source Trace (`sha256` prefix) |
| :--- | :--- | :--- | ---: | :--- | :--- | ---: | :--- | :--- |
| `magic-tower` | `deterministic_resim` | `02-vivi` | `2,160,242` | `1080×1920 60/1 CFR bt709 h264 yuv420p · 1× aac 2ch 48kHz · 16s` | `-16.15` / `-16.12` | `1.0` | `0.2833` (H1 tick `1621`; max H2 `0.3127`) | `2026-12_magic_tower_4models_real_live.jsonl` (`a928f2c1093734a3`) |
| `doudizhu` | `deterministic_resim` | `01-xiaohe` | `1,408,621` | `1080×1920 60/1 CFR bt709 h264 yuv420p · 1× aac 2ch 48kHz · 16s` | `-16.30` / `-16.28` | `1.0` | `0.0000` (`partial_no_score_fields`, honest flat line) | `2026-12_botstudio_native_v3_doudizhu_60turns.jsonl` (`b6a5c8f74b6e35bf`) |
| `gametheory-trilogy` | `deterministic_resim` | `04-xiaotian` | `1,799,491` | `1080×1920 60/1 CFR bt709 h264 yuv420p · 1× aac 2ch 48kHz · 16s` | `-16.16` / `-16.13` | `1.0` | `0.1373` (H1 danger `0.90`; max H3 `0.1973`) | `2026-12_gametheory_trilogy_4models_live.jsonl` (`4d1e80401184be60`) |
| `musket-brawl` | `lockstep_frame_stream` | `02-vivi` | `1,916,330` | `1080×1920 60/1 CFR bt709 h264 yuv420p · 1× aac 2ch 48kHz · 16s` | `-16.17` / `-16.14` | `1.0` | `0.0968` (H1 danger `0.98`; max H2 `0.2970`) | `musket-brawl-20261226.jsonl` (`d37dac8a730b9001`) |
| `qipashuo-debate` *(v2 post-fix)* | `deterministic_resim` | `01-xiaohe` | `1,811,562` | `1080×1920 60/1 CFR bt709 h264 yuv420p · 1× aac 2ch 48kHz · 16s` | `-16.17` / `-16.15` | `1.0` | `0.0800` (aggregate `61:39→53:47→45:55`, `+16` net flip) | `qipashuo-ep02-crew-20261225.jsonl` (`496fc10c17ed7cae`) |

Audition transcripts confirmed by `read_file` on `.mix.wav`:
- `magic-tower.mix.wav`: `"看Qwen4 35B正面对决DeepSeek V41 Flash，胜率骤变28个点，你看谁笑到最后，点进来自己试一局。"`
- `doudizhu.mix.wav`: `"看DeepSeek正面对决Qwen37 Plus，高光瞬间来袭，你看谁笑到最后，点进来自己试一局。"`
- `gametheory-trilogy.mix.wav`: `"看Qwen4 35B正面对决DeepSeek V41 Flash，胜率骤变14个点，你看谁笑到最后，点进来自己试一局。"`
- `musket-brawl.mix.wav`: `"看Qwen4 Max正面对决Qwen4 35B，胜率骤变10个点，你看谁笑到最后，点进来自己试一局。"`
- `qipashuo-debate.mix.wav` *(v2 post-fix)*: `"看Qwen4 Max正面对决DeepSeek V41 Flash，胜率骤变8个点，你看谁笑到最后，点进来自己试一局。"`

---

## 3. Defects Found During QA & Verified Resolved

1. **`routes.mjs` (`POST /api/v3/media/highlights`) contract & `duration_s` bug** → fixed by `media-routes-dev` (#27):
   - Was double-nesting `capture_mode: { capture_mode, reason, signals }` and `highlights: { ..., highlights: [...] }`, and passing `{ durationS }` instead of `{ durationSec }` to `buildClipPlan()` (silently forcing `duration_sec: 16`).
   - Verified fixed in `test_replay2video.mjs` (`capture_mode === "deterministic_resim"`, `Array.isArray(highlights)`, `clip_plan.duration_sec === 15`).
2. **`replay-v2-adapter.mjs` (`extractRawMetric`) per-juror vote inflation on `qipashuo-debate`** → fixed by `compiler-core-dev` (#28) & re-rendered by `video-batch-renderer` (#29) & re-embedded by `studio-v3-ui-dev` (#30):
   - Was reading individual juror `output.support_red_score` (`rep_X = 2`, `rep_08 = 85`) as match-level `win_prob`, causing bogus `Δ82.0% SWING` / `"胜率骤变82个点"` instead of the aggregate `vote_snapshot` flip (`61:39 → 53:47 → 45:55`, `+16` votes).
   - Generic zero-glue fix skips `output.support_red_score` whenever aggregate scoreboard/vote snapshots exist. Re-verified visually (`contact.png`, `cover240.png`), audibly (`mix.wav` says `"胜率骤变8个点"`), programmatically (`top_swing.delta_win_prob <= 0.16`), and inside `preview.html` (`has82Swing: false`).
3. **Minor UI polish in `preview.html`** → fixed by `studio-v3-ui-dev` (#30):
   - Deduped Telemetry Pulse x-axis rounded ticks (eliminated duplicate `29.3s  29.3s`), aligned hero spotlight text to exact `batch_manifest.json` `top_swing` (`tick 1621 · Δwin -28.3%`).
4. **QA test ordering fix in `test_replay2video.mjs`** (QA-owned file):
   - Initially called `DELETE` on the same job already finalized to `rejected` via `/qa`; corrected to assert `409` on finalized job and `200` on a separate active queued job, plus added `clip_plan.duration_sec === 15` and `qipashuo-debate` `<= 0.16` regression guards.

*(Earlier cross-team catches during batch render — `doudizhu` card-suit font fallback, long `game_id` `REPLAY` pill overflow, v2 provenance preservation, and legacy `deepseek-flash` honesty — were also verified resolved in the final artifacts.)*

---

## 4. Non-Blocking Observations & Coverage Limits

- **Pronunciation of stripped decimals:** Because `sanitizeForSpeech` intentionally strips `.` to prevent literal `"点"` readouts, Doubao 3.0 reads `Qwen3.7-Plus` as `37 Plus` and `DeepSeek-V4.1-Flash` as `V41 Flash`. Intelligible and rule-compliant (zero literal punctuation readouts).
- **Narration coverage vs 16s duration:** Each clip carries ~7–8s of natural `1.0x` voice narration followed by ~8s of subtle harmonic pulse bed + peak-aligned SFX cues; clean and non-clashing.
- **Highlight ranking vs peak `Δwin_prob`:** On `magic-tower`, `gametheory-trilogy`, and `musket-brawl`, Rank #1 highlight combines `danger_index` + `|Δscore_norm|` + `|Δwin_prob|`, so Rank #1's `delta_win_prob` (`28.3%` / `13.7%` / `9.7%`, spoken in narration) is legitimately smaller than another highlight's global max `|Δwin_prob|` (`31.3%` / `19.7%` / `29.7%`, shown on Cover / End Card `MAX SWING`).
- **`doudizhu` honest flat telemetry:** `2026-12_botstudio_native_v3_doudizhu_60turns.jsonl` has no score/win_prob fields (`telemetry_provenance: "partial_no_score_fields"`), so its `50.0%` curve is honestly flat rather than fabricated.
- **ElevenLabs inner-OS hook:** Not exercised end-to-end because `ELEVENLABS_API_KEY` is absent; all receipts honestly report `inner_os_status: "skipped_no_key"`.
- **Server integration scope:** `routes.mjs` was verified via an ephemeral local `node:http` server, not yet wired into `:3860` / `:8788` (reserved for `master-integrator` after M0–M4 validation).
- **Browser interaction coverage:** `s5-qa` ran independent headless Chrome CDP empty-dir verification (`file://`), `ui-kb audit --style-advisory`, and visual screenshot inspection (`1440×900` light/dark, QA drawer, `390×844`, `320×568`). Closed-loop interactive Playwright click flows (`L0 402`, dedup, `429`, Esc drawer) were executed by `studio-v3-ui-dev` and not independently re-clicked via Playwright in `s5-qa` (Python `playwright` was absent in this shell).
- **Final `qa_state` in `batch_manifest.json`:** Left as `"pending"` because `batch_manifest.json` is owned by `video-batch-renderer`; this report serves as the independent S-Tier sign-off record.
- **Owned files modified by `s5-qa`:** ONLY `./upgrade-v3/s5-replay2video/test_replay2video.mjs` and `./upgrade-v3/s5-replay2video/QA_REPORT.md`.
