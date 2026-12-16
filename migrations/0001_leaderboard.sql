CREATE TABLE leaderboard_scores (
  id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL CHECK (game_slug = 'signal-drift'),
  player_name TEXT NOT NULL CHECK (length(player_name) BETWEEN 2 AND 16),
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 1000000),
  wave INTEGER NOT NULL CHECK (wave BETWEEN 1 AND 100),
  created_at INTEGER NOT NULL
);

CREATE INDEX leaderboard_rank ON leaderboard_scores (game_slug, score DESC, created_at ASC, id ASC);

CREATE TABLE leaderboard_limits (
  client_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  request_id TEXT NOT NULL
);

CREATE INDEX leaderboard_limit_expiry ON leaderboard_limits (window_start);
