-- ============================================================================
-- Story Architect — Isolated Supabase Postgres Schema & Storage Setup
-- ============================================================================
-- Safe to run on a shared Supabase project. All application tables live inside
-- the dedicated `story_architect` schema so existing tables in `public` (or
-- other schemas) are never touched.
--
-- IMPORTANT POST-STEP IN SUPABASE DASHBOARD:
-- After running this SQL script in the Supabase SQL Editor, go to:
--   Project Settings -> API (Data API) -> Exposed schemas
-- and add `story_architect` to the exposed schemas list, then click Save.
-- ============================================================================

-- 1. Create dedicated schema
CREATE SCHEMA IF NOT EXISTS story_architect;

-- 2. Grant schema usage permissions
GRANT USAGE ON SCHEMA story_architect TO anon, authenticated, service_role;

-- 3. Core Tables
CREATE TABLE IF NOT EXISTS story_architect.books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  author text,
  series_name text NULL,
  series_order numeric NULL,
  mode text NOT NULL DEFAULT 'archive' CHECK (mode IN ('archive', 'workshop')),
  parent_book_id uuid NULL REFERENCES story_architect.books(id) ON DELETE SET NULL,
  fork_chapter_number integer NULL,
  rolling_state jsonb NOT NULL DEFAULT '{
    "seenCharacters": [],
    "runningThemes": [],
    "establishedLocations": [],
    "establishedItems": [],
    "subplotColumns": ["Main Plot"]
  }'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS story_architect.chapters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES story_architect.books(id) ON DELETE CASCADE,
  chapter_number int NOT NULL,
  title text NOT NULL,
  raw_text text NOT NULL,
  analysis_json jsonb,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS story_architect.entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES story_architect.books(id) ON DELETE CASCADE,
  first_chapter_number int NOT NULL,
  entity_type text NOT NULL,
  name text NOT NULL,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  visual_prompt text,
  image_url text,
  is_custom_image boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS story_architect.plot_grid_cells (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES story_architect.books(id) ON DELETE CASCADE,
  chapter_number int NOT NULL,
  plot_column_name text NOT NULL,
  is_main_plot boolean NOT NULL DEFAULT false,
  summary text NOT NULL
);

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

-- 4. Indexes & Uniqueness Constraints
CREATE INDEX IF NOT EXISTS idx_story_architect_books_parent
  ON story_architect.books (parent_book_id);

CREATE INDEX IF NOT EXISTS idx_story_architect_books_series
  ON story_architect.books (lower(series_name), series_order);

CREATE UNIQUE INDEX IF NOT EXISTS idx_story_architect_chapters_book_num
  ON story_architect.chapters (book_id, chapter_number);

CREATE INDEX IF NOT EXISTS idx_story_architect_chapters_book_status
  ON story_architect.chapters (book_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_story_architect_entities_canonical
  ON story_architect.entities (book_id, entity_type, lower(name));

CREATE INDEX IF NOT EXISTS idx_story_architect_entities_book_type
  ON story_architect.entities (book_id, entity_type, first_chapter_number);

CREATE UNIQUE INDEX IF NOT EXISTS idx_story_architect_plot_grid_unique
  ON story_architect.plot_grid_cells (book_id, chapter_number, plot_column_name);

CREATE INDEX IF NOT EXISTS idx_story_architect_plot_grid_book
  ON story_architect.plot_grid_cells (book_id, chapter_number);

CREATE INDEX IF NOT EXISTS idx_story_architect_workshop_notes_book
  ON story_architect.workshop_notes (book_id, chapter_id, created_at DESC);

-- 5. Table, Sequence & Routine Grants + Default Privileges
GRANT ALL ON ALL TABLES IN SCHEMA story_architect TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA story_architect TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA story_architect TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA story_architect
  GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA story_architect
  GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA story_architect
  GRANT ALL ON ROUTINES TO anon, authenticated, service_role;

-- 6. Storage Bucket Provisioning (`story-assets`)
-- Creates a public bucket for WebP-compressed artwork if it does not exist yet.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'story-assets',
  'story-assets',
  true,
  10485760,
  ARRAY['image/webp', 'image/png', 'image/jpeg']
)
ON CONFLICT (id) DO UPDATE
SET public = true;

-- Public read access for artwork stored in `story-assets`
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Public read access for story-assets'
  ) THEN
    CREATE POLICY "Public read access for story-assets"
      ON storage.objects
      FOR SELECT
      USING (bucket_id = 'story-assets');
  END IF;
END
$$;
