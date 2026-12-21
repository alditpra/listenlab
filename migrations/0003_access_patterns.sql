-- Additive. Existing accounts, attempts, topics and recordings stay in place.
CREATE INDEX IF NOT EXISTS topics_order ON topics(pos);
CREATE INDEX IF NOT EXISTS attempts_topic_version ON attempts(topic_id,quiz_version DESC);
CREATE INDEX IF NOT EXISTS attempts_recent ON attempts(completed_at DESC);
CREATE INDEX IF NOT EXISTS users_recent ON users(created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS users_role_recent ON users(role,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS topics_accent ON topics(json_extract(body,'$.accent'));
CREATE INDEX IF NOT EXISTS topics_category ON topics(json_extract(body,'$.category'));
CREATE INDEX IF NOT EXISTS revisions_accent ON topics(json_extract(body,'$.revision.accent'));
CREATE INDEX IF NOT EXISTS revisions_category ON topics(json_extract(body,'$.revision.category'));
