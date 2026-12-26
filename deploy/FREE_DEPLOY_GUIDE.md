# MotionArena Free-Tier Deployment Guide

Zero-cost deployment architecture combining static CDN hosting, a Zero-KV pure D1 Cloudflare Worker, local-only benchmark automation, and a unified local loopback origin.

## Architecture Overview

```text
+-------------------------------------------------------------------+
| GitHub Pages (CDN Static Spine, $0)                               |
|   index.html, css/, js/, data/, schemas/, benchmark/*.json|*.js   |
|   Deployed via zero-secret GitHub Actions (_site/ artifact only)  |
+------------------------------+------------------------------------+
                               |
          Public votes / Tier-2 community submits / Summary reads
                               v
+-------------------------------------------------------------------+
| Cloudflare Worker + D1 Free Tier (Zero KV, $0)                    |
|   edge-worker/src/worker.mjs + edge-worker/schema.sql             |
|   Single [[d1_databases]] binding: DB (0 KV namespaces)           |
|   Soft fuse at 80k D1 writes/day or 75k requests/day              |
+-------------------------------------------------------------------+

+-------------------------------------------------------------------+
| Local Compute & Evaluation (Strictly Local, Never in CI/Cloud)    |
|   live-agy Ultra + Magpie cron (concurrency=1, quota_guard >=35%) |
+-------------------------------------------------------------------+

+-------------------------------------------------------------------+
| Local Unified Origin: http://127.0.0.1:8788 (EdgeDeck Left Dock)  |
|   h5_proxy_server.mjs (:8788)                                     |
|     - Local: /vault/*, /bridge/*, /api/h5-vault/*                 |
|     - Proxy -> http://127.0.0.1:3860 (pve-platform/server.mjs):   |
|       /api/top8/*, /api/pve/*, /api/v2/*, /api/public/*,          |
|       /api/models, /api/fighters/*, /api/health,                  |
|       /v1/challenge, /v1/submit, WS /api/top8/core/byok/ws        |
+-------------------------------------------------------------------+
```

---

## 1. Local `live-agy` Ultra + Magpie Cron

All live model evaluations run **strictly on your local workstation**. Never upload personal CLI logins, subscription tokens, OAuth caches, or API keys to GitHub Actions or any cloud CI environment.

Recommended guardrails for scheduled local runs:

- **Single worker**: enforce `concurrency = 1` (never fan out parallel cron jobs against subscription pools).
- **Jitter**: add per-step and per-match jitter between requests to avoid synchronized bursts.
- **Quota floor & daily budget**:
  - `quota_guard >= 35%` remaining headroom (pause immediately if remaining quota drops below 35%).
  - `<= 10%` daily delta consumption cap per 24-hour window.
- **Fail closed**: stop cleanly on HTTP `401` / `429` or missing login state; do not retry in a tight loop or silently switch providers.
- **Honest publication**: sanitize local paths and model nicknames before generating static public artifacts (`data/`, `js/ssot-bundle.js`, `benchmark/leaderboard.json`).

---

## 2. GitHub Pages Zero-Secret Deploy

The workflow at `.github/workflows/pages-deploy.yml` publishes ONLY the static public site with zero repository secrets and zero writeback commits to `main`.

1. Open repository **Settings -> Pages**.
2. Set **Source** to **GitHub Actions**.
3. Verify no repository secrets are required or configured for Pages deployment.
4. Push to `main` (or trigger **Actions -> Deploy MotionArena to GitHub Pages -> Run workflow**).

### What the CI pipeline enforces

- Permissions restricted to `contents: read`, `pages: write`, `id-token: write`.
- Zero credential references and zero `main` branch writeback.
- Verifies `edge-worker/wrangler.toml` contains `[[d1_databases]]` only, with zero `kv_namespaces` or KV bindings.
- Runs `node --test edge-worker/tests/worker.test.mjs`.
- Runs `python3 benchmark/tests/test_scorer_and_iq.py` when present.
- Stages ONLY public static paths into `_site/`:
  - `index.html`
  - `css/`, `js/`, `data/`, `assets/`, `images/`, `schemas/`
  - `benchmark/leaderboard.json`, `benchmark/leaderboard_data.js`, `benchmark/benchmark_suite.v1.json`
  - Excludes `.git`, `edge-worker`, `pve-platform`, `cli`, `v2-upgrade`, `deploy`, `traces`, `node_modules`, `*.mjs`, `*.sql`, `*.db`, `*.sqlite*`, `*.py`, `*.toml`, `*.env`, `test_*`, and dotfiles.
- Checks `js/ssot-bundle.js < 256000` bytes when present.
- Runs a deterministic fail-closed scan over `_site/` against privacy patterns and forbidden model nicknames declared in `schemas/ssot.contract.v1.json`.

---

## 3. Cloudflare D1 Free Tier Setup (Zero KV)

The Edge Worker uses **pure D1** with **zero KV namespaces** to eliminate KV daily write ceilings (1,000 writes/day on Free Tier) and keep deployments simple and predictable.

### Free Tier Limits & Soft Fuse

| Resource | Cloudflare Free Cap | Soft Fuse Threshold | Readonly Behavior |
| --- | --- | --- | --- |
| Worker Requests | 100,000 / day | 75,000 / day | Header `X-Arena-Quota-Guard: readonly` |
| D1 Writes | 100,000 / day | 80,000 / day | Header `X-Arena-Quota-Guard: readonly` |
| D1 Reads | 5,000,000 / day | Read-only cached | `Cache-Control: public, max-age=60` |
| KV Namespaces | **0 allowed** | Hard banned | CI fails if present |

When the soft fuse trips:
- `GET /api/public/health` and `GET /api/public/community-summary` still return HTTP `200` with `X-Arena-Quota-Guard: readonly`.
- `POST /api/public/votes`, `POST /v1/challenge`, and `POST /v1/submit` fail cleanly with HTTP `503` and `X-Arena-Quota-Guard: readonly` without writing to D1.

### Manual Provisioning & Deploy (No CI Deploy)

Deploy the Worker manually from an authenticated local shell after tests pass:

```bash
# 1. Create the D1 database
npx wrangler d1 create motionarena-edge

# 2. Copy the returned database_id into edge-worker/wrangler.toml
#    (Keep ONLY [[d1_databases]] with binding = "DB"; never add kv_namespaces.)

# 3. Apply the schema to remote D1
npx wrangler d1 execute motionarena-edge --remote --file=edge-worker/schema.sql

# 4. Set the HMAC challenge signing secret (interactive prompt, never commit)
npx wrangler secret put CHALLENGE_SECRET --config edge-worker/wrangler.toml

# 5. Deploy manually
npx wrangler deploy --config edge-worker/wrangler.toml
```

### Security & Anti-Sybil Guarantees

- **No raw IPs stored**: only SHA-256 hashes of `/24` (IPv4) or `/64` (IPv6) prefixes and optional ASN hashes are persisted.
- **Per-subnet vote cap**: atomic SQL constraint enforces `<= 20` votes per subnet per UTC day (`points_awarded: 0`); the 21st vote returns HTTP `429`.
- **Stateless challenge verification**: `POST /v1/challenge` issues 15-minute HMAC-SHA256 challenges ONLY for `headless_verifiable: true` games; `POST /v1/submit` rejects forged signatures, expired challenges, replayed nonces, and any Tier-0 escalation attempt with HTTP `403`.
- **Sybil-resistant summary**: trimmed median aggregation caps each single subnet/ASN contribution (`<= 5%` effective share once diverse subnets participate) so flooding from one source cannot skew scores.

---

## 4. Local Unified `127.0.0.1:8788` Origin

For local development, H5 Vault testing, and EdgeDeck left-dock pinning, serve everything from a single loopback origin (`http://127.0.0.1:8788`) so H5 games, API routes, and BYOK WebSocket upgrades share the same origin.

Start the backend API server on port `3860`:

```bash
PVE_HOST=127.0.0.1 PVE_PORT=3860 node pve-platform/server.mjs
```

In a second terminal, start the H5 Vault proxy on port `8788` forwarding API & WebSocket traffic to `127.0.0.1:3860`:

```bash
node <h5-vault>/tools/h5_proxy_server.mjs \
  --port 8788 \
  --api-upstream http://127.0.0.1:3860
```

Key routing behavior on `http://127.0.0.1:8788`:

- **Handled locally by `h5_proxy_server.mjs`**: `/vault/*`, `/bridge/*`, `/api/h5-vault/*`, and H5 Vault static assets.
- **Proxied to `--api-upstream` (`127.0.0.1:3860`)**:
  - `/api/top8`, `/api/top8/*`
  - `/api/pve`, `/api/pve/*`
  - `/api/v2`, `/api/v2/*` (including `/api/v2/iq-health`)
  - `/api/public`, `/api/public/*` (including local fallback `/api/public/community-summary`)
  - `/api/models`, `/api/models/*`, `/api/fighters`, `/api/fighters/*`, `/api/health`
  - `/v1/challenge`, `/v1/submit` (local ephemeral Tier-2 dev flow, zero writes to `traces/*.jsonl`)
  - WebSocket upgrade: `/api/top8/core/byok/ws`
- **Loopback only**: `--api-upstream` accepts loopback hosts (`127.0.0.1`, `localhost`, `::1`) only.
- **Static security**: blocks `.mjs`, `.cjs`, `.sql`, `.db`, `.sqlite*`, `.env`, `.toml`, `.py`, `test_*`, dotfiles, and path traversal (`..`).

---

## 5. Verification Commands & Safety Invariants

```bash
# 1. Edge Worker unit & security tests (Zero-KV Proxy, vote cap, HMAC/replay/Tier-0, sybil median, soft fuse, privacy)
node --test edge-worker/tests/worker.test.mjs

# 2. PvE Gateway API tests
node --test pve-platform/test_pve_api.mjs

# 3. Top-8 unified integration tests
node --test top8/test_integration.mjs

# 4. Syntax checks
node --check edge-worker/src/worker.mjs
node --check pve-platform/server.mjs
node --check <h5-vault>/tools/h5_proxy_server.mjs

# 5. Live loopback smoke checks (when :3860 and :8788 are running)
curl -sf http://127.0.0.1:8788/api/health
curl -sf http://127.0.0.1:8788/api/public/community-summary
curl -sf http://127.0.0.1:8788/api/top8/health
```

Checklist before publishing or pinning:

- [ ] `edge-worker/wrangler.toml` has `0` `kv_namespaces` bindings and `0` secrets.
- [ ] `pages-deploy.yml` has `0` secret references and `0` writeback commits to `main`.
- [ ] Staged `_site/` passes the fail-closed privacy and forbidden-nickname scan.
- [ ] `js/ssot-bundle.js` (if generated) is `< 256000` bytes.
- [ ] Local Tier-2 dev submissions never touch official `traces/*.jsonl` or Tier-0 standings.
- [ ] Live personal credentials remain strictly on the local machine.
