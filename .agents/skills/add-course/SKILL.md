---
name: add-course
description: >-
  Creates or updates a Study Hub course from lecture slides, PDFs, notes, or
  textbook chapters using the shared Study Hub engine, ready-to-use content
  blocks, separate course HTML page, and registry manifest. Use whenever the
  user wants to add a new course, exam guide, or chapters to the Study Hub.
---

# Add or Update a Study Hub Course

Follow this repeatable workflow whenever the user gives you study materials (slides, PDFs, notes, past exams, syllabus) and asks for a study guide in this hub.

## Step 1: Gather Course Metadata

Confirm or extract:
- **Course Title & Code** (e.g., `Math 101 Final Exam Mastery`, `MATH 101`)
- **Term & Year** (`Fall` | `Spring` | `Summer` | `Winter` and 4-digit year, e.g., `Spring 2027`). If not stated, ask or infer clearly from the syllabus/current date and note it in your summary.
- **Slug / ID** (lowercase hyphenated, e.g., `phys102-midterm-2027`)
- **Exam format & excluded topics** (MCQs, essays, marks, timer, formulas, Arabic notes, excluded chapters)

## Step 2: Review the Ready-to-Use Schema

Read [schema.md](./references/schema.md) and [courses/data/_template.json](../../../courses/data/_template.json) before generating data so every block type and field matches `core/blocks.js` and `core/engine.js`.

Key decisions:
- Enable `"math": true` in `features` if the course uses LaTeX equations (`$...$` / `$$...$$`).
- Enable `"arabic": true` in `features` if the course includes Arabic notes (`rtl: true` on `callout` or `overview.hero.noteBox`).
- Include only the modes that fit the course (`overview`, `chapters`, `flashcards`, `mcqs`, `exercises`, `essays`, `mockExams`, `cram`). The engine automatically renders tabs only for populated modes.

## Step 3: Build High-Yield Study Content

Audit 100% of the user's attached materials and build `courses/data/<slug>.json`:
- **Study Notes (`chapters`)**: Organize into chapters and numbered sections using declarative blocks (`callout`, `trap`, `compare`, `table`, `pills`, `formula-list`, `example`, `flow`, `stat-grid`).
- **Exam Traps**: Explicitly highlight distinctions, textbook quirks, and common MCQ distractors with `trap` blocks.
- **Active Recall (`flashcards`)**: Short, sharp Q&A pairs with concise `tip` hints.
- **Practice Bank (`mcqs`)**: Exam-style 4-option MCQs with clear `exp` explanations. Set `shuffleOptions: true` in `mcqConfig` so options are deterministically shuffled at runtime.
- **Essays / Mock Exams**: Include full-mark model answers + point-by-point self-grading `rubric` items.
- **Night-Before Cram (`cram`)**: 1-page printable summary of top comparisons, acronyms, and formulas.
- **Custom Widget (only if needed)**: Put bespoke interactive tools (calculators, simulators) in `courses/widgets/<name>.js` and register them in the course HTML file.

## Step 4: Create the Separate Course HTML File

Create `courses/<slug>.html` copied from `courses/_template.html` pointing to `./data/<slug>.json` (using relative paths `../core/...` and `./data/...` only).

## Step 5: Register the Course in `courses/registry.json`

Add an entry to `courses/registry.json` with:
- `id`, `title`, `code`, `term`, `year`, `createdAt` (today's `YYYY-MM-DD` ISO date so it sorts to the top of the Hub!)
- `file`: `"./courses/<slug>.html"`
- `accent`: `"a"` | `"b"` | `"c"` | `"d"`
- `examLabel`, `subtitle`, `tags`, `modes`
- `counts`: `{ checklist?, chapters?, flashcards?, mcqs? }` (used by the Hub page to compute live readiness bars)

## Step 6: Validate the Hub

Run the validator script and fix any reported errors before replying:

```powershell
node .agents/skills/add-course/scripts/validate-hub.mjs
```
