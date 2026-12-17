-- ============================================================================
-- Story Architect — Book Series Grouping Migration
-- ============================================================================
-- Safe, additive migration on the dedicated `story_architect` schema.
-- Adds optional series grouping metadata to `story_architect.books`.
-- ============================================================================

ALTER TABLE story_architect.books
  ADD COLUMN IF NOT EXISTS series_name text NULL;

ALTER TABLE story_architect.books
  ADD COLUMN IF NOT EXISTS series_order numeric NULL;

CREATE INDEX IF NOT EXISTS idx_story_architect_books_series
  ON story_architect.books (lower(series_name), series_order);

GRANT ALL ON ALL TABLES IN SCHEMA story_architect TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA story_architect TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA story_architect TO anon, authenticated, service_role;
