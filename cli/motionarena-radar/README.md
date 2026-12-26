# motionarena-radar (v2.0.0)

Foreground-only, zero-daemon, zero-dependency **Tier-2 Community** CLI for MotionArena.

- **Runtime:** Node.js `>= 20` (tested on `v24.16.0`), pure ES modules, **0 external npm dependencies**.
- **Auditability Budget:** Combined source across `bin/` + `lib/` is strictly `< 400` lines, with zero filesystem, OS, or subprocess imports.
- **No Persistence:** Runs strictly in the foreground. Pressing `Ctrl+C` (`SIGINT`) or sending `SIGTERM` exits cleanly with code `0`.

## Security Invariants

1. **Zero Daemon & Zero Persistence:** Never installs background services, scheduled tasks, or dot-files in your home directory.
2. **Zero Local Secret Scanning:** Never reads shell config files, keychains, or credential directories. Only explicit environment variables (`OPENROUTER_API_KEY`, `MAGPIE_BASE_URL`) are inspected when those providers are chosen in live mode.
3. **Fail-Closed Redaction (`lib/redact.mjs`):**
   - Strips private prompt and secret keys (`system_prompt`, `private_prompt`, `raw_prompt`, `prompt`, `messages`, `api_key`, `apikey`, `authorization`, `cookie`, `secret`, `password`, `credentials`, `env`, `home_dir`, `homedir`, `token`, `access_token`, `refresh_token`, `client_secret`).
   - Preserves protocol fields (`challenge_id`, `challenge_seed`, `nonce`, `signature`, `expires_at`, `action_tape`, `final_state_hash`).
   - Redacts bearer tokens, API keys, local path prefixes, account identifiers, URL query secret parameters, key/value secret pairs, and prompt blocks.
   - Runs a strict post-pass over serialized JSON (keys and values). Any surviving forbidden pattern throws `RedactionError` (`code = "REDACTION_FAILURE"`) without printing the matched secret.
4. **Strict Tier-2 Lock:** Submissions are hard-locked to `tier: "tier2_community"`, `verified_official: false`, `cost_hud_allowed: false`, `total_cost_usd: null`, `daemon: false`, and watermark `"TIER-2 COMMUNITY — UNRANKED"`. Passing any other `--tier` value exits immediately with code `1`.
5. **Official Model Naming:** Rejects shorthand nicknames in model fields before any network call.

## Stateless 2-Request Blind-Signed Action Tape Protocol

In live mode (non-`--dry-run`):

1. **`POST ${endpoint}/v1/challenge`** with `{ game_id, provider, model, rule_semver: "1.0.0", tier: "tier2_community", client_version: "2.0.0" }`.
   Validates non-empty `challenge_id`, `challenge_seed`, `nonce`, `signature`, and an unexpired `expires_at` timestamp (15m TTL HMAC-signed). Expired or malformed challenges exit `1` before match execution.
2. **Foreground deterministic match** seeded by `challenge_seed`, producing a discrete `action_tape` (step index, legal action, `wall_ms`, `think_ms`), dual-clock metrics, and `final_state_hash` (`sha256:...`).
3. **`POST ${endpoint}/v1/submit`** with the sanitized, post-verified Tier-2 payload. Prints the sanitized JSON receipt to `stdout` and exits `0`.

In `--dry-run` mode, a local synthetic challenge is generated and **zero network requests** are issued.

## Providers

| Provider | Behavior | Credentials / Network |
| :--- | :--- | :--- |
| `dry-run` | Deterministic local policy (default) | Zero LLM calls; zero total network calls with `--dry-run` |
| `ollama` | Local `http://127.0.0.1:11434/api/chat` | Foreground local HTTP only (live mode); actionable hint if unreachable |
| `magpie` | Local `http://127.0.0.1:3425/v1/chat/completions` | Optional `MAGPIE_BASE_URL` env var; foreground only |
| `openrouter-free` | OpenRouter `:free` chat completions | Explicit `OPENROUTER_API_KEY` env var only (never logged or uploaded) |
| `agy` | Local foreground adapter stub | Reads no credential store; runs deterministic local tape without upload |

## Game Allowlist (`headless_verifiable: true`)

Accepted games (11):

`magic_tower`, `h5_2048`, `tentacle_wars`, `doudizhu`, `wsop_holdem`, `sealed_bid`, `moonlit_werewolf`, `xmas_white_elephant`, `qipashuo_debate`, `gametheory_trilogy`, `xmas_blizzard_campfire`

Non-verifiable games (`rts_ra2_wc3`, `tank_code_policy`, `stickman_vs_ui`, `h5_arcade_blind`, `nas_waky_musket_brawl`) and unknown IDs are rejected with exit code `1` before any network request.

## Usage

```sh
# 1. Inspect help and version
motionarena-radar --help
motionarena-radar --version

# 2. Safe offline dry-run (default game: gametheory_trilogy)
motionarena-radar --dry-run --provider dry-run --game gametheory_trilogy

# 3. Live 2-request run against your chosen endpoint (default: http://127.0.0.1:8788)
motionarena-radar --endpoint http://127.0.0.1:8788 --provider dry-run --game magic_tower

# 4. Live local model run
motionarena-radar --endpoint http://127.0.0.1:8788 --provider ollama --model Qwen4-35B --game h5_2048
```

Note: Passing `--endpoint` without `--dry-run` triggers the live 2-request protocol. Passing `--dry-run` always suppresses all network requests even if `--endpoint` is specified.

## Testing

```sh
npm test
```

## 90-Second Daemon-Less Agent Bootstrap Prompt

Copy and paste the prompt below into your coding agent. It includes a mandatory human confirmation gate before executing any command:

```text
Help me run a single foreground MotionArena Tier-2 Community benchmark dry-run using `motionarena-radar`.

Safety rules (strict):
1. Do NOT install background services, scheduled tasks, or persistent config files.
2. Do NOT inspect my home directory, local credential stores, or secret env files.
3. Do NOT pass any `--tier` other than `tier2_community`.
4. STOP and ask for my explicit confirmation BEFORE executing any command.

Proposed steps (show me first and wait for my "yes"):
1. Inspect `cli/motionarena-radar/bin/motionarena-radar.mjs` and `lib/redact.mjs` line count (< 400 lines total) and confirm zero external dependencies in `package.json`.
2. Run a safe offline check first:
   node cli/motionarena-radar/bin/motionarena-radar.mjs --dry-run --provider dry-run --game gametheory_trilogy
3. Confirm the JSON output shows `dry_run: true`, `daemon: false`, `tier: "tier2_community"`, `verified_official: false`, `cost_hud_allowed: false`, `total_cost_usd: null`, a non-empty `action_tape`, and a `sha256:` `final_state_hash` with zero private paths or tokens.
4. Only after I separately confirm an endpoint URL, run a single foreground live 2-request submission (`Ctrl+C` exits cleanly at any time) and print the redacted receipt.
```
