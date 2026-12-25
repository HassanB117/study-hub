/* ==========================================================================
   Study Hub — Pluggable Progress & Preferences Storage Adapter
   Default: localStorage (works on GitHub Pages & any static host).
   To enable cross-device sync when self-hosting later, replace the
   localStorage reads/writes inside these exported functions with fetch() calls.
   ========================================================================== */

const PREFIX = "studyhub:v1:";
const THEME_KEY = `${PREFIX}theme`;
const COURSE_PREFIX = `${PREFIX}course:`;

export function defaultCourseProgress() {
  return {
    masteredChapters: [],
    checked: {},       // overview/checklist item IDs -> boolean
    fcKnown: [],
    fcReview: [],
    drills: {},        // mcq id -> chosen original option index
    missedMcqs: [],
    essayChecks: {},   // `${essayId}_${pointIdx}` -> boolean
    exams: {}          // examId -> { mcq: {}, submitted: false, rubric: {} }
  };
}

export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // ignore storage errors
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function setTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // ignore storage errors
  }
  return next;
}

export function applySavedTheme() {
  return setTheme(getTheme());
}

export function getCourseProgress(courseId) {
  try {
    const raw = localStorage.getItem(`${COURSE_PREFIX}${courseId}`);
    if (!raw) return defaultCourseProgress();
    const parsed = JSON.parse(raw);
    return {
      ...defaultCourseProgress(),
      ...parsed,
      checked: { ...(parsed.checked || {}) },
      drills: { ...(parsed.drills || {}) },
      essayChecks: { ...(parsed.essayChecks || {}) },
      exams: { ...(parsed.exams || {}) }
    };
  } catch {
    return defaultCourseProgress();
  }
}

export function saveCourseProgress(courseId, progress) {
  try {
    localStorage.setItem(`${COURSE_PREFIX}${courseId}`, JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
}

export function resetCourseProgress(courseId) {
  const fresh = defaultCourseProgress();
  saveCourseProgress(courseId, fresh);
  return fresh;
}

/**
 * Compute a 0–100 readiness score & human label for either a full course
 * object or a registry entry (using stored summary counts).
 */
export function computeReadiness(courseId, counts = {}) {
  const p = getCourseProgress(courseId);
  const checklistTotal = counts.checklist || 0;
  const chaptersTotal = counts.chapters || 0;
  const flashcardsTotal = counts.flashcards || 0;
  const mcqsTotal = counts.mcqs || 0;

  // Prefer checklist if the course defines one, otherwise combine chapters + flashcards + drills
  const parts = [];
  if (checklistTotal > 0) {
    const done = Object.values(p.checked || {}).filter(Boolean).length;
    parts.push({ done: Math.min(done, checklistTotal), total: checklistTotal, label: `${done}/${checklistTotal} Topics` });
  }
  if (chaptersTotal > 0) {
    const done = (p.masteredChapters || []).length;
    parts.push({ done: Math.min(done, chaptersTotal), total: chaptersTotal, label: `${done}/${chaptersTotal} Ch` });
  }
  if (flashcardsTotal > 0) {
    const done = (p.fcKnown || []).length;
    parts.push({ done: Math.min(done, flashcardsTotal), total: flashcardsTotal, label: `${done}/${flashcardsTotal} Cards` });
  }
  if (mcqsTotal > 0 && parts.length === 0) {
    const done = Object.keys(p.drills || {}).length;
    parts.push({ done: Math.min(done, mcqsTotal), total: mcqsTotal, label: `${done}/${mcqsTotal} MCQs` });
  }

  if (parts.length === 0) {
    return { percent: 0, label: "Not started", started: false };
  }

  const percent = Math.round(
    (parts.reduce((sum, x) => sum + x.done / Math.max(1, x.total), 0) / parts.length) * 100
  );
  const summaryLabel = parts.slice(0, 2).map((x) => x.label).join(" · ");
  const started =
    parts.some((x) => x.done > 0) ||
    Object.keys(p.drills || {}).length > 0 ||
    Object.values(p.essayChecks || {}).some(Boolean) ||
    Object.keys(p.exams || {}).length > 0;

  return { percent, label: summaryLabel, started };
}

const WB_PREFIX = `${PREFIX}wb:data:`;

/**
 * Export all Study Hub progress & whiteboard scratchpads across all courses.
 * Note: Local AI credentials (studyhub:v1:ai:*) are intentionally excluded so
 * progress backup files never contain private API keys.
 */
export function exportAllProgress() {
  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    theme: getTheme(),
    courses: {},
    whiteboards: {}
  };
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (key.startsWith(COURSE_PREFIX)) {
        const courseId = key.slice(COURSE_PREFIX.length);
        data.courses[courseId] = JSON.parse(localStorage.getItem(key) || "{}");
      } else if (key.startsWith(WB_PREFIX)) {
        const scopeId = key.slice(WB_PREFIX.length);
        data.whiteboards[scopeId] = JSON.parse(localStorage.getItem(key) || "{}");
      }
    }
  } catch {
    // ignore
  }
  return data;
}

/**
 * Import a previously exported progress & whiteboard JSON object.
 */
export function importAllProgress(payload) {
  if (!payload || typeof payload !== "object" || !payload.courses) {
    throw new Error("Invalid Study Hub backup file.");
  }
  if (payload.theme === "dark" || payload.theme === "light") {
    setTheme(payload.theme);
  }
  let count = 0;
  for (const [courseId, prog] of Object.entries(payload.courses)) {
    if (prog && typeof prog === "object") {
      saveCourseProgress(courseId, { ...defaultCourseProgress(), ...prog });
      count++;
    }
  }
  if (payload.whiteboards && typeof payload.whiteboards === "object") {
    for (const [scopeId, wb] of Object.entries(payload.whiteboards)) {
      if (wb && typeof wb === "object") {
        try {
          localStorage.setItem(`${WB_PREFIX}${scopeId}`, JSON.stringify(wb));
        } catch {
          // ignore
        }
      }
    }
  }
  return count;
}

export function triggerProgressDownload(filename = "study-hub-progress.json") {
  const blob = new Blob([JSON.stringify(exportAllProgress(), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
