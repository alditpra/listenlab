-- Katalog dan riwayat dipisahkan agar perubahan materi tidak menghapus nilai lama.
CREATE TABLE catalog (
  id INTEGER PRIMARY KEY CHECK (id=1),
  revision INTEGER NOT NULL CONSTRAINT stale_catalog CHECK (revision > 0)
);
INSERT INTO catalog VALUES(1,1);

CREATE TABLE accents (id TEXT PRIMARY KEY, pos INTEGER NOT NULL, body TEXT NOT NULL CHECK(json_valid(body)));
CREATE TABLE categories (id TEXT PRIMARY KEY, pos INTEGER NOT NULL, body TEXT NOT NULL CHECK(json_valid(body)));
CREATE TABLE recordings (
  id TEXT PRIMARY KEY, object_key TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE topics (
  id TEXT PRIMARY KEY, pos INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('published','draft')),
  version INTEGER NOT NULL CHECK(version > 0),
  audio_id TEXT REFERENCES recordings(id),
  revision_audio_id TEXT REFERENCES recordings(id),
  body TEXT NOT NULL CHECK(json_valid(body))
);
CREATE INDEX topics_published ON topics(status,pos);
CREATE INDEX topics_recording ON topics(audio_id);
CREATE INDEX topics_revision_audio ON topics(revision_audio_id);
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role TEXT NOT NULL DEFAULT 'learner' CHECK(role IN ('learner','admin')),
  credential TEXT NOT NULL, created_at TEXT NOT NULL,
  reset_epoch INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE TABLE attempts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, topic_id TEXT NOT NULL, topic_title TEXT NOT NULL, accent TEXT NOT NULL,
  quiz_version INTEGER NOT NULL, score INTEGER NOT NULL, total INTEGER NOT NULL,
  speed REAL NOT NULL, completed_at TEXT NOT NULL,
  PRIMARY KEY(user_id,id)
);
CREATE INDEX attempts_progress ON attempts(user_id,topic_id,quiz_version,completed_at DESC);
CREATE INDEX attempts_history ON attempts(user_id,completed_at DESC);
CREATE TABLE auth_limits (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX auth_expiry ON auth_limits(expires);

