import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HUB_ROOT = path.resolve(__dirname, "../../../..");
const REGISTRY_PATH = path.join(HUB_ROOT, "courses", "registry.json");

const VALID_TERMS = new Set(["Fall", "Spring", "Summer", "Winter"]);
const VALID_BLOCKS = new Set([
  "text",
  "callout",
  "trap",
  "compare",
  "table",
  "pills",
  "formula-list",
  "example",
  "flow",
  "stat-grid",
  "checklist",
  "grid",
  "widget",
  "html"
]);

const errors = [];
const fail = (msg) => errors.push(msg);

function validateBlocks(blocks, context) {
  if (!Array.isArray(blocks)) return;
  blocks.forEach((b, i) => {
    if (!b || typeof b !== "object") {
      fail(`${context}[${i}]: block must be an object`);
      return;
    }
    if (!VALID_BLOCKS.has(b.type)) {
      fail(`${context}[${i}]: unknown block type "${b.type}"`);
    }
    if (b.type === "grid" && Array.isArray(b.items)) {
      validateBlocks(b.items, `${context}[${i}].items`);
    }
    if (b.type === "example" && Array.isArray(b.blocks)) {
      validateBlocks(b.blocks, `${context}[${i}].blocks`);
    }
  });
}

if (!fs.existsSync(REGISTRY_PATH)) {
  console.error("Missing courses/registry.json");
  process.exit(1);
}

let registry;
try {
  registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));
} catch (err) {
  console.error("Invalid JSON in courses/registry.json:", err.message);
  process.exit(1);
}

const courses = Array.isArray(registry) ? registry : registry.courses;
if (!Array.isArray(courses)) {
  fail("courses/registry.json must contain a `courses` array.");
} else {
  const seenIds = new Set();

  for (const entry of courses) {
    const label = entry.id || "(missing id)";
    if (!entry.id) fail("Registry entry missing `id`.");
    if (seenIds.has(entry.id)) fail(`Duplicate course id "${entry.id}" in registry.json.`);
    seenIds.add(entry.id);

    if (!entry.title) fail(`[${label}] missing title`);
    if (!VALID_TERMS.has(entry.term)) fail(`[${label}] invalid term "${entry.term}" (expected Fall/Spring/Summer/Winter)`);
    if (!Number.isInteger(entry.year) || entry.year < 2000 || entry.year > 2100) {
      fail(`[${label}] invalid year "${entry.year}"`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.createdAt || "")) {
      fail(`[${label}] invalid createdAt "${entry.createdAt}" (expected YYYY-MM-DD)`);
    }
    if (!entry.file || entry.file.startsWith("/")) {
      fail(`[${label}] file must be a relative path (e.g. "./courses/slug.html"), got "${entry.file}"`);
    }

    const htmlPath = path.resolve(HUB_ROOT, entry.file);
    if (!fs.existsSync(htmlPath)) {
      fail(`[${label}] HTML file not found: ${entry.file}`);
      continue;
    }

    const htmlSrc = fs.readFileSync(htmlPath, "utf8");
    const match = htmlSrc.match(/mountCourse\(\s*["']([^"']+)["']/);
    if (!match) {
      fail(`[${label}] ${entry.file} does not call mountCourse("./data/...")`);
      continue;
    }
    if (match[1].startsWith("/")) {
      fail(`[${label}] ${entry.file} uses a root-relative data path "${match[1]}"; use "./data/..." instead`);
    }

    const dataPath = path.resolve(path.dirname(htmlPath), match[1]);
    if (!fs.existsSync(dataPath)) {
      fail(`[${label}] course data file not found: ${dataPath}`);
      continue;
    }

    let data;
    try {
      data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
    } catch (err) {
      fail(`[${label}] invalid JSON in ${match[1]}: ${err.message}`);
      continue;
    }

    if (data.id !== entry.id) {
      fail(`[${label}] data id "${data.id}" does not match registry id "${entry.id}"`);
    }

    // Validate blocks in overview, chapters, cram
    if (data.overview?.blocks) validateBlocks(data.overview.blocks, `${label}.overview.blocks`);
    (data.overview?.sections || []).forEach((s, idx) =>
      validateBlocks(s.blocks, `${label}.overview.sections[${idx}].blocks`)
    );
    (data.chapters || []).forEach((ch) => {
      (ch.sections || []).forEach((s, idx) =>
        validateBlocks(s.blocks, `${label}.${ch.id}.sections[${idx}].blocks`)
      );
      if (ch.blocks) validateBlocks(ch.blocks, `${label}.${ch.id}.blocks`);
    });
    if (Array.isArray(data.cram?.cards)) {
      data.cram.cards.forEach((c, idx) => validateBlocks(c.blocks, `${label}.cram.cards[${idx}].blocks`));
    }

    // Validate MCQs
    const checkMcqs = (arr, scope) => {
      (arr || []).forEach((q, idx) => {
        const opts = q.options || q.opts;
        if (!Array.isArray(opts) || opts.length < 2) {
          fail(`${scope}[${idx}] must have at least 2 options`);
        } else if (!Number.isInteger(q.ans) || q.ans < 0 || q.ans >= opts.length) {
          fail(`${scope}[${idx}] has out-of-range ans index ${q.ans}`);
        }
      });
    };
    checkMcqs(data.mcqs, `${label}.mcqs`);
    (data.mockExams || []).forEach((ex) => checkMcqs(ex.mcqs, `${label}.mockExams.${ex.id}.mcqs`));
  }
}

if (errors.length) {
  console.error(`Validation FAILED with ${errors.length} error(s):`);
  errors.forEach((e) => console.error("  - " + e));
  process.exit(1);
}

console.log(`✅ Study Hub validation passed (${courses.length} course(s) checked, 0 errors).`);
