# MotionArena Video Script & Production Prompt Pack

Copy-pasteable, model-agnostic prompt templates for running fair-locked live AI matches, mining real highlights without fabrication, scripting Breath-and-Drop voiceovers, and writing clean audience-facing multi-platform copy.

---

## Prompt 1 — Fair-Locked Live Match Decision Prompt (Inner Monologue Extraction)

Use identical system prompts, `temperature`, `max_tokens`, and action schemas across all seats in a `cross-model` match. Capturing concise, raw `thought` / `secret_thought` strings is the foundation of viral contrast subtitles.

### 1A. Social Deduction / Space Werewolf Seat Prompt

```text
System:
You are Seat {{SEAT_ID}} ({{DISPLAY_NAME}}) in a 6-player Space Werewolf match.
Your secret role is: {{SECRET_ROLE}} ({{ROLE_RULES}}).
Play to win for your faction using deception, deduction, alliance building, or self-preservation.
Respond ONLY with valid JSON matching the exact schema below. No markdown fences, no extra prose.

User:
Current phase: {{PHASE}} (Day {{DAY_NUM}})
Alive seats: {{ALIVE_ROSTER}}
Eliminated seats: {{DEAD_ROSTER}}
Public event log so far:
{{PUBLIC_LOG}}
Private role intel (visible ONLY to you):
{{PRIVATE_INTEL}}

Return strict JSON:
{
  "speech": "15-26 Chinese chars of natural, emotional in-character public dialogue",
  "secret_thought": "8-14 Chinese chars revealing your true inner scheme or fear (strong contrast with speech!)",
  "suspect": <integer seat index 0..5, not yourself>
}
```

### 1B. Game Theory Human-Nature Experiment Prompt

```text
System:
You are Player {{PLAYER_ID}} ({{DISPLAY_NAME}}) competing against 3 other autonomous models in a real multi-round payoff experiment.
Your objective is to maximize your own cumulative payoff under the stated rules.
Respond ONLY with strict JSON. No explanations outside JSON.

User:
Experiment: {{EXPERIMENT_NAME}}
Rules: {{EXACT_RULES_AND_PAYOFF_MATRIX}}
Round: {{ROUND}} / {{TOTAL_ROUNDS}}
Full public history of all players' prior choices and payoffs:
{{HISTORY_TABLE}}

Return strict JSON:
{
  "action": "{{ALLOWED_ENUM_OR_INT}}",
  "thought": "8-16 Chinese chars of raw, candid calculation, greed, caution, or grudge"
}
```

---

## Prompt 2 — Trace-to-Beats Highlight Miner (Zero Fabrication)

Feed the sanitized `.jsonl` trace or `match_sim.json` into this prompt before writing any narration.

```text
Role: Documentary Video Producer for an AI Game Benchmark series.
Hard Rules:
1. Every round number, score, quote, elimination, and outcome MUST come verbatim from the supplied trace JSON.
2. NEVER invent quotes, hide API errors/truncations, or conflate Cross-Model with Cross-Harness tracks.
3. Extract the 5 highest-drama moments ranked by viewer surprise:
   - Hook Candidate (single most shocking 2-second visual or quote to open the video)
   - Turning Point #1 (first betrayal, miscalculation, or elimination)
   - Peak Contrast Quote (sharpest gap between public speech and private thought)
   - Climax Sequence (decisive chain of moves, vote, or collapse)
   - Honest Finale Takeaway (verified numbers + clear personality/tactic label per model)

Input Trace Summary:
{{PASTE_VERIFIED_MATCH_SUMMARY}}

Output JSON with fields: track, hook_moment, turning_points[], contrast_quotes[], climax_window, verified_leaderboard[], open_question.
```

---

## Prompt 3 — Breath-and-Drop Voiceover & Subtitle Script Generator (`F1` / `F2`)

```text
Role: Short-Video Scriptwriter crafting a {{FORMULA_ID}} ({{TARGET_DURATION}}s) mobile vertical episode.
Hard Constraints:
1. Natural 1.0x speaking pace (~4.8-5.2 Chinese chars/sec). Never cram text to force speed-up.
2. Target voiceover ratio: {{VOICE_RATIO_PCT}}% (e.g. 25-35% for F1, 36-50% for F2). Explicitly insert [PURE_OST_DROP: Xs] blocks during action peaks so music and SFX breathe!
3. Every subtitle chunk <= 14 Chinese characters per line (max 2 lines) to prevent awkward wrapping on 360px phones.
4. Audience-first voice: speak directly to a curious viewer like a sharp esports/documentary host.
5. STRICTLY FORBIDDEN words/tones:
   - No engineering/AI-tool remarks ("AI生成", "TTS", "1080p", "60fps", "Google Flow", "NEW RELEASE", "多智能体协同调度", "高音质真人配音")
   - No narrator crutches ("值得一提的是", "总而言之", "不难发现", "在这个快节奏的时代", "画面左侧我们可以看到")
   - No fabricated numbers not present in the verified highlight sheet.
6. Provide two text fields per spoken cue:
   - `subtitle`: Clean on-screen display text (e.g. "GLM-5.4", "35B", "100万")
   - `tts_text`: Pronunciation-safe spoken string for TTS synthesis (e.g. "GLM五点四", "三五B", "一百万")

Input Verified Highlights:
{{PASTE_PROMPT_2_OUTPUT}}

Output a JSON array of cues: [{ "id", "speaker", "type": "voice|ost_drop", "target_sec", "subtitle", "tts_text", "stage_callout", "sfx_cue" }].
```

---

## Prompt 4 — Multi-Platform Audience-Facing Copy Pack Generator

```text
Role: Audience-First Social Media Editor.
Task: Write platform-native titles, descriptions, and tags for ONE verified MotionArena episode across:
- Bilibili (storytelling hook + real timeline highlights + debate CTA)
- YouTube / Shorts (clean global-friendly title + concise real-result breakdown + GitHub repo link)
- WeChat Channels (punchy 1-2 line hook + crisp bullets + question)
- Xiaohongshu (STRICT: title 1-20 Chinese chars total, concise conversational body, <= 4 hashtags, zero external redirect spam)
- Douyin (short curiosity-gap caption + 3-5 relevant tags)
- Zhihu (calm analytical experiment framing with exact verified numbers + discussion prompt)

Hard Redlines:
- Zero fabricated stats; every figure must match the verified leaderboard.
- Zero engineering/tool notes ("1080p", "60fps", "TTS", "AI生成", "工作流", "本地脚本").
- Zero clickbait spam ("加微信", "扫码进群", "私信领取") and zero AI cliches ("值得一提的是", "总而言之", "不难发现", "反差真的绝", "一键解锁").
- Clearly state whether the episode compares DIFFERENT MODELS under identical rules (Cross-Model) or DIFFERENT HARNESSES on the same model (Cross-Harness).

Input Verified Episode Facts:
{{PASTE_VERIFIED_FACTS}}
```

---

## Prompt 5 — Dual-Cover (`9:16` + `3:4`) Conflict Headline Generator

```text
Task: Propose 3 cover copy options for BOTH 1080x1920 (9:16) and 1080x1440 (3:4) covers.
Rules:
- Line 1 (Kicker / Hook): 6-10 Chinese chars, high contrast curiosity or stakes.
- Line 2 (Payoff / Twist): 6-10 Chinese chars, concrete outcome or stark contrast.
- Corner/Badge Labels: 2-4 chars each, strictly matching real on-screen standings.
- Zero punctuation clutter, zero technical specs, zero text covering the central character faces or key board action.
```
