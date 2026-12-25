# Study Hub Course JSON & Block Reference

Every course lives in `courses/data/<slug>.json` and is mounted by `courses/<slug>.html`.

## Top-Level Course Fields

| Field | Required | Description |
|---|---|---|
| `id` | Yes | Unique slug matching `registry.json` (`"math101-final"`). Used as the `localStorage` key. |
| `title` | Yes | Full display title. |
| `code` | No | Course code badge (`"MATH 101"`). |
| `badge` | No | Short topbar icon badge (`"40/40"`, `"101"`). |
| `term` | Yes | `"Fall"`, `"Spring"`, `"Summer"`, or `"Winter"`. |
| `year` | Yes | 4-digit integer (`2026`). |
| `createdAt` | Yes | ISO date `"YYYY-MM-DD"` used for newest-to-oldest sorting on the Hub. |
| `subtitle` | No | Exam scope / grading breakdown subtitle. |
| `features` | No | `{ math?: boolean, arabic?: boolean, timerMinutes?: number }`. |
| `parts` | No | Optional chapter groupings: `[{ id, label, accent }]`. |
| `overview` | No | Renders the **Overview** tab (blueprint hero, checklists, traps, formula sheets). |
| `chapters` | No | Renders the **Study Notes** tab (sidebar + sections + blocks). |
| `flashcards` | No | Renders the **Flashcards** tab (`[{ id, ch, part?, tag?, front, back, tip? }]`). |
| `mcqConfig` | No | `{ title?, subtitle?, pointsPerQuestion?, quickMockCount?, shuffleOptions? }`. |
| `mcqs` | No | Renders the **MCQ Practice** tab (`[{ id, ch, part?, tag?, q, options: [], ans: 0..n-1, exp }]`). |
| `exercises` | No | Solved worked exercises under Practice (`[{ ch, ref, title, steps: [] }]`). |
| `essayConfig` | No | `{ title?, subtitle?, mockCount?, tip? }`. |
| `essays` | No | Renders the **Scenarios & Essays** tab (`[{ id, ch, part?, type?, scenario?, prompt, points: [], rubric?: [] }]`). |
| `mockExams` | No | Renders the **Mock Final Exams** tab (`[{ id, title, totalMarks, mcqMarksEach, timerMinutes, mcqs, essays }]`). |
| `cram` | No | Renders the **Night-Before Cram** tab (`{ title?, subtitle?, cards: [{ title, fullSpan?, variant?, blocks }] }`). |

## Ready-to-Use Content Block Types (`core/blocks.js`)

| `type` | Fields | Best For |
|---|---|---|
| `text` | `{ type: "text", body, rtl? }` | Introductory prose or notes. |
| `callout` | `{ type: "callout", variant: "info"\|"formula"\|"success"\|"warn"\|"danger"\|"highlight"\|"teal", title?, body?, items?, rtl? }` | Definitions, formulas, key rules, professor notes. |
| `trap` | `{ type: "trap", title?, body }` | Highlighted exam traps and common mistakes. |
| `compare` | `{ type: "compare", columns?: 2\|3, cards: [{ title, accent?, body?, items? }] }` | Side-by-side contrasts (e.g. Verbal vs. Nonverbal). |
| `table` | `{ type: "table", headers: [], rows: [[]] }` | Structured matrices and multi-row comparisons. |
| `pills` | `{ type: "pills", title?, items: [] }` | Compact tag lists, acronyms, quick dimensions. |
| `formula-list` | `{ type: "formula-list", badge?, accent?, title, rows: [{ name, formula }] }` | Master formula cheat-sheet cards. |
| `example` | `{ type: "example", title, badge?, accent?, intro?, body?, steps?: [], blocks?: [], open? }` | Collapsible `<details>` worked examples and book solutions. |
| `flow` | `{ type: "flow", title?, steps: [{ title, body }] }` | Decision flowcharts and ordered processes. |
| `stat-grid` | `{ type: "stat-grid", items: [{ label, value, highlight? }] }` | Compact reference grids (e.g. Month days, score tiles). |
| `checklist` | `{ type: "checklist", title?, subtitle?, groups: [{ id, label, accent?, items: [{ id, text }] }] }` | Interactive topic mastery tracker (persisted automatically). |
| `grid` | `{ type: "grid", columns?: 2\|3, items: [...blocks] }` | Arranging any blocks in 2 or 3 responsive columns. |
| `widget` | `{ type: "widget", name }` | Mounting a custom JS widget registered in the course HTML file. |
| `html` | `{ type: "html", content }` | Escape hatch for migrated custom HTML diagrams only. |

**Accents:** `"a"` (blue), `"b"` (teal), `"c"` (amber), `"d"` (purple).
