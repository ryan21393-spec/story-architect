-- ============================================================================
-- Story Architect — Workshop Mode, What-If Forking & Workshop Notes Migration
-- ============================================================================
-- Safe, additive migration on the dedicated `story_architect` schema.
-- Preserves all existing canonical books, chapters, entities, and plot_grid_cells.
-- ============================================================================

-- 1. Extend story_architect.books with mode and branching metadata
ALTER TABLE story_architect.books
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'archive';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'books_mode_check'
      AND conrelid = 'story_architect.books'::regclass
  ) THEN
    ALTER TABLE story_architect.books
      ADD CONSTRAINT books_mode_check CHECK (mode IN ('archive', 'workshop'));
  END IF;
END
$$;

ALTER TABLE story_architect.books
  ADD COLUMN IF NOT EXISTS parent_book_id uuid NULL REFERENCES story_architect.books(id) ON DELETE SET NULL;

ALTER TABLE story_architect.books
  ADD COLUMN IF NOT EXISTS fork_chapter_number integer NULL;

CREATE INDEX IF NOT EXISTS idx_story_architect_books_parent
  ON story_architect.books (parent_book_id);

-- 2. Dedicated workshop_notes table (isolated from canonical analysis & entities)
CREATE TABLE IF NOT EXISTS story_architect.workshop_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES story_architect.books(id) ON DELETE CASCADE,
  chapter_id uuid NULL REFERENCES story_architect.chapters(id) ON DELETE SET NULL,
  persona text NOT NULL CHECK (persona IN ('olivia', 'chuck')),
  action_type text NOT NULL CHECK (action_type IN ('outline', 'draft_intake', 'heavy_editing', 'what_if_branch')),
  title text NOT NULL,
  input_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  output_markdown text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_story_architect_workshop_notes_book
  ON story_architect.workshop_notes (book_id, chapter_id, created_at DESC);

-- 3. Ensure PostgREST roles have full access to new table & columns
GRANT ALL ON ALL TABLES IN SCHEMA story_architect TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA story_architect TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA story_architect TO anon, authenticated, service_role;
