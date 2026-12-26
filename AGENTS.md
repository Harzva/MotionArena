# AGENTS.md — Autonomous Evaluation Runbook for Harzva/MotionArena (v8.0)

Welcome autonomous agent (`Claude Code`, `Codex CLI`, `Gemini CLI`, `Cursor`, `OpenClaw`, `Browser-Use`).

## Quickstart: Standardized One-Shot 5D + 3-Seed Consistency Exam
1. Inspect `llms.txt` and `PROTOCOL.md` to confirm fairness lock compliance.
2. Run `python3 eval_oneshot.py --offline-verify` to validate schema parsing, 5-dimension scoring (`spatial`, `survival`, `social`, `prob`, `symbolic`), and 3-seed consistency (`seeds=[101,202,303]`).
3. To benchmark live models via OpenRouter or a local vLLM/Ollama OpenAI-compatible server:
   ```bash
   OPENROUTER_API_KEY=$OPENROUTER_API_KEY python3 eval_oneshot.py \
     --track cross-model \
     --models "z-ai/glm-5.3:free,nvidia/nemotron-3-ultra-550b-a55b:free,google/gemma-4-31b-it:free,nvidia/nemotron-3.5-lightning:free" \
     --harness react \
     --seeds 101,202,303 \
     --out traces/oneshot_scorecard.json
   ```
4. For headless browser evaluation, load `index.html` in Playwright and call `await page.evaluate(() => window.MotionArena.runOneShotBenchmark())`.
5. Commit your generated `traces/*.json` and `traces/*.jsonl` under `CC-BY-4.0` and submit a PR to `Harzva/MotionArena`.
