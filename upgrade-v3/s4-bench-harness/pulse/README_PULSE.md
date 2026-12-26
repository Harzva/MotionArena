# MotionArena M4 Pulse Daemon (`weekly_monthly_pulse.mjs`)

Zero-dependency Node.js ESM automation for three governance checks:

1. **Weekly IQ Canary (`--mode weekly`)**: Evaluates official-only canary JSONL traces (`traces/*canary*.jsonl`) against the frozen `canary_suite.v1.json` version pin using rolling MAD (`1.4826`, floor `0.02`, watch `1.5`, drift `2.5`, min relative drop `8%`) and exact log-space upper-tail binomial testing (`alpha = 0.01`, `p0` clamped `[0.005, 0.25]`), mirroring `benchmark/iq_health_scorer.py`. Any BYOK, community, `verified_official: false`, or unverified-channel record is physically rejected before scoring. Infra exits (such as CLI non-zero exit or timeout) are classified as `WARN` (`INFRA_OR_WATCH`), never falsely escalated to `DRIFT`.
2. **Monthly OOD-5 Blind Rotation (`--mode monthly-ood`)**: Reads real catalog metadata read-only from `h5-games/INDEX.json`, `vault_catalog.json`, and `botstudio-games/INDEX.json`. Excludes all Core-6 IDs (including pending Slot #3 candidates), Tier-S flagship games, canary-pinned games, and the prior month's active OOD-5 selection. Uses SHA-256 `YYYY-MM` month seed for deterministic genre-diverse selection and strips titles & DOM identifiers into `ood_slot_1`..`ood_slot_5` with opaque SHA-256 commitments. Never mutates Core-6 historical ratings.
3. **30-Day Tier-B Hygiene (`--mode hygiene`)**: Evaluates all cataloged games in `--dry-run` mode with zero deletions. Protects Core-6, Tier-S, active OOD-5 (identities masked to prevent de-anonymizing the blind pool), and any game with `s_tier_promo_flags > 0`. When live 30-day play logs are absent, games remain honestly marked `engagement_source: "pending_telemetry"` rather than fabricating play counts or flagging deletions.

## CLI Usage

```bash
# Run all three checks in safe dry-run mode (default)
node weekly_monthly_pulse.mjs --mode all --dry-run

# Individual modes
node weekly_monthly_pulse.mjs --mode weekly --dry-run
node weekly_monthly_pulse.mjs --mode monthly-ood --month 2026-12 --dry-run
node weekly_monthly_pulse.mjs --mode hygiene --threshold 30 --dry-run

# Optional real 30-day telemetry input (JSON array or JSONL)
node weekly_monthly_pulse.mjs --mode hygiene --telemetry ./pulse/engagement_30d.jsonl --dry-run
```

## Outputs (`pulse/`)

- `pulse_report.json`: Consolidated weekly canary, monthly OOD-5 summary, and hygiene summary.
- `ood5_pool.json`: Desensitized monthly OOD-5 blind rotation pool (`ood_slot_1`..`ood_slot_5`).
- `hygiene_report.json`: Dry-run 30-day retention ledger and rule unit self-test.
- `launchd_template.plist.txt`: Schedule templates for Weekly Sunday `03:00` CST and Monthly 1st `04:00` CST (**not installed automatically**).

## Safety & Privacy Guarantees

- **Zero external npm deps**: Node.js stdlib only (`node:fs`, `node:path`, `node:crypto`, `node:url`).
- **Read-only production catalogs**: Never writes to `benchmark/`, `traces/`, `h5-games/`, `botstudio-games/`, or vault catalogs.
- **Fail-closed output scan**: Every emitted JSON file is checked before write to reject absolute home/volume paths, account names, API keys/tokens, and non-canonical model nicknames.
- **Dry-run default**: No games or files are ever deleted.
- **BYOK firewall**: Rejects any non-official observation tier, BYOK flag, or user-supplied key channel before scoring; includes an isolated 6-case firewall self-test in `pulse_report.json`.

## Manual Scheduling (Optional)

Split the two `<plist>` blocks from `launchd_template.plist.txt` into separate files in your macOS LaunchAgents directory, replace `__NODE_BIN__`, `__MOTIONARENA_ROOT__`, and `__LOG_DIR__`, then load them manually with `launchctl load`.
