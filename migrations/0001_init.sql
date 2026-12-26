CREATE TABLE IF NOT EXISTS download_codes (
  art_id INTEGER NOT NULL,
  code_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (art_id, code_hash)
) ;

CREATE TABLE IF NOT EXISTS entitlements (
  art_id INTEGER NOT NULL,
  subject TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  expires_at INTEGER,
  PRIMARY KEY (art_id, subject)
) ;

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
) ;

CREATE TABLE IF NOT EXISTS checkout_events (
  event_id TEXT PRIMARY KEY,
  received_at INTEGER NOT NULL
) ;
