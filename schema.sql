CREATE TABLE IF NOT EXISTS images (
  id TEXT PRIMARY KEY, file TEXT NOT NULL, category TEXT, tier TEXT,
  defects TEXT DEFAULT '[]', alt TEXT, status TEXT DEFAULT 'pooled',
  season INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS votes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, image_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL, vote TEXT NOT NULL, mode TEXT,
  day TEXT, created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(visitor_id, image_id));
CREATE TABLE IF NOT EXISTS tokens (
  token TEXT PRIMARY KEY, visitor_id TEXT NOT NULL, image_id TEXT NOT NULL,
  used INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS daily_sets (
  day TEXT PRIMARY KEY, image_ids TEXT NOT NULL, theme TEXT);
CREATE TABLE IF NOT EXISTS boards_cache (
  key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER);
CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS idx_votes_image ON votes(image_id);
CREATE INDEX IF NOT EXISTS idx_votes_visitor ON votes(visitor_id);
