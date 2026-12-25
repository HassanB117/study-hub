# Study Hub

A zero-build, static **Study Hub** powered by one shared interactive engine (`core/`) and one separate HTML page per course (`courses/`). Works identically on **GitHub Pages** and **self-hosted** static servers (Nginx, Caddy, Docker, Cloudflare Pages).

## Features

- **Course Library Dashboard (`index.html`)**: Lists all courses **newest to oldest** with **Term & Year** badges, term filter pills, search, live readiness bars, and JSON Backup/Restore.
- **Separate Course Pages (`courses/<slug>.html`)**: Thin ~18-line HTML shells linking to the shared engine and each course's JSON data.
- **Ready-to-Use Content Objects (`core/blocks.js`)**: `callout`, `trap`, `compare`, `table`, `pills`, `formula-list`, `example`, `flow`, `stat-grid`, `checklist`, `grid`, and custom `widget` slots.
- **Automatic Study Modes**: Overview & Blueprint, Study Notes, 3D Flashcards, MCQ Practice & Quick Mock, Solved Exercises, Scenarios & Self-Graded Rubrics, Full Timed Mock Exams, and Printable 1-Page Cram Sheet.
- **Docked Side Whiteboard (`core/whiteboard.js`)**: Toggle from the header (`✏️ Board`) on any page to dock a resizable vector whiteboard on the right while smoothly shifting the page left — with Pen, Highlighter, Shapes, Arrows, Text, Stroke Eraser, Pan/Zoom, Dot/Grid/Ruled/Blank paper, multi-page scratchpads auto-saved per course, Dark/Light auto-ink, Undo/Redo, and PNG export.
- **Docked AI Study Tutor (`core/tutor.js`)**: Toggle from the header (`✨ AI Tutor` or `Ctrl+Shift+A`) on any page to open a resizable Gemini-powered tutor (defaulting to `gemini-helium` with fallback to `gemini-3.5-flash-lite`) — automatically grounded in the active course's notes, formulas, exam exclusions, and missed MCQs, with 4 study modes (`Tutor`, `Hints`, `Quiz Me`, `Grade Me`), KaTeX math rendering, highlight-to-ask notes, and 1-click Whiteboard snapshot checking. Uses a local-only API key saved once in your browser's `localStorage` (never committed to GitHub or included in progress backups).
- **Lazy Math & Arabic Support**: Automatically loads KaTeX when `features.math` is `true` and Cairo font when `features.arabic` is `true`.
- **AI-Ready Workflow**: Includes `AGENTS.md` and `.agents/skills/add-course/SKILL.md` so any future AI session adds new courses consistently.

## Preview Locally

Because ES modules and `fetch()` require HTTP (not `file://`), run any static server inside `study-hub/`:

```powershell
# Using Python
python -m http.server 8080

# Or using Node
npx serve .
```

Then open `http://localhost:8080/`.

## Hosting

### Option A: GitHub Pages
1. Push this folder to a GitHub repository.
2. Go to **Settings → Pages → Deploy from a branch** (`main`, `/ (root)`).
3. All links use relative paths (`./` and `../`), so it works out of the box at `https://<user>.github.io/<repo>/`.

### Option B: Self-Hosted (Private)
Serve this folder directly with **Caddy**, **Nginx**, or a lightweight Docker container (`nginx:alpine`), optionally behind **Tailscale** or **Cloudflare Access** to keep your study notes private while accessible from all devices.

## Adding a New Course with AI

1. Open `study-hub/` as your active workspace in Antigravity.
2. Attach your lecture slides, PDFs, or notes and say:
   > *"Add [Course Name] ([Course Code]), [Term] [Year] using these materials."*
3. The AI will follow `.agents/skills/add-course/SKILL.md` to create `courses/<slug>.html`, `courses/data/<slug>.json`, update `courses/registry.json`, and run the validator.
