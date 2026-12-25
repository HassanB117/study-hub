# Study Hub Workspace Rules

This workspace is a **hosted static Study Hub** (GitHub Pages / self-hosted compatible) with a shared engine in `core/` and one separate HTML page per course in `courses/`.

## Mandatory Rules

1. **Never create standalone one-off HTML study guides** with inline CSS or duplicated JavaScript engines.
2. **Every course gets two files + one registry entry**:
   - Thin HTML page: `courses/<slug>.html` (copied from `courses/_template.html`, ~15–25 lines).
   - Structured data file: `courses/data/<slug>.json` using ONLY the shared block types supported by `core/blocks.js`.
   - Registry entry in `courses/registry.json` with `id`, `title`, `code`, `term` (`Fall` | `Spring` | `Summer` | `Winter`), `year` (integer), `createdAt` (`YYYY-MM-DD`), `file`, `tags`, `modes`, and `counts`.
3. **Always use relative paths (`./` and `../`)** — never leading-slash `/core/...` paths — so the hub works identically on GitHub Pages subpaths and self-hosted root domains.
4. **Use ready-to-use declarative blocks** (`callout`, `trap`, `compare`, `table`, `pills`, `formula-list`, `example`, `flow`, `stat-grid`, `checklist`, `grid`, `text`) instead of raw HTML blocks unless migrating legacy custom diagrams.
5. **Only add a custom `widget`** (under `courses/widgets/<name>.js`) when the course genuinely needs an interactive tool (e.g., calculator, grapher, simulator).
6. **Always validate before finishing** by running:
   ```powershell
   node .agents/skills/add-course/scripts/validate-hub.mjs
   ```
7. **Use the `add-course` skill** (`.agents/skills/add-course/SKILL.md`) whenever the user provides slides, PDFs, notes, or topics to create or update a study course.
