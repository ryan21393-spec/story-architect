# Story Architect

**Story Architect** is a full-stack **Node.js + Express + React (Vite)** literary analysis workbench designed for GitHub and **Render Web Service** hosting. Upload or paste any novel or story, split and review chapters client-side, run sequential chapter-by-chapter Gemini analysis with a persistent **Rolling Story State**, generate or upload custom WebP-compressed artwork stored in Supabase Storage, and explore your story through an interactive **Entity Encyclopedia** and **Plot Grid**.

---

## Features

- **Isolated Supabase Schema (`story_architect`)**: Safely shares an existing Supabase project without touching `public` tables.
- **4 Client-Side Ingestion Formats**:
  - Pasted raw text
  - PDF (`.pdf`) via `pdfjs-dist`
  - E-book & DRM-free Kindle formats (`.epub`, `.mobi`, `.azw3`) via `epubjs` and `@lingo-reader/mobi-parser` *(Kindle files must be DRM-free)*
  - Microsoft Word (`.docx`) via `mammoth`
- **Editable Chapter Review Modal**: Auto-detects chapter boundaries and lets you rename, merge, split at cursor, or delete front/back matter before saving to Supabase.
- **Sequential AI Analysis (`/api/analyze-chapter`)**: Powered by `@google/genai` Structured Outputs (`responseSchema`), processing one chapter per HTTP call with live progress tracking and an evolving **Rolling Story State** (`seenCharacters`, `runningThemes`, `establishedLocations`, `establishedItems`, `subplotColumns`).
- **Visual Cards & WebP Storage Pipeline**:
  - Generate artwork via Gemini (`/api/generate-image`) or upload custom PNG/JPG/WebP artwork (`/api/upload-image`) for Characters, Settings, Plot Scenes, Important Locations, and Important Items.
  - All images are resized to max width `1024px` and compressed to `WebP` (80% quality) via `sharp` before uploading to Supabase Storage (`story-assets`).
  - Canonical portraits for characters, locations, and items are automatically reused across subsequent chapters unless replaced.
- **Interactive Plot Grid & Export**: Cross-chapter matrix (`Main Plot` + `Running Subplots`) with cell detail inspector, chapter jump links, and one-click **CSV** & **Markdown** export.
- **Responsive Editorial UI**: Collapsible sidebar and mobile drawer built for both desktop and mobile reading.

---

## Environment Variables

Copy `.env.example` to `.env` for local development and configure the same variables in your Render Web Service environment settings:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3001` | Port bound by Express (automatically provided by Render). |
| `GEMINI_API_KEY` | Yes | — | Google Gemini API key used by `@google/genai` on the backend. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Gemini model used for structured chapter analysis (`GEMINI_TEXT_MODEL` also supported). |
| `GEMINI_IMAGE_MODEL` | No | `gemini-3.1-flash-lite-image` | Current Gemini (or Imagen) model used for visual card artwork generation. |
| `SUPABASE_URL` | Yes | — | Your Supabase project URL (`https://<ref>.supabase.co`). |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | — | Supabase Service Role key (used **strictly** on the Express backend). |
| `SUPABASE_BUCKET_NAME` | No | `story-assets` | Public Supabase Storage bucket for compressed `.webp` artwork. |
| `SUPABASE_SCHEMA` | No | `story_architect` | Isolated Postgres schema name for Story Architect tables. |

---

## Supabase Setup (Shared Project Friendly)

1. Open your Supabase project's **SQL Editor**.
2. Paste and run the entire [`supabase/schema.sql`](./supabase/schema.sql) script. This creates:
   - Schema `story_architect` and role grants (`anon`, `authenticated`, `service_role`)
   - Tables: `books`, `chapters`, `entities`, `plot_grid_cells`
   - Public storage bucket `story-assets` and its public read policy
3. **Expose the Custom Schema in PostgREST**:
   - In the Supabase Dashboard, navigate to **Project Settings → API (Data API) → Exposed schemas**.
   - Add `story_architect` to the list of exposed schemas and click **Save**.

---

## Local Development

```bash
# 1. Install backend dependencies
npm install

# 2. Install frontend dependencies
npm run install:client

# 3. Configure environment variables
cp .env.example .env
# Edit .env with your GEMINI_API_KEY, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY

# 4. Run Express API + Vite dev server concurrently
npm run dev
```

To test the production bundle locally:

```bash
npm run build
npm start
```

Run automated tests:

```bash
npm test
```

---

## Deploying to Render Web Service

1. Push this repository to GitHub.
2. In Render, create a **New Web Service** connected to your GitHub repository (or deploy directly using [`render.yaml`](./render.yaml)).
3. Configure:
   - **Runtime**: `Node`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
4. Add the environment variables from `.env.example` (`GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET_NAME=story-assets`, `SUPABASE_SCHEMA=story_architect`).
5. Deploy! Express automatically binds to `process.env.PORT` and serves the built React app from `client/dist`.
