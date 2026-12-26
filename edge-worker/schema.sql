-- MotionArena Edge Worker — Zero-KV Pure Cloudflare D1 Schema
-- Compatible with both Cloudflare D1 and Node.js node:sqlite DatabaseSync.
-- Hard invariants:
--   1. Zero KV bindings / zero KV writes.
--   2. L0 audience votes capped atomically at <= 20 per subnet_hash per utc_day.
--   3. Tier-2 community runs stored strictly isolated from Tier-0 official leaderboards.
--   4. Nonce UNIQUE enforces single-use replay protection with zero extra D1 writes.
--   5. Raw client IP addresses are NEVER stored; only SHA-256 hashes of /24 or /64 prefixes.

CREATE TABLE IF NOT EXISTS l0_votes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  utc_day TEXT NOT NULL,
  subnet_hash TEXT NOT NULL,
  vote_seq INTEGER NOT NULL CHECK (vote_seq >= 1 AND vote_seq <= 20),
  match_id TEXT NOT NULL,
  choice TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (utc_day, subnet_hash, vote_seq)
);

CREATE INDEX IF NOT EXISTS idx_l0_votes_day_subnet
  ON l0_votes (utc_day, subnet_hash);

CREATE INDEX IF NOT EXISTS idx_l0_votes_match
  ON l0_votes (match_id);

CREATE TABLE IF NOT EXISTS tier2_community_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nonce TEXT NOT NULL UNIQUE,
  game_id TEXT NOT NULL,
  rule_semver TEXT NOT NULL,
  model_id TEXT NOT NULL,
  score REAL NOT NULL,
  latency_ms REAL NOT NULL DEFAULT 0,
  action_tape_json TEXT NOT NULL,
  subnet_hash TEXT NOT NULL,
  asn_hash TEXT NOT NULL DEFAULT '',
  utc_day TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tier2_runs_day_game_model
  ON tier2_community_runs (utc_day, game_id, model_id);

CREATE INDEX IF NOT EXISTS idx_tier2_runs_game_model
  ON tier2_community_runs (game_id, model_id);

CREATE INDEX IF NOT EXISTS idx_tier2_runs_subnet
  ON tier2_community_runs (subnet_hash);

CREATE INDEX IF NOT EXISTS idx_tier2_runs_asn
  ON tier2_community_runs (asn_hash);

CREATE TABLE IF NOT EXISTS daily_quota_counters (
  utc_day TEXT PRIMARY KEY,
  d1_writes INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
