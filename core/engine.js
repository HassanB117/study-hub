/* ==========================================================================
   Study Hub — Course Shell Engine
   Usage from any separate course HTML file (e.g. courses/math101-final.html):
     import { mountCourse } from "../core/engine.js";
     mountCourse("./data/math101-final.json", { widgets: { ... } });
   ========================================================================== */

import {
  applySavedTheme,
  getTheme,
  setTheme,
  getCourseProgress,
  saveCourseProgress,
  resetCourseProgress,
  computeReadiness
} from "./storage.js";
import { ensureMathSupport, ensureArabicFont, renderMath } from "./math.js";
import { extractBlocksText } from "./blocks.js";
import { initOverviewMode } from "./modes/overview.js";
import { initNotesMode } from "./modes/notes.js";
import { initFlashcardsMode } from "./modes/flashcards.js";
import { initMcqMode } from "./modes/mcq.js";
import { initEssaysMode } from "./modes/essays.js";
import { initExamsMode } from "./modes/exams.js";
import { initCramMode } from "./modes/cram.js";
import { initWhiteboard } from "./whiteboard.js";
import { initTutor } from "./tutor.js";

function showToast(msg) {
  let el = document.querySelector(".sh-toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "sh-toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), 2800);
}

function countCourseItems(course) {
  let checklist = 0;
  const walkBlocks = (blocks = []) => {
    blocks.forEach((b) => {
      if (!b) return;
      if (b.type === "checklist") {
        (b.groups || []).forEach((g) => (checklist += (g.items || []).length));
      }
      if (b.items && b.type === "grid") walkBlocks(b.items);
      if (b.blocks) walkBlocks(b.blocks);
    });
  };
  if (course.overview?.blocks) walkBlocks(course.overview.blocks);
  (course.overview?.sections || []).forEach((s) => walkBlocks(s.blocks || []));

  return {
    checklist,
    chapters: (course.chapters || []).length,
    flashcards: (course.flashcards || []).length,
    mcqs: (course.mcqs || []).length
  };
}

function buildSearchIndex(course, ctx) {
  const items = [];
  const strip = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

  (course.chapters || []).forEach((ch) => {
    (ch.sections || []).forEach((sec) => {
      const textBody = sec.blocks ? extractBlocksText(sec.blocks) : strip(sec.html);
      items.push({
        type: "Study Notes",
        title: strip(sec.title || ch.title),
        meta: `${ch.number !== undefined ? `Ch.${ch.number} · ` : ""}${ch.shortTitle || ch.title}`,
        text: `${ch.title} ${sec.title || ""} ${textBody}`.toLowerCase(),
        action: () => {
          ctx.modes.notes?.openChapter?.(ch.id);
          ctx.switchMode("notes");
        }
      });
    });
  });

  (course.flashcards || []).forEach((fc) => {
    items.push({
      type: "Flashcard",
      title: strip(fc.front),
      meta: `${fc.ch || "Card"}${fc.tag ? ` · ${fc.tag}` : ""}`,
      text: `${strip(fc.front)} ${strip(fc.back)} ${strip(fc.tip)}`.toLowerCase(),
      action: () => {
        ctx.modes.flashcards?.openCardById?.(fc.id);
        ctx.switchMode("flashcards");
      }
    });
  });

  (course.mcqs || []).forEach((q) => {
    items.push({
      type: "MCQ",
      title: strip(q.q),
      meta: `${q.ch || "Practice"}${q.tag ? ` · ${q.tag}` : ""}`,
      text: `${strip(q.q)} ${(q.options || []).map(strip).join(" ")} ${strip(q.exp)}`.toLowerCase(),
      action: () => {
        ctx.switchMode("mcq");
        ctx.modes.mcq?.scrollToQuestion?.(q.id);
      }
    });
  });

  (course.exercises || []).forEach((ex) => {
    items.push({
      type: "Exercise",
      title: strip(ex.title),
      meta: ex.ref || ex.ch || "Solved Exercise",
      text: `${strip(ex.title)} ${strip(ex.ref)} ${(ex.steps || []).map(strip).join(" ")}`.toLowerCase(),
      action: () => ctx.switchMode("mcq")
    });
  });

  (course.essays || []).forEach((es) => {
    items.push({
      type: "Essay",
      title: strip(es.prompt),
      meta: `${es.ch || "Scenario"}${es.type ? ` · ${es.type}` : ""}`,
      text: `${strip(es.scenario)} ${strip(es.prompt)} ${(es.points || []).map(strip).join(" ")}`.toLowerCase(),
      action: () => ctx.switchMode("essays")
    });
  });

  return items;
}

/**
 * Mount a Study Hub course inside `#study-hub-root`.
 * @param {string|object} courseSource - Relative path to course JSON, or inline course object
 * @param {object} options - { rootId, hubUrl, widgets }
 */
export async function mountCourse(courseSource, options = {}) {
  const root = document.getElementById(options.rootId || "study-hub-root") || document.body;
  applySavedTheme();

  let course;
  try {
    if (typeof courseSource === "string") {
      const res = await fetch(courseSource);
      if (!res.ok) throw new Error(`HTTP ${res.status} loading ${courseSource}`);
      course = await res.json();
    } else {
      course = courseSource;
    }
  } catch (err) {
    root.innerHTML = `
      <main class="main-container">
        <div class="study-card">
          <h2>Could not load course data</h2>
          <p class="muted-text">${err.message}</p>
          <p class="muted-text">If you opened this file directly via <code>file://</code>, serve the folder over HTTP (e.g. <code>npx serve</code> or <code>python -m http.server</code>) or deploy to GitHub Pages.</p>
          <a href="${options.hubUrl || "../index.html"}" class="btn btn-primary">← Back to Study Hub</a>
        </div>
      </main>
    `;
    return;
  }

  document.title = `${course.title} — Study Hub`;

  if (course.features?.arabic) ensureArabicFont();
  if (course.features?.math) await ensureMathSupport();

  const hubUrl = options.hubUrl || course.hubUrl || "../index.html";
  const counts = countCourseItems(course);
  let progress = getCourseProgress(course.id);

  // Determine which modes exist for this course
  const tabDefs = [];
  if (course.overview) {
    tabDefs.push({ id: "overview", icon: "🎯", label: course.overview.tabLabel || "Overview", pill: course.overview.tabPill || "Blueprint" });
  }
  if (course.chapters?.length) {
    tabDefs.push({ id: "notes", icon: "📖", label: "Study Notes", pill: `${course.chapters.length} Ch` });
  }
  if (course.flashcards?.length) {
    tabDefs.push({ id: "flashcards", icon: "⚡", label: "Flashcards", pill: String(course.flashcards.length) });
  }
  if (course.mcqs?.length || course.exercises?.length) {
    const label = course.exercises?.length ? "Practice & Exercises" : "MCQ Simulator";
    const pill = course.mcqs?.length ? `${course.mcqs.length} Qs` : `${course.exercises.length} Ex`;
    tabDefs.push({ id: "mcq", icon: "✅", label, pill });
  }
  if (course.essays?.length) {
    tabDefs.push({ id: "essays", icon: "✍️", label: "Scenarios & Essays", pill: String(course.essays.length) });
  }
  if (course.mockExams?.length) {
    tabDefs.push({ id: "exams", icon: "🏆", label: "Mock Final Exams", pill: `${course.mockExams.length} ${course.mockExams.length === 1 ? "Exam" : "Exams"}` });
  }
  if (course.cram) {
    tabDefs.push({ id: "cram", icon: "🧾", label: "Night-Before Cram", pill: "1-Page" });
  }

  const termLabel = [course.term, course.year].filter(Boolean).join(" ");
  let currentMode = tabDefs[0]?.id || "notes";

  root.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <a class="hub-back-link" href="${hubUrl}" title="Back to Study Hub">← Hub</a>
        <div class="brand">
          <div class="brand-badge" aria-hidden="true">${course.badge || course.code || "HUB"}</div>
          <div class="brand-text">
            <h1>${course.title}</h1>
            <p class="brand-sub">
              ${termLabel ? `<span class="term-chip">${termLabel}</span>` : ""}
              ${course.code ? `<strong>${course.code}</strong>` : ""}
              ${course.subtitle ? `<span>${course.subtitle}</span>` : ""}
            </p>
          </div>
        </div>

        <div class="search-wrap">
          <span class="search-icon" aria-hidden="true">🔍</span>
          <input type="search" class="sh-global-search" placeholder="Search concepts, formulas, flashcards, MCQs..." autocomplete="off" aria-label="Search course" />
          <div class="search-dropdown hidden sh-search-dropdown" role="listbox"></div>
        </div>

        <div class="topbar-actions">
          <div class="readiness-pill" title="Saved readiness progress for this course">
            <div class="readiness-bar-mini"><span class="sh-readiness-bar" style="width:0%"></span></div>
            <span class="sh-readiness-text">0%</span>
          </div>
          <button type="button" class="icon-btn sh-ai-toggle" title="Toggle AI Study Tutor (Ctrl+Shift+A)" aria-label="Toggle AI Study Tutor" aria-expanded="false">✨ AI Tutor</button>
          <button type="button" class="icon-btn sh-wb-toggle" title="Toggle side whiteboard" aria-label="Toggle whiteboard" aria-expanded="false">✏️ Board</button>
          <button type="button" class="icon-btn sh-theme-toggle" title="Switch dark/light mode" aria-label="Toggle theme">🌙</button>
        </div>
      </div>

      <nav class="mode-nav" aria-label="Study Modes">
        <div class="mode-nav-inner">
          ${tabDefs
            .map(
              (t, i) => `
              <button type="button" class="mode-tab${i === 0 ? " active" : ""}" data-mode="${t.id}">
                <span>${t.icon}</span>
                <span>${t.label}</span>
                ${t.pill ? `<span class="tab-pill">${t.pill}</span>` : ""}
              </button>`
            )
            .join("")}
        </div>
      </nav>
    </header>

    <main class="main-container">
      ${tabDefs
        .map((t, i) => `<section id="mode-${t.id}" class="mode-panel${i === 0 ? " active" : ""}"></section>`)
        .join("")}
    </main>
  `;

  const readinessBar = root.querySelector(".sh-readiness-bar");
  const readinessText = root.querySelector(".sh-readiness-text");
  const themeBtn = root.querySelector(".sh-theme-toggle");

  function syncThemeBtn() {
    themeBtn.textContent = getTheme() === "dark" ? "☀️" : "🌙";
  }
  syncThemeBtn();

  themeBtn.addEventListener("click", () => {
    setTheme(getTheme() === "dark" ? "light" : "dark");
    syncThemeBtn();
  });

  function updateReadiness() {
    const r = computeReadiness(course.id, counts);
    readinessBar.style.width = `${r.percent}%`;
    readinessText.textContent = `${r.percent}% · ${r.label}`;
  }

  let tutorCtrl = null;

  function switchMode(modeId) {
    if (!tabDefs.some((t) => t.id === modeId)) return;
    currentMode = modeId;
    root.querySelectorAll(".mode-tab").forEach((b) => b.classList.toggle("active", b.dataset.mode === modeId));
    root.querySelectorAll(".mode-panel").forEach((p) => p.classList.toggle("active", p.id === `mode-${modeId}`));
    const activePanel = root.querySelector(`#mode-${modeId}`);
    if (activePanel) renderMath(activePanel);
    tutorCtrl?.refreshContext?.();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const ctx = {
    course,
    get progress() {
      return progress;
    },
    widgets: options.widgets || {},
    modes: {},
    getCurrentMode: () => currentMode,
    switchMode,
    toast: showToast,
    saveProgress() {
      saveCourseProgress(course.id, progress);
      updateReadiness();
    },
    resetCourse() {
      if (!confirm("Reset all saved progress, mastered chapters, flashcards, and quiz scores for this course?")) return;
      progress = resetCourseProgress(course.id);
      updateReadiness();
      Object.values(ctx.modes).forEach((m) => m?.refresh?.());
      showToast("Course progress reset.");
    }
  };

  // Mount active modes
  const modeInitializers = {
    overview: initOverviewMode,
    notes: initNotesMode,
    flashcards: initFlashcardsMode,
    mcq: initMcqMode,
    essays: initEssaysMode,
    exams: initExamsMode,
    cram: initCramMode
  };

  tabDefs.forEach((t) => {
    const panel = root.querySelector(`#mode-${t.id}`);
    const init = modeInitializers[t.id];
    if (panel && init) {
      ctx.modes[t.id] = init(panel, ctx);
    }
  });

  root.querySelectorAll(".mode-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchMode(btn.dataset.mode));
  });

  // Global Live Search
  const searchInput = root.querySelector(".sh-global-search");
  const dropdown = root.querySelector(".sh-search-dropdown");
  const searchIndex = buildSearchIndex(course, ctx);

  searchInput.addEventListener("input", () => {
    const q = searchInput.value.trim().toLowerCase();
    if (q.length < 2) {
      dropdown.classList.add("hidden");
      return;
    }
    const matches = searchIndex.filter((it) => it.text.includes(q)).slice(0, 12);
    dropdown.innerHTML = "";
    if (!matches.length) {
      dropdown.innerHTML = `<div class="search-item"><span class="search-item-meta">No matches found for "${searchInput.value}"</span></div>`;
    } else {
      matches.forEach((m) => {
        const div = document.createElement("div");
        div.className = "search-item";
        div.innerHTML = `
          <span class="search-item-title">${m.title}</span>
          <span class="search-item-meta">${m.type} · ${m.meta}</span>
        `;
        div.addEventListener("click", () => {
          dropdown.classList.add("hidden");
          searchInput.value = "";
          m.action();
        });
        dropdown.appendChild(div);
      });
    }
    dropdown.classList.remove("hidden");
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) dropdown.classList.add("hidden");
  });

  // Support optional ?mode=flashcards deep link
  const urlMode = new URLSearchParams(window.location.search).get("mode");
  if (urlMode && tabDefs.some((t) => t.id === urlMode)) {
    switchMode(urlMode);
  }

  updateReadiness();
  renderMath(root);

  const wbCtrl = initWhiteboard({
    scopeId: course.id,
    toggleBtn: root.querySelector(".sh-wb-toggle"),
    onToast: showToast,
    onAskAI: (snap) => tutorCtrl?.askWithWhiteboard(snap)
  });

  tutorCtrl = initTutor({
    scopeId: course.id,
    toggleBtn: root.querySelector(".sh-ai-toggle"),
    course,
    getWhiteboard: () => wbCtrl,
    getLiveState: () => {
      const tab = tabDefs.find((t) => t.id === currentMode);
      const ch = ctx.modes.notes?.getCurrentChapter?.();
      const r = computeReadiness(course.id, counts);
      const missedIds = progress.missedMcqs || [];
      const missedSummary = missedIds.length
        ? (course.mcqs || [])
            .filter((q) => missedIds.includes(q.id))
            .slice(0, 10)
            .map((q) => {
              const opts = q.options || q.opts || [];
              const correctOpt = opts[q.ans] || "";
              const clean = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
              return `  * [${q.ch || "MCQ"}] ${clean(q.q)} (Correct answer: ${clean(correctOpt)})`;
            })
            .join("\n")
        : "";
      return {
        activeModeLabel: tab ? tab.label : currentMode,
        activeChapterTitle: ch ? ch.title : "",
        readinessText: `${r.percent}% (${r.label})`,
        missedMcqsSummary: missedSummary
      };
    },
    onToast: showToast
  });
}
