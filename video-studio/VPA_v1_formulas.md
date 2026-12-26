# Viral Pipeline Algorithm (`VPA v1.0`) — Formulas & Closed-Loop Growth System

> **Core Thesis**: An effective content algorithm does not have to be a neural network trained via backpropagation. A structured pipeline that takes a topic input, quantitatively discovers and deconstructs proven hits, routes to explicit pacing formulas (`F1–F5`), enforces deterministic sight-and-sound quality gates, and updates parameters from real post-publish retention metrics is a **non-parametric symbolic pipeline model**.

---

## 1. Six-Stage Closed-Loop Architecture

```text
Input (Game / Experiment Concept)
   │
   ▼
[1. Discover]    4-Channel Search Matrix + Play × Danmaku/Comment Density Ranking
   │
   ▼
[2. Deconstruct] Frame-by-frame & ear-by-ear extraction of 6 quantitative features
   │
   ▼
[3. Formula]     Route to structural recipe F1–F5 + exact pacing/typography targets
   │
   ▼
[4. Synthesize]  Real fair-locked trace -> Audio-First mix -> 360px QA -> 60fps render
   │
   ▼
[5. Reward]      Log 24h / 72h real retention, completion, comment debate & views
   │
   ▼
[6. Update]      Promote high-retention defaults; prune weak hooks and dense clutter
```

---

## 2. Stage 1 — Viral Discovery (`Discover`)

Searching only a classic game's literal title returns mostly unedited playthroughs or children's content. Always run a **4-Channel Search Matrix**:

1. **Exact Topic Terms**: `<game> showdown / battle royale / clear` (e.g., `细菌大战`, `魔塔`, `坦克大战`, `太空狼人杀`).
2. **Cross-Domain Isomorphic Visual Archetypes (Highest Leverage)**: Abstract the core visual mechanic rather than the game title:
   - Territory / infection / swarm games -> `病毒 细胞 吞噬 混战`, `color territory conquest`
   - Multi-AI strategy / social deduction / game theory -> `AI 电子斗蛐蛐`, `AI 混战 谁活到最后`, `AI prisoner's dilemma`
3. **Stakes & Conflict Terms**: `谁能活到最后`, `全部吞光`, `玉石俱焚`, `离谱翻盘`.
4. **Short-Form Rhythm Terms**: `45秒`, `1分钟`, `CPU battle`, `algorithm arena`.

### Composite Viral Score Formula

Rank candidate public videos while filtering low-engagement noise (paid views, cartoons, multi-hour VODs):

```text
ViralScore = Play × (1 + 2.5 × min(0.03, Danmaku / max(Play, 1)) × 100) × W_len
```

- **Engagement Density Multiplier**: Caps at `3%` danmaku/comment density (`0.03`) to reward active viewer side-taking and debate over passive background views.
- **Duration Fit Weight (`W_len`)**:
  - `1.25` for `30s–120s` (short viral band `F1`)
  - `1.10` for `121s–900s` (mid/long narrative band `F2`/`F3`)
  - `0.85` for `> 900s` (long VODs; drop `< 20s` or `> 3600s`)

---

## 3. Stage 2 — 6-Dimension Teardown Vector (`Deconstruct`)

Inspect the first `45s` + climax `45s` of the top 3–5 hits directly (visual frames + audio) and fill this quantitative table before scripting:

| Feature | Definition | Proven Hit Benchmark (770K–6M Views) | Anti-Pattern (Reject Immediately) |
| :--- | :--- | :--- | :--- |
| **`F_hook`** | Seconds until core life-or-death stakes or shock reversal appears | **`0.0s – 3.0s`** (giant high-contrast headline + immediate stakes) | Spending the first 10s on menus, rules lectures, or model specs |
| **`F_clutter`** | Distinct text/HUD zones competing for attention simultaneously | **`<= 2` zones** (1 dominant stage + 1 giant counter/callout) | Dense top cards + 2×2 tiny grid + 3-line bottom explainer + captions |
| **`F_phone_px`** | Effective CSS px on a `360px` phone (`1080px canvas px / 3`) | **Subtitles `>= 17px` (`50px+`), numbers `>= 12px` (`36px+`)** | Embedded raw canvas labels shrinking to `3–5px` ant text |
| **`F_breath`** | Share of runtime with zero voiceover (pure OST + SFX drops) | **Short `65%–80%` · Mid `45%–65%` · Theatre/Deep `25%–55%`** | `> 88%` wall-to-wall narration suffocating the soundtrack |
| **`F_payoff`** | Closure of tension at the end of the match | **True elimination / total clear / decisive betrayal reveal** | Arbitrary time-limit cutoff comparing dry point totals |
| **`F_sfx`** | Tactile audio feedback synced to decisive visual frames | Crisp slash/pop/alarm/gavel/drop on every turning point | Flat monotone voiceover over low-volume ambient wallpaper |

### Key Patterns Extracted from Proven 770K–6M View Archetypes
- **AI Social/Game-Theory Drama (6M-view archetype)**: Drop the life-or-death stake in huge gold/white type within `0–6s`, follow immediately with a `10s` zero-voice music-beat cast intro, and frame models as distinct personalities rather than spreadsheet rows.
- **Multi-AI Arena Elimination (1.2M-view archetype)**: Radical visual subtraction — one stage plus one huge score ratio (`0 vs 6`), clear the screen for a 1-arrow tactical diagram when explaining a move, and cut to a distinct voice + micro-SFX when surfacing an AI's real inner thought.
- **45–90s Speed Conquest (770K–1.5M-view archetype)**: Skip dull mid-game farming with jump cuts, anchor massive faction labels right over territories, and push all the way to full elimination and board wipe.

---

## 4. Stage 3 — Five Proven Structural Formulas (`F1–F5`)

Declare an explicit `formula_id` in `episode-manifest.json` before writing a single line of script.

### `F1` — Rapid Conquest / Instant Dopamine Cut (`50–75s`)
- **Best for**: Douyin, WeChat Channels, Xiaohongshu, YouTube Shorts.
- **Audio balance**: `20%–35%` crisp voiceover / `65%–80%` pure OST + tactile SFX.
- **Beat Recipe**:
  1. `0–8s` (2 punchy lines): Flash-forward `2s` to the climax shock frame + state the win/death rule in one sentence.
  2. `8–25s` (zero voice, full OST + bass drops): Jump-cut straight to Elimination #1 and Elimination #2.
  3. `25–52s` (zero voice, climax OST + bold in-stage tactical arrows): Final 1v1 swing -> signature winning move -> total wipeout.
  4. `52–60s` (1 punchy closing line): Final score freeze-frame + one-sentence reveal of the winning tactic + audience question.

### `F2` — Suspense Setup × Breath-and-Drop Climax (`1m45s–3m30s`)
- **Best for**: Bilibili, YouTube, WeChat Channels flagship 2-minute viral experiments (Space Werewolf Theatre, Game Theory Trilogy, Territory Conquest).
- **Audio balance**: `34%–55%` voiceover / `45%–66%` pure OST + SFX breathing drops.
- **Beat Recipe**:
  1. `0–12s`: Instant hook + cast lineup (4–6 personalities) + clear stake.
  2. `12–28s`: Pure-OST/SFX Act 1 action with giant visual callouts (or short character dialogue clash).
  3. `28–42s`: Host calls out Turning Point #1 (first betrayal / first elimination / shocking lie).
  4. `42–65s`: Pure-OST + SFX Act 2 escalation (alliance break / resource crash / emergency vote).
  5. `65–76s`: One-line climax tee-up ("Next, watch how it ends — no spoilers.") then go silent.
  6. `76–105s`: Full-volume climax drop with bold arrows, stamps, and contrast thought-reveal cards.
  7. `105–120s`: Clean Personality / Strategy Leaderboard + open-source link + debate question.

### `F3` — Comedy Contrast × Visual Subtraction Deep Dive (`4–8m`)
- **Best for**: Bilibili & YouTube subscriber growth on reasoning-heavy games (Magic Tower math, DouDiZhu card plays, RTS macro/micro, full Werewolf trials).
- **Audio balance**: `55%–75%` voiceover / `25%–45%` music breathing gaps (mandatory `8–15s` pure-OST breather every 2–3 acts).
- **Beat Recipe**: Open with the single funniest or most absurd real blunder in the first `15s`; alternate concise analysis with verbatim AI inner-monologue cards (`台面话 vs 脑内真实OS`); strip UI clutter down to one giant arrow diagram whenever explaining strategy.

### `F4` — Controlled-Variable Scientific Track Lock (Credibility Moat)
- Enforces strict scientific separation across every episode:
  - **Track A (`cross-harness`)**: Same base model, same seed, same tools -> isolate pure agent architecture gains (e.g., `+400–600 Elo`).
  - **Track B (`cross-model`)**: Same harness, same prompt, same seed -> expose true model personality, reasoning depth, and failure modes.

### `F5` — Single-Match Dual-Cut Matrix (Zero Extra API Cost)
- Every live match trace automatically feeds **two synchronized deliverables**:
  - **Cut 1 (`F1`, ~60s)**: Fast hook test for vertical feeds (measures 3s retention and organic reach).
  - **Cut 2 (`F2` or `F3`, 2m–5m)**: Full narrative + leaderboard + companion mobile infographic article (captures watch time, saves, follows, and repository stars).

---

## 5. Stages 5 & 6 — Real Market Reward & Non-Gradient Update (`Reward -> Update`)

Track every published episode in `viral-feedback-ledger.jsonl` at `24h` and `72h`:

```json
{
  "episode_slug": "motionarena-example-zh-9x16-v01",
  "formula_id": "F2",
  "series_track": "cross-model",
  "duration_sec": 120.0,
  "voice_pct": 39.5,
  "ost_breath_pct": 60.5,
  "min_phone_px_verified": true,
  "total_conquest_payoff": true,
  "platform": "bilibili|youtube|wechat_channels|xiaohongshu|douyin",
  "published_at": null,
  "metrics_24h": {"views": null, "retention_3s_pct": null, "completion_pct": null, "likes": null, "comments": null, "shares": null, "saves": null},
  "metrics_72h": {"views": null, "followers_gained": null, "github_stars_delta": null},
  "diagnosis_notes": ""
}
```

### Parameter Update Rules
- **If `3s retention < 40%`**: Move the most shocking visual frame to `t = 0.0s`, cut cover headline to `<= 10` characters, and remove any preamble before the stakes.
- **If mid-video drop-off spikes**: Inspect `F_breath` and jump-cut density; trim slow mid-game turns, reduce voiceover share by `10%`, and bring Elimination #1 earlier.
- **If a format beats channel median by `>= 3×`**: Lock its duration band, voiceover ratio, music mood, cover layout, and opening hook into your team's new default template.
