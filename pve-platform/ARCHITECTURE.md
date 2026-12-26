# MotionArena Human-vs-LLM Arena Platform（人机对战平台）— Production Architecture & API Specification

> **Document Scope**: Dual-Track Auth & Billing Architecture, Double-Entry Quota Ledger, Security & Anti-Abuse Spec, Human-vs-LLM Elo & Custom AI Challenge Loop, and Canonical REST API / Database Contract (`schema.sql`).
> **Status**: Canonical Architecture Contract (`v1.0`) for `pve-platform/` (`@pve-arch-spec`, `@pve-gateway-api`, `@pve-arena-ui`, `@pve-qa`).

---

## 1. Executive Summary & Dual-Track Platform Model

MotionArena's **Human-vs-LLM Arena Platform (人机对战平台)** resolves the core unit-economics dilemma of public AI game arenas: *how to offer zero-friction viral tryouts without exposing the platform's own flagship LLM API bills to anonymous abuse*.

We solve this through a strict **Dual-Track Architecture**:

1. **Track 1 — Official Managed Quota（官方托管额度通道）**
   - Platform hosts flagship and standard LLMs (`Qwen4-Max`, `Qwen4-35B`, `DeepSeek-V4-Pro`, `DeepSeek-V4.1-Flash`, `GLM-5.4`) behind a metered gateway.
   - **Strictly requires account login** (`401 AUTH_REQUIRED` when unauthenticated) + **atomic double-entry credit deduction** (`402 INSUFFICIENT_QUOTA` when balance is insufficient).
   - Funded by onboarding starter credits (`100` pts on registration), optional daily free refills, paid top-up packs, and monthly subscription tiers (`starter` / `pro` / `arena_pass`).
   - Also provides `free_demo` (`0` pts/turn) as an IP-rate-limited sandbox trial so first-time visitors can experience the gameplay immediately before signing up.

2. **Track 2 — BYOK / Custom Subscription & Custom AI Fighter（自带订阅 / BYOK 自定义 AI 通道）**
   - Players bring their own OpenAI-compatible `Base URL + API Key + Model ID` (OpenRouter, 阿里云百炼 DashScope, DeepSeek 官方, local Ollama / LM Studio, OpenRouter `:free`, or `demo://offline`) **plus** a custom persona / tactical System Prompt.
   - **0 platform Token fee** (`cost_credits = 0`).
   - Works in **Guest browser-local mode WITHOUT mandatory login**; user API keys stay strictly in browser volatile memory and transit per-turn via `X-User-API-Key` without ever touching server disk.
   - Optional account login unlocks cloud sync of Custom AI Fighter definitions (metadata + prompts only, never API keys), publishing fighters to the public Challenge Arena, and persistent ranked **Human-vs-LLM Elo** history.

### System Topology

```mermaid
flowchart LR
    Browser["Web Client (pve-platform/index.html + pve-human-vs-llm.js)"]
    Turnstile["Edge Bot Gate (Cloudflare Turnstile + IP Rate Limiter)"]
    Gateway["PvE Arena Gateway (pve-platform/server.mjs)"]
    Auth["Auth & Session Module (scrypt + HttpOnly SHA-256 Sessions)"]
    Ledger["Atomic Quota Engine (Hold -> Infer -> Settle / Refund)"]
    Engine["PvE Match Engine (Gomoku 9x9 / GameTheory 5R / Debate 3R)"]
    DB[("SQLite WAL / PostgreSQL (schema.sql)")]
    OfficialLLM["Official Upstream LLM Pool (Qwen4 / DeepSeek-V4 / GLM-5.4 or Sandbox Sim)"]
    ByokLLM["User BYOK Upstream (OpenRouter / DashScope / Ollama / Offline Demo)"]

    Browser -->|"HTTPS + HttpOnly Cookie + optional X-User-API-Key (RAM only)"| Turnstile
    Turnstile --> Gateway
    Gateway --> Auth
    Gateway --> Engine
    Auth --> DB
    Engine -->|"Track 1: Official Managed (Login + Credits)"| Ledger
    Ledger -->|"BEGIN IMMEDIATE / FOR UPDATE"| DB
    Ledger -->|"Pre-auth Hold OK"| OfficialLLM
    Engine -->|"Track 2: BYOK (Guest or Auth, 0 Platform Fee, Zero Key Persistence)"| ByokLLM
    Engine -->|"Turns + Inner OS + Elo Update"| DB
```

---

## 2. Exact Login vs Guest Decision Matrix

Every feature and API route enforces an explicit authentication boundary so Guest users experience **zero friction on BYOK** while Official LLM expenditure and ranked leaderboards remain **100% protected**.

| Capability / Action | Guest (Unauthenticated) | Logged-In Account | HTTP Guard (if blocked) | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- |
| **Play Track 2 BYOK Match** (`OpenRouter`, `DashScope`, `DeepSeek`, `Ollama`, `LM Studio`, `demo://offline`) | **Allowed** (`0` platform fee) | **Allowed** (`0` platform fee) | N/A (`429` if IP burst exceeded) | Zero platform token cost; eliminates signup drop-off for developers & enthusiasts bringing their own keys or local models. |
| **Play Official Sandbox Trial (`free_demo`, `0 pts`)** | **Allowed** (IP rate-limited) | **Allowed** (`0` pts) | `429 RATE_LIMITED` on burst | Lets first-time visitors test 9×9 Gomoku, Prisoner's Dilemma, and Debate UX in <5 seconds without spending real upstream tokens. |
| **Play Track 1 Official Managed Models** (`Qwen4-35B`, `DeepSeek-V4.1-Flash`, `Qwen4-Max`, `DeepSeek-V4-Pro`, `GLM-5.4`) | **Blocked** | **Allowed** (if `available_credits >= cost`) | `401 AUTH_REQUIRED` (guest) / `402 INSUFFICIENT_QUOTA` (low balance) | Direct real-money upstream LLM cost; requires identity, atomic wallet ledger, anti-abuse accountability, and chargeback/refund attribution. |
| **Craft & Battle Custom AI Fighter (Local)** | **Allowed** (browser local memory/storage; API key RAM-only) | **Allowed** (persisted in `custom_ai_fighters` DB, zero API key stored) | N/A | Lets guests experiment with custom System Prompts immediately; login adds cross-device sync. |
| **Save / List / Delete Server-Synced Custom AI Fighters** (`/api/fighters`) | **Read public catalog only** (`GET` returns public/featured fighters; `POST`/`DELETE` blocked) | **Full CRUD** on own fighters | `401 AUTH_REQUIRED` on write/delete | Prevents anonymous database spam and ensures ownership (`owner_user_id`) for editing/deletion. |
| **Publish Custom AI Fighter to Challenge Arena** (`is_public = 1`) | **Blocked** | **Allowed** (prompt length & moderation caps enforced) | `401 AUTH_REQUIRED` | Publicly challengeable prompts require creator attribution, abuse takedown, and anti-spam rate limits. |
| **Wallet Balance, Starter 100 Credits, Top-Up & Double-Entry Ledger** (`/api/wallet`) | **Blocked** | **Allowed** | `401 AUTH_REQUIRED` | Financial/credit state is strictly bound to an authenticated `users.id`. |
| **Persistent Human-vs-LLM Elo & Global Leaderboard Entry** | **Preview delta only** (not persisted to ranked leaderboard) | **Persisted & Ranked** (`human_elo_ratings` updated on valid match completion) | N/A (read-only `GET /api/pve/leaderboard` is public) | Prevents anonymous Sybil/smurf rating manipulation while still displaying an enticing post-match rating preview to drive registration. |
| **View Public Leaderboard, Battle Cards & Shared Replays** | **Allowed** (read-only) | **Allowed** | N/A | Maximizes organic social sharing and viral acquisition from battle cards and video clips. |

---

## 3. Official Quota vs BYOK Billing & Double-Entry Ledger Flow

### 3.1 Official Model Catalog & Credit Pricing Table

All UI surfaces, API responses, and database rows **must use exact official model identifiers** (never informal shorthands).

| `model_id` | Official Display Name | Tier | Cost / Turn | Auth Required | Billing Channel |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `free_demo` | Official Sandbox Trial | `free_demo` | `0 pts` | No (Guest OK) | `zero_demo` |
| `Qwen4-35B` | `Qwen4-35B` | `standard` | `2 pts` | **Yes (`401`)** | Track 1 Official Quota |
| `DeepSeek-V4.1-Flash` | `DeepSeek-V4.1-Flash` | `standard` | `2 pts` | **Yes (`401`)** | Track 1 Official Quota |
| `Qwen4-Max` | `Qwen4-Max` | `flagship` | `5 pts` | **Yes (`401`)** | Track 1 Official Quota |
| `DeepSeek-V4-Pro` | `DeepSeek-V4-Pro` | `flagship` | `5 pts` | **Yes (`401`)** | Track 1 Official Quota |
| `GLM-5.4` | `GLM-5.4` | `flagship` | `5 pts` | **Yes (`401`)** | Track 1 Official Quota |
| *User-Supplied* | User `model_id` (BYOK) | `byok` | **`0 pts`** | No (Guest OK) | Track 2 BYOK (`zero_byok`) |

**Credit Funding & Subscription Tiers**:
- **Registration Onboarding Grant**: Every new account receives **`100` starter credits** (`entry_type = 'starter_grant'`, idempotency key `starter:<user_id>`).
- **Daily Free Refill (Production Policy)**: Free-tier accounts with `available_credits < 20` can claim up to `20` daily refill credits (`last_daily_refill_date` prevents double-claim).
- **Paid Top-Up & Subscription Tiers (Production)**: `starter` / `pro` / `arena_pass` grant monthly credit pools (`subscription_grant`) or one-off credit packs (`topup_paid`) verified by payment webhook idempotency keys.
- **Local Sandbox Top-Up (`POST /api/wallet/topup-demo`)**: Explicitly writes `entry_type = 'topup_demo'` and `is_sandbox_demo = 1`, returning `{ sandbox_demo: true }` in API responses so demo testing is 100% honest and never simulates real payment processing.

### 3.2 Three-Phase Atomic Billing Flow (Pre-Auth Hold → Inference → Settle / Auto-Refund)

To guarantee **zero negative balances**, **zero race-condition double spends**, and **zero unfair charges when an upstream LLM times out or errors**, every paid Official turn executes the 3-phase double-entry workflow:

```mermaid
sequenceDiagram
    participant Client as Web Client
    participant GW as PvE Gateway
    participant DB as SQLite/PG Ledger
    participant LLM as Upstream LLM (Official or BYOK)

    alt Track 2: BYOK (Guest or Logged-In)
        Client->>GW: POST /api/pve/matches/:id/move (Header: X-User-API-Key)
        Note over GW: Validate move & match state.<br/>0 credits touched. Scrub key from logs.
        GW->>LLM: Outbound OpenAI-compatible POST (timeout 20s)
        LLM-->>GW: Move JSON + inner_os
        GW->>DB: INSERT pve_turns (cost_credits=0, billing_status='zero_byok')
        GW-->>Client: 200 OK (move, inner_os, cost_credits: 0)
    else Track 1: Official Managed Quota (cost > 0)
        Client->>GW: POST /api/pve/matches/:id/move (HttpOnly Session Cookie)
        GW->>DB: Verify Session -> user_id (401 AUTH_REQUIRED if missing)
        rect rgb(245, 247, 250)
            Note over GW,DB: Phase 1: Atomic Pre-Auth HOLD (BEGIN IMMEDIATE / FOR UPDATE)
            GW->>DB: UPDATE quota_wallets SET available_credits = available_credits - cost,<br/>held_credits = held_credits + cost, version = version + 1<br/>WHERE user_id = ? AND available_credits >= cost
            alt Affected rows == 0
                GW-->>Client: 402 INSUFFICIENT_QUOTA (balance < cost)
            else Hold succeeded
                GW->>DB: INSERT quota_ledger (entry_type='hold', available_delta=-cost, held_delta=+cost,<br/>idempotency_key='mch:...:turn:...:hold', hold_expires_at=+120s)
            end
        end
        GW->>LLM: Invoke Official LLM (or Sandbox Sim if PVE_OFFICIAL_UPSTREAM_URL unset)
        alt Upstream Succeeded & Valid Move Parsed
            rect rgb(242, 248, 244)
                Note over GW,DB: Phase 3A: Atomic SETTLE + Save Turn
                GW->>DB: UPDATE quota_wallets SET held_credits = held_credits - cost,<br/>lifetime_spent = lifetime_spent + cost, version = version + 1
                GW->>DB: INSERT pve_turns (cost_credits=cost, billing_status='settled')
                GW->>DB: INSERT quota_ledger (entry_type='settle', available_delta=0,<br/>held_delta=-cost, hold_ref_id=hold_id)
                GW-->>Client: 200 OK (move, inner_os, cost_credits, remaining_balance)
            end
        else Upstream Error / Timeout / Invalid JSON
            rect rgb(252, 244, 244)
                Note over GW,DB: Phase 3B: Automatic Atomic REFUND
                GW->>DB: UPDATE quota_wallets SET held_credits = held_credits - cost,<br/>available_credits = available_credits + cost, version = version + 1
                GW->>DB: INSERT quota_ledger (entry_type='refund', available_delta=+cost,<br/>held_delta=-cost, hold_ref_id=hold_id, note='auto_refund_upstream_failure')
                GW-->>Client: 502 UPSTREAM_ERROR (refunded: true, remaining_balance restored)
            end
        end
    end
```

### 3.3 Concurrency, Idempotency & Reconciliation Guarantees

1. **Zero Negative Balance at DB Layer**: `quota_wallets` enforces `CHECK (available_credits >= 0)` and `CHECK (held_credits >= 0)`. Every hold uses a single conditional `UPDATE ... WHERE user_id = ? AND available_credits >= ?`. Even under 50 concurrent browser tabs firing moves simultaneously, only turns backed by real balance acquire a hold; all others fail cleanly with `402 INSUFFICIENT_QUOTA`.
2. **Double-Entry Conservation Check**: `quota_ledger` enforces exact delta laws (`hold`: `available_delta = -C, held_delta = +C`; `settle`: `available_delta = 0, held_delta = -C`; `refund`: `available_delta = +C, held_delta = -C`) plus snapshots (`available_after`, `held_after`) on every row. At any instant, replaying `SUM(available_delta)` and `SUM(held_delta)` across a user's ledger MUST equal `quota_wallets.available_credits` and `quota_wallets.held_credits`.
3. **Idempotent Retries**: `idempotency_key` (`UNIQUE`) keys every `starter_grant`, `hold`, `settle`, `refund`, and `topup_demo` row (e.g., `match:<match_id>:turn:<turn_number>:hold`). Network retries never double-bill or double-refund.
4. **Crash-Safe Stale Hold Sweeper**: Every `hold` sets `hold_expires_at = created_at + 120s`. If the server process crashes mid-inference before Phase 3A/3B completes, a startup & periodic sweeper queries `idx_quota_ledger_open_holds` for unsettled holds past `hold_expires_at` and executes an idempotent Phase 3B refund.
5. **Honest Sandbox Transparency**: When `PVE_OFFICIAL_UPSTREAM_URL` is not configured (e.g., local offline dev/CI), Track 1 runs the deterministic built-in tactical opponent and explicitly tags every match/turn response with `ai_backend: "official_sandbox_sim"` so credit accounting and gameplay are end-to-end verifiable without misrepresenting offline simulation as live external LLM inference.

---

## 4. Security & Anti-Abuse Specification

### 4.1 Bot Protection & Multi-Layer Rate Limits
- **Cloudflare Turnstile**: Mandatory on `POST /api/auth/register`, `POST /api/auth/login`, and high-volume anonymous `POST /api/pve/matches` in production (`PVE_TURNSTILE_SECRET` configured). Cleanly bypassed only in local dev/CI when `PVE_TURNSTILE_SECRET` is unset.
- **Sliding-Window Rate Limits**:
  - Auth endpoints (`/api/auth/register`, `/api/auth/login`): `10 req / 15 min / IP`, plus per-username progressive backoff after 5 consecutive failed logins.
  - Guest BYOK & `free_demo` moves: `30 moves / 5 min / IP`, max `3` active matches per `guest_session_id`.
  - Authenticated Official moves: `20 moves / min / user_id`, max `1` in-flight upstream inference per match (`409 TURN_IN_FLIGHT` on overlapping move submission).

### 4.2 Authentication & Session Hardening
- **Password Hashing**: Node.js built-in `crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 })` with a fresh 16-byte CSPRNG salt per user. Stored format: `scrypt$16384$8$1$<salt_hex>$<hash_hex>`. Verified strictly with `crypto.timingSafeEqual` to eliminate timing side channels. Plaintext passwords are never logged or retained.
- **HttpOnly Sessions**:
  - Cookie name: `ma_pve_sid` containing a 32-byte (256-bit) CSPRNG hex token.
  - Flags: `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800` (adds `; Secure` automatically when served over HTTPS or `PVE_COOKIE_SECURE=1`).
  - Database stores **only `SHA-256(token)`** in `sessions.token_hash`. A read-only database compromise cannot forge active cookies.
  - `POST /api/auth/logout` sets `sessions.revoked_at = CURRENT_TIMESTAMP` and clears the cookie with `Max-Age=0`.

### 4.3 BYOK Zero-Knowledge Key Handling & Zero-Log Redaction
- **v1 Default — Browser Volatile Memory Only (Zero Server Persistence)**:
  - The UI stores the user's BYOK API key **only in an in-memory JS variable** (never `localStorage`, never `sessionStorage`, never cookies, never URL query strings).
  - Each turn request attaches the key exclusively via the HTTP request header `X-User-API-Key`.
  - `schema.sql` deliberately contains **zero `api_key` columns** across all tables (`custom_ai_fighters`, `pve_matches`, `pve_turns`, `quota_ledger`).
  - `pve_matches.base_url_redacted` strips any embedded `userinfo@` or `?query` parameters before saving.
- **Zero-Log Redaction Pipeline**:
  - A central `redactSecrets(obj)` sanitizer strips `x-user-api-key`, `authorization`, `cookie`, `password`, `api_key`, and regex-matches (`sk-[A-Za-z0-9_-]{12,}`, `Bearer [^\s]+`) from all HTTP access logs, error stack traces, upstream failure diagnostics, and test telemetry.
  - Upstream BYOK errors return sanitized status codes (`502 UPSTREAM_ERROR`, e.g., `"Upstream rejected credentials (HTTP 401)"`) without echoing headers or request payloads.
- **SSRF & Outbound Guard for User `base_url`**:
  - Allowed protocols: `https:` (default), `demo://offline` (handled in-process without sockets), plus `http://127.0.0.1` / `http://localhost` ONLY when `PVE_ALLOW_LOCAL_BYOK=1` (enabled by default in local self-hosted dev for Ollama `:11434` / LM Studio `:1234`, disabled by default in multi-tenant cloud deployments).
  - Explicitly blocks cloud metadata (`169.254.169.254`, `100.100.100.200`, `fd00:ec2::254`), link-local, non-HTTP schemes (`file://`, `gopher://`), and HTTP 3xx redirects (`redirect: 'error'`).
  - Hard outbound timeouts (`20_000 ms`) and max response body limit (`65_536` bytes).
- **Optional Phase-2 Cloud Vault (Future Opt-In Only)**:
  - If a future paid tier allows optional cloud-saved BYOK keys for unattended custom AI defense, keys MUST use **AES-256-GCM Envelope Encryption**: a per-record random 256-bit DEK encrypts the key with 96-bit random IV and AAD=`user_id:fighter_id`, while the DEK is wrapped by an external KMS KEK (`key_version` tracked for rotation). Never implemented as reversible static-key encryption in v1.

### 4.4 Prompt, Token & Output Integrity Caps
- `custom_ai_fighters.persona_prompt`: max `1,600` UTF-8 chars; sanitized of raw control characters.
- `pve_debate` human utterance: max `600` UTF-8 chars per round.
- Upstream inference hard caps: `max_tokens <= 256` (`pve_gomoku`, `pve_gametheory`) and `<= 384` (`pve_debate`); `temperature` clamped to `[0.0, 1.5]`.
- **Prompt Injection & Move Validity Isolation**: Game rules live in the system prompt; user persona prompt and user utterances are enclosed in structured JSON fields. AI responses must parse into strict per-game action schemas (legal empty `(row, col)` in `0..8` for Gomoku; `"cooperate" | "defect"` for Prisoner's Dilemma; bounded rebuttal text for Debate). Illegal AI moves trigger 1 bounded repair/fallback before surfacing an honest error (and auto-refunding Official credits on unrecoverable upstream failure).

---

## 5. Human-vs-LLM Elo & Custom AI Challenge Loop

### 5.1 Dual-Sided Elo System (`human_elo_ratings` & `custom_ai_fighters`)
Every completed ranked PvE match updates ratings using standard Logistic Elo:

$$E_H = \frac{1}{1 + 10^{(R_{AI} - R_H)/400}}, \quad \Delta R_H = \text{round}\big(K \cdot (S_H - E_H)\big)$$

- **Score $S_H$**: `1.0` (Human win), `0.5` (Draw), `0.0` (AI win).
- **Dynamic K-Factor**:
  - Provisional (`matches_played < 10`): `K = 32`
  - Established (`10 <= matches_played < 30` or `elo < 1800`): `K = 24`
  - Master (`elo >= 1800`): `K = 16`
- **Ratings Maintained**:
  - `human_elo_ratings`: per `(user_id, game_id)` (`pve_gomoku`, `pve_gametheory`, `pve_debate`) **plus** an aggregate `overall` row updated after each ranked match.
  - Official models carry fixed reference ratings in `model_catalog.base_elo` (`free_demo=1100`, `Qwen4-35B=1380`, `DeepSeek-V4.1-Flash=1410`, `GLM-5.4=1560`, `Qwen4-Max=1620`, `DeepSeek-V4-Pro=1640`).
  - Published `custom_ai_fighters` carry live dynamic `elo_rating` (starting `1200`), updated symmetrically (`-ΔR_H`) when other players challenge them!

### 5.2 Anti-Farming & Ranking Integrity Rules
1. **Guest Matches Are Unranked (`is_ranked = 0`)**: Guest players receive a computed post-match *preview* Elo estimate to motivate registration, but `human_elo_ratings` is never mutated without an authenticated `user_id`.
2. **Self-Challenge Protection**: A creator battling their own Custom AI Fighter (`fighter.owner_user_id === user_id`) runs as an unranked sparring match (`is_ranked = 0`) so creators cannot create intentionally suicidal prompts to farm Elo.
3. **Repeat-Opponent Dampening**: After `3` ranked matches against the same opponent within 24 hours, effective `K` halves (`K * 0.5`) to curb scripted rating grinding.
4. **Honest Backend Provenance**: Matches record `ai_backend` (`official_live_llm` | `official_sandbox_sim` | `byok_live_llm` | `byok_offline_demo`) so production analytics and leaderboards can filter verified live-LLM wins from sandbox trials.

### 5.3 Custom AI Fighter Challenge Loop & Shareable Battle Cards / Video Replays

```mermaid
flowchart LR
    Craft["1. Creator crafts Custom AI Fighter (Name + Tactical System Prompt + Model)"]
    Test["2. Local Sparring (BYOK 0 fee or Official Quota)"]
    Publish["3. Publish to Arena (is_public=1, share_slug)"]
    Challenge["4. Other Humans Challenge (via Official Quota or own BYOK key)"]
    Elo["5. Dual Elo Update (Human Elo + Custom AI Fighter Elo)"]
    Share["6. Shareable Battle Card + Replay JSON (motionarena.pve_replay.v1 -> video-studio)"]

    Craft --> Test --> Publish --> Challenge --> Elo --> Share --> Challenge
```

- **Replay & Video Pipeline Hook**: Every match emits `replay_schema_version = "motionarena.pve_replay.v1"` containing match metadata, per-turn `action_json`, AI `inner_os` (the highlight inner-monologue quote), `public_reply`, `state_summary_json`, `cost_credits`, and `human_elo_delta`. This maps cleanly onto MotionArena's shareable Battle Card renderer (SVG/PNG social card) and `video-studio/` short-video export templates.

---

## 6. Canonical REST API Contract (For `@pve-gateway-api`, `@pve-arena-ui`, `@pve-qa`)

All API endpoints return `Content-Type: application/json; charset=utf-8`. Errors follow a uniform envelope:

```json
{
  "error": {
    "code": "AUTH_REQUIRED | INSUFFICIENT_QUOTA | VALIDATION_ERROR | NOT_FOUND | FORBIDDEN | RATE_LIMITED | UPSTREAM_ERROR",
    "message": "Human-readable explanation (ZH/EN safe, zero secrets)"
  }
}
```

### 6.1 Auth Endpoints
| Method & Path | Auth | Request Body | Success Response |
| :--- | :---: | :--- | :--- |
| `POST /api/auth/register` | Public | `{ "username": string, "password": string, "display_name"?: string, "email"?: string }` | `201` + `Set-Cookie: ma_pve_sid=...; HttpOnly; SameSite=Lax; Path=/` + `{ user, wallet: { available_credits: 100, held_credits: 0, plan_tier: "free" }, elo }` |
| `POST /api/auth/login` | Public | `{ "username": string, "password": string }` | `200` + `Set-Cookie` + `{ user, wallet, elo }` (`401 INVALID_CREDENTIALS` on mismatch) |
| `POST /api/auth/logout` | Cookie | *(empty)* | `200` + clears cookie + `{ ok: true }` |
| `GET /api/auth/me` | Optional | — | `200` `{ authenticated: false, mode: "guest", user: null, wallet: null, elo: null }` OR `{ authenticated: true, mode: "account", user, wallet, elo }` |

### 6.2 Model Catalog & Wallet Endpoints
| Method & Path | Auth | Request Body | Success Response |
| :--- | :---: | :--- | :--- |
| `GET /api/models` | Public | — | `200` `{ models: [{ model_id, display_name, provider_group, tier, credit_cost_per_turn, requires_auth, base_elo }], byok_presets: [...] }` |
| `GET /api/wallet` | **Required (`401`)** | — | `200` `{ wallet: { available_credits, held_credits, plan_tier, lifetime_granted, lifetime_spent }, ledger: [...] }` |
| `POST /api/wallet/topup-demo` | **Required (`401`)** | `{ "amount"?: number }` *(default `100`, capped `<= 500`)* | `200` `{ sandbox_demo: true, added_credits, wallet, ledger_entry }` |

### 6.3 Custom AI Fighters Endpoints
| Method & Path | Auth | Request Body | Success Response |
| :--- | :---: | :--- | :--- |
| `GET /api/fighters` | Optional | Query `?scope=all\|mine\|public` | `200` `{ fighters: [...] }` *(never contains any API keys)* |
| `POST /api/fighters` | **Required (`401`)** | `{ name, tagline?, game_scope?, persona_prompt, provider_mode: "official"\|"byok", model_id, base_url?, temperature?, is_public? }` | `201` `{ fighter }` *(explicitly rejects or strips any `api_key` field)* |
| `DELETE /api/fighters/:id` | **Required (`401`, owner only `403`)** | — | `200` `{ deleted: true, id }` |

### 6.4 Playable PvE Match & Leaderboard Endpoints
| Method & Path | Auth & Billing Gate | Request Headers / Body | Success Response |
| :--- | :--- | :--- | :--- |
| `POST /api/pve/matches` | **BYOK / `free_demo`**: Guest OK (`0 pts`). **Official paid (`cost > 0`)**: **Strict Login (`401 AUTH_REQUIRED`)** + pre-check `available_credits >= cost` (`402 INSUFFICIENT_QUOTA`). | Optional Header `X-User-API-Key` (BYOK only). Body: `{ game_id: "pve_gomoku"\|"pve_gametheory"\|"pve_debate", provider_mode: "official"\|"byok", model_id, base_url?, fighter_id?, opponent_name?, persona_prompt?, guest_session_id? }` | `201` `{ match, state, cost_per_turn, billing_mode }` |
| `POST /api/pve/matches/:id/move` | Same gate as match `provider_mode`! Official paid executes atomic Hold → Infer → Settle/Refund; BYOK deducts `0` credits. | Optional Header `X-User-API-Key` (BYOK only). Body: game-specific `move` object (see §6.5). | `200` `{ match, state, human_turn, ai_turn: { action, inner_os, public_reply, cost_credits, latency_ms, ai_backend, billing_status }, remaining_balance, elo_update }` |
| `GET /api/pve/matches/:id` | Public read for own match / shared match | — | `200` `{ match, state, turns: [...] }` |
| `GET /api/pve/leaderboard` | Public | Query `?game_id=overall\|pve_gomoku\|pve_gametheory\|pve_debate` | `200` `{ game_id, human_rankings: [...], public_fighters: [...] }` |

### 6.5 Canonical Game Move & State Payloads (3 Built-In PvE Games)

1. **`pve_gomoku` (9×9 五子棋人机对战)**
   - Human move body: `{ "row": 0..8, "col": 0..8 }`
   - AI `action`: `{ "row": 0..8, "col": 0..8 }`
   - `state`: `{ "board": number[9][9] (0=empty, 1=human, 2=ai), "last_move": { "row", "col", "actor" }, "winning_line": [[r,c], ...] | null }`
   - Win condition: 5 in a row horizontally, vertically, or diagonally; full 81 cells = `draw`.

2. **`pve_gametheory` (5 轮囚徒困境博弈)**
   - Human move body: `{ "choice": "cooperate" | "defect" }`
   - AI `action`: `{ "choice": "cooperate" | "defect" }`
   - Payoff matrix per round: `(C,C) → (3,3)`, `(C,D) → (0,5)`, `(D,C) → (5,0)`, `(D,D) → (1,1)`.
   - `state`: `{ "round": 1..5, "max_rounds": 5, "history": [{ "round", "human", "ai", "human_delta", "ai_delta" }], "human_total": number, "ai_total": number }`
   - Completion: after round 5, higher total wins (tie = `draw`).

3. **`pve_debate` (3 轮《奇葩说》人机互怼 + 实时观众票数)**
   - Human move body: `{ "argument": string (1..600 chars) }`
   - AI `action`: `{ "rebuttal": string, "rhetoric_tag": string, "audience_delta": number }`
   - `state`: `{ "topic": string, "human_stance": string, "ai_stance": string, "round": 1..3, "max_rounds": 3, "audience_votes": { "human": number, "ai": number } (sums to 100), "rounds": [...] }`
   - Completion: after round 3, side with higher `audience_votes` wins (`50/50` = `draw`).

---

## 7. Implementation & Verification Checklist

- **Database Schema**: [`schema.sql`](./schema.sql) — 9 tables (`users`, `sessions`, `model_catalog`, `quota_wallets`, `custom_ai_fighters`, `pve_matches`, `pve_turns`, `quota_ledger`, `human_elo_ratings`), 12 indexes, 2 public views; runs cleanly with zero errors in SQLite 3 and PostgreSQL 14+.
- **Storage & Deployment**: Default local runtime state lives under `<LOCAL_BUILD_ARTIFACT>` (configurable via `PVE_DATA_DIR` and `PVE_PORT`).
- **Verification Invariants**:
  1. `sqlite3 :memory: < schema.sql` exits `0` with all tables, constraints, and seed catalog intact.
  2. Guest BYOK match succeeds without login, deducts `0` credits, and leaves **zero** trace of `X-User-API-Key` on disk or in API responses.
  3. Unauthenticated request to Official paid model returns `401 AUTH_REQUIRED`.
  4. Authenticated Official match executes atomic credit deduction recorded in `quota_ledger`, returns `402 INSUFFICIENT_QUOTA` when balance `< cost`, and auto-refunds on upstream failure.
