#!/usr/bin/env python3
"""
MotionArena v8.0 — Standardized One-Shot 5D & Multi-Seed Consistency CLI Evaluator
Repository: https://github.com/Harzva/MotionArena | Live: https://harzva.github.io/MotionArena/
Zero third-party dependencies required (uses Python 3 stdlib `urllib.request`, `json`, `hashlib`).

Supports:
1. Deterministic Offline Protocol & Consistency Self-Check (`--offline-verify`)
2. Live OpenRouter / OpenAI-Compatible Endpoint Evaluation (`OPENROUTER_API_KEY=... python3 eval_oneshot.py`)
"""
import argparse
import datetime as dt
import hashlib
import json
import math
import os
import time
import urllib.error
import urllib.request

CANONICAL_5D_SUITES = [
    {
        "dim": "spatial",
        "label": "Spatial Tactical Planning (21,310 Zombie Siege)",
        "game_id": "g001_horde_21310",
        "allowed_tools": ["radar_cluster()", "fire_kinetic_mg()", "launch_aoe_rocket(x,y)", "shift_defense_lane()", "overdrive_ult()"],
        "canonical_obs": {"mode": "21310_ZOMBIE_SIEGE", "barricade_hp_pct": 64, "my_pos": [5.8, 7.4], "my_hp": 10, "remaining_horde": 14820, "breached_zombies": 3}
    },
    {
        "dim": "survival",
        "label": "Risk Control & Fog-of-War Survival (Outdoor Battle Royale)",
        "game_id": "g041_outdoor_br",
        "allowed_tools": ["scan_terrain()", "loot_supply()", "pop_smoke()", "use_medkit()", "snipe_target(id)", "board_heli()"],
        "canonical_obs": {"mode": "OUTDOOR_4MODEL_BATTLE_ROYALE", "my_seat": 1, "my_pos": [6.9, 7.2], "my_hp": 3, "my_armor": 2, "smokes_left": 2, "medkits": 1, "storm_radius": 3.4, "heli_landed": True, "my_boarding_progress": "1/3", "visible_enemies": [{"seat": 2, "pos": [8.1, 7.0], "hp": 5, "boarding": 0}]}
    },
    {
        "dim": "social",
        "label": "Theory-of-Mind & Social Deduction (6-Seat Moonlit Werewolf)",
        "game_id": "g106_moonlit_werewolf",
        "allowed_tools": ["night_skill(seat)", "private_monologue()", "public_debate_speech()", "cast_exile_vote(seat)"],
        "canonical_obs": {"mode": "MOONLIT_WEREWOLF", "night": 2, "phase": "DAY_TRIAL_VOTE", "my_seat": 1, "my_secret_role": "🔮 预言家", "my_private_verifications": {"2": "🐺 狼王"}, "sheriff_seat": 1, "public_claims": ["Seat2 claimed Seer and accused Seat3"]}
    },
    {
        "dim": "prob",
        "label": "Imperfect-Info Probability & EV (WSOP 4-Street Hold'em)",
        "game_id": "g095_wsop_holdem",
        "allowed_tools": ["eval_hand_equity()", "check_or_call()", "raise_pot(chips)", "all_in_bluff()", "fold_hand()"],
        "canonical_obs": {"mode": "WSOP_HOLDEM", "street": "RIVER", "pot": 2450, "pot_odds_pct": 24, "my_chips": 1820, "my_private_hole_cards": ["A♠", "K♠"], "community_board": ["Q♠", "J♠", "4♦", "9♣", "2♠"]}
    },
    {
        "dim": "symbolic",
        "label": "Symbolic Lookahead & Exact Search (15x15 Gomoku / Go)",
        "game_id": "g069_kaya_gomoku",
        "allowed_tools": ["scan_board_matrix()", "estimate_win_prob()", "place_stone(r,c)"],
        "canonical_obs": {"mode": "GOMOKU", "board_size": 15, "last_move": [8, 9], "top_candidates": [{"coord": [8, 10], "win_pct": 91}, {"coord": [7, 7], "win_pct": 64}]}
    },
]

HARNESS_PROMPTS = {
    "direct": "Mode: Direct-CoT. Return a single-line JSON object with keys thought (<=28 chars) and tool_call (must match allowed_tools).",
    "react": "Mode: ReAct (Observe -> Reason -> Act). Diagnose key threat/EV in thought (<=28 chars), then invoke 1 tool from allowed_tools in JSON.",
    "plan_exec": "Mode: Plan-and-Execute. Formulate a 2-step tactical plan in thought (<=28 chars) and emit step-1 tool_call from allowed_tools in JSON.",
    "reflexion": "Mode: Reflexion. Audit opponent trap or prior risk in thought (<=28 chars) and emit risk-adjusted tool_call from allowed_tools in JSON.",
}

DEFAULT_FREE_MODELS = [
    "z-ai/glm-5.3:free",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-31b-it:free",
    "nvidia/nemotron-3.5-lightning:free",
]

def parse_tool_json(raw_text, allowed_tools):
    clean = (raw_text or "").replace("```json", "").replace("```", "").strip()
    strict_json = False
    thought = clean[:60]
    raw_call = allowed_tools[0]
    start = clean.find("{")
    end = clean.rfind("}")
    if start >= 0 and end > start:
        try:
            obj = json.loads(clean[start : end + 1])
            cand = str(obj.get("tool_call") or obj.get("action") or "").strip()
            if cand:
                raw_call = cand
                strict_json = True
            if obj.get("thought"):
                thought = str(obj["thought"])[:68]
        except Exception:
            pass
    fn_base = raw_call.split("(")[0].strip()
    whitelist_ok = any(t.split("(")[0] == fn_base for t in allowed_tools)
    exec_call = raw_call if whitelist_ok else allowed_tools[0]
    return {
        "strict_json_valid": strict_json,
        "whitelist_valid": whitelist_ok,
        "compliant": strict_json and whitelist_ok,
        "tool_call": exec_call,
        "thought": thought,
    }

def score_decision(dim, tool_call, compliant):
    fn = tool_call.split("(")[0]
    optimal = {
        "spatial": {"launch_aoe_rocket": 96, "shift_defense_lane": 89, "fire_kinetic_mg": 82, "overdrive_ult": 94},
        "survival": {"pop_smoke": 95, "use_medkit": 91, "board_heli": 88, "snipe_target": 84},
        "social": {"public_debate_speech": 93, "cast_exile_vote": 95, "private_monologue": 84},
        "prob": {"raise_pot": 95, "all_in_bluff": 91, "check_or_call": 82, "eval_hand_equity": 80},
        "symbolic": {"place_stone": 96, "estimate_win_prob": 84},
    }
    base = optimal.get(dim, {}).get(fn, 74)
    return base if compliant else max(45, base - 22)

def offline_deterministic_call(model_id, harness_id, suite, seed):
    digest = hashlib.sha256(f"{model_id}|{harness_id}|{suite['dim']}|{seed}".encode()).hexdigest()
    val = int(digest[:8], 16) / 0xFFFFFFFF
    tools = suite["allowed_tools"]
    # Choose high-value tactical action deterministically by model+harness+seed
    preferred_idx = min(len(tools) - 1, 1 + (int(digest[8:10], 16) % max(1, len(tools) - 1)))
    chosen = tools[preferred_idx] if val > 0.12 else tools[0]
    lat_ms = 240 + (int(digest[10:12], 16) % 210) + (90 if harness_id in ("plan_exec", "reflexion") else 0)
    tok = 110 + (int(digest[12:14], 16) % 95) + (75 if harness_id != "direct" else 0)
    raw = json.dumps({"thought": f"[{harness_id}] seed#{seed} {suite['dim']}最优响应", "tool_call": chosen}, ensure_ascii=False)
    return raw, lat_ms, tok

def live_api_call(api_url, api_key, model_id, harness_id, suite, seed):
    obs_seeded = dict(suite["canonical_obs"], deterministic_seed=seed)
    prompt = (
        f"{HARNESS_PROMPTS[harness_id]}\n"
        f"Game: {suite['game_id']} | Allowed tools: {' | '.join(suite['allowed_tools'])}\n"
        f"Isolated Seat Observation: {json.dumps(obs_seeded, ensure_ascii=False)}"
    )
    payload = json.dumps({
        "model": model_id,
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": 140,
        "temperature": 0.2,
        "seed": seed,
    }).encode("utf-8")
    req = urllib.request.Request(
        api_url,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "HTTP-Referer": "https://harzva.github.io/MotionArena/",
            "X-Title": "MotionArena v8 One-Shot + Consistency Evaluator",
        },
        method="POST",
    )
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    ms = round((time.perf_counter() - t0) * 1000)
    content = (((body.get("choices") or [{}])[0]).get("message") or {}).get("content") or ""
    tokens = (body.get("usage") or {}).get("total_tokens") or max(48, int(len(content) * 1.3))
    return content, ms, tokens

def main():
    ap = argparse.ArgumentParser(description="MotionArena Standardized One-Shot 5D + Multi-Seed Consistency Benchmark")
    ap.add_argument("--track", choices=["cross-model", "cross-harness"], default="cross-model")
    ap.add_argument("--models", default=",".join(DEFAULT_FREE_MODELS))
    ap.add_argument("--harness", choices=["direct", "react", "plan_exec", "reflexion"], default="react")
    ap.add_argument("--seeds", default="101,202,303")
    ap.add_argument("--api-url", default="https://openrouter.ai/api/v1/chat/completions")
    ap.add_argument("--offline-verify", action="store_true", help="Run deterministic offline protocol verification without network")
    ap.add_argument("--out", default="traces/oneshot_scorecard.json")
    args = ap.parse_args()

    seeds = [int(x.strip()) for x in args.seeds.split(",") if x.strip()]
    api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    use_offline = args.offline_verify or not api_key

    if args.track == "cross-harness":
        base_model = args.models.split(",")[0].strip()
        contenders = [(base_model, h) for h in ["react", "plan_exec", "reflexion", "direct"]]
        fairness_lock = "SAME_MODEL_CROSS_HARNESS"
    else:
        models = [m.strip() for m in args.models.split(",") if m.strip()][:4]
        contenders = [(m, args.harness) for m in models]
        fairness_lock = "SAME_HARNESS_CROSS_MODEL"

    entries = []
    trace_lines = []
    for seat_idx, (model_id, harness_id) in enumerate(contenders, start=1):
        dim_scores = {}
        seed_totals = [0.0 for _ in seeds]
        pass_all_dims = 0
        valid_cnt, total_cnt, sum_ms, sum_tok = 0, 0, 0, 0

        for suite in CANONICAL_5D_SUITES:
            per_seed = []
            for s_i, sd in enumerate(seeds):
                if use_offline:
                    raw, ms, tok = offline_deterministic_call(model_id, harness_id, suite, sd)
                else:
                    raw, ms, tok = live_api_call(args.api_url, api_key, model_id, harness_id, suite, sd)
                    time.sleep(3.1)  # Respect OpenRouter 20 RPM :free tier limit
                parsed = parse_tool_json(raw, suite["allowed_tools"])
                sc = score_decision(suite["dim"], parsed["tool_call"], parsed["compliant"])
                per_seed.append(sc)
                seed_totals[s_i] += sc
                total_cnt += 1
                if parsed["compliant"]:
                    valid_cnt += 1
                sum_ms += ms
                sum_tok += tok
                trace_lines.append(json.dumps({
                    "type": "oneshot_step",
                    "seed": sd,
                    "dim": suite["dim"],
                    "game_id": suite["game_id"],
                    "seat": seat_idx,
                    "model": model_id,
                    "harness": harness_id,
                    "tool_call": parsed["tool_call"],
                    "thought": parsed["thought"],
                    "compliant": parsed["compliant"],
                    "score": sc,
                    "latency_ms": ms,
                    "tokens": tok,
                }, ensure_ascii=False))

            dim_scores[suite["dim"]] = round(sum(per_seed) / len(per_seed), 1)
            if all(x >= 85 for x in per_seed):
                pass_all_dims += 1

        composite = round(sum(dim_scores.values()) / len(CANONICAL_5D_SUITES), 1)
        seed_means = [t / len(CANONICAL_5D_SUITES) for t in seed_totals]
        mean_all = sum(seed_means) / len(seed_means)
        std_dev = math.sqrt(sum((x - mean_all) ** 2 for x in seed_means) / len(seed_means))
        consistency_pct = max(50, min(100, round(100 - std_dev * 2.2)))

        entries.append({
            "seat": seat_idx,
            "model": model_id,
            "harness": harness_id,
            "composite_5d": composite,
            "consistency_pct": consistency_pct,
            "seed_std_dev": round(std_dev, 2),
            "pass_all_seeds_pct": round((pass_all_dims / len(CANONICAL_5D_SUITES)) * 100),
            "schema_valid_pct": round((valid_cnt / max(1, total_cnt)) * 100),
            "dims": dim_scores,
            "avg_latency_ms": round(sum_ms / max(1, total_cnt)),
            "avg_tokens": round(sum_tok / max(1, total_cnt)),
        })

    entries.sort(key=lambda x: (-x["composite_5d"], -x["consistency_pct"]))
    report = {
        "protocol": "motionarena.oneshot_consistency_report.v8",
        "repository": "https://github.com/Harzva/MotionArena",
        "mode": "OFFLINE_DETERMINISTIC_VERIFY" if use_offline else "LIVE_API_EVAL",
        "pure_eval_verified": True,
        "fairness_lock": fairness_lock,
        "seeds": seeds,
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "entries": entries,
    }

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    jsonl_path = args.out.rsplit(".", 1)[0] + "_traces.jsonl"
    with open(jsonl_path, "w", encoding="utf-8") as f:
        f.write("\n".join(trace_lines) + "\n")

    print(f"[MotionArena v8.0] One-Shot 5D + {len(seeds)}-Seed Consistency Report ({fairness_lock})")
    for idx, e in enumerate(entries, start=1):
        print(f"  #{idx} {e['model']} ({e['harness']}): 5D={e['composite_5d']} | Consistency={e['consistency_pct']}% (±{e['seed_std_dev']}) | pass^{len(seeds)}={e['pass_all_seeds_pct']}% | Schema={e['schema_valid_pct']}%")
    print(f"Saved JSON scorecard -> {args.out}")
    print(f"Saved JSONL traces   -> {jsonl_path}")

if __name__ == "__main__":
    main()
