/* ==========================================================================
   Study Hub — Hub Dashboard Controller (index.html)
   Fetches ./courses/registry.json, sorts courses newest → oldest,
   displays Term & Year + live progress, and links to each separate HTML page.
   ========================================================================== */

import {
  applySavedTheme,
  getTheme,
  setTheme,
  computeReadiness,
  triggerProgressDownload,
  importAllProgress
} from "./storage.js";
import { initWhiteboard } from "./whiteboard.js";
import { initTutor } from "./tutor.js";

const TERM_RANK = { Winter: 1, Spring: 2, Summer: 3, Fall: 4 };

function formatDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function compareNewestFirst(a, b) {
  const dateDiff = String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  if (dateDiff !== 0) return dateDiff;
  const yearDiff = (b.year || 0) - (a.year || 0);
  if (yearDiff !== 0) return yearDiff;
  return (TERM_RANK[b.term] || 0) - (TERM_RANK[a.term] || 0);
}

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

async function initHub() {
  applySavedTheme();

  const themeBtn = document.getElementById("hubThemeToggle");
  const syncTheme = () => (themeBtn.textContent = getTheme() === "dark" ? "☀️" : "🌙");
  syncTheme();
  themeBtn.addEventListener("click", () => {
    setTheme(getTheme() === "dark" ? "light" : "dark");
    syncTheme();
  });

  let courses = [];
  let tutorCtrl = null;

  const wbCtrl = initWhiteboard({
    scopeId: "hub",
    toggleBtn: document.getElementById("hubWbToggle"),
    onToast: showToast,
    onAskAI: (snap) => tutorCtrl?.askWithWhiteboard(snap)
  });

  tutorCtrl = initTutor({
    scopeId: "hub",
    toggleBtn: document.getElementById("hubAiToggle"),
    getWhiteboard: () => wbCtrl,
    getHubSummary: () => {
      if (!courses.length) return "No courses loaded yet.";
      return courses
        .map((c) => {
          const r = computeReadiness(c.id, c.counts);
          return `- ${c.title} (${c.code || c.id}, ${c.term} ${c.year}): ${c.subtitle || ""} | Readiness: ${r.percent}% (${r.label}) | Tags: ${(c.tags || []).join(", ")}`;
        })
        .join("\n");
    },
    onToast: showToast
  });

  // Export / Import progress backup
  document.getElementById("exportBackupBtn")?.addEventListener("click", () => {
    triggerProgressDownload();
    showToast("Progress backup downloaded.");
  });

  const importInput = document.getElementById("importBackupInput");
  document.getElementById("importBackupBtn")?.addEventListener("click", () => importInput?.click());
  importInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      const count = importAllProgress(json);
      syncTheme();
      renderList();
      showToast(`Imported progress for ${count} course(s).`);
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    } finally {
      importInput.value = "";
    }
  });

  const listEl = document.getElementById("courseList");
  const filterPillsEl = document.getElementById("termFilterPills");
  const searchEl = document.getElementById("hubSearch");
  const sortEl = document.getElementById("hubSort");

  try {
    const res = await fetch("./courses/registry.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    courses = Array.isArray(data) ? data : data.courses || [];
  } catch (err) {
    listEl.innerHTML = `
      <div class="hub-empty">
        <h3>Could not load <code>courses/registry.json</code></h3>
        <p>${err.message}</p>
        <p>Serve this folder with a static server (<code>npx serve</code> or <code>python -m http.server</code>) or host on GitHub Pages.</p>
      </div>
    `;
    return;
  }

  let activeTermFilter = "all";

  // Build unique Term + Year filter pills (newest term/year first)
  const termKeys = [...new Set(courses.map((c) => `${c.term} ${c.year}`))].sort((a, b) => {
    const [ta, ya] = a.split(" ");
    const [tb, yb] = b.split(" ");
    const yDiff = Number(yb) - Number(ya);
    if (yDiff !== 0) return yDiff;
    return (TERM_RANK[tb] || 0) - (TERM_RANK[ta] || 0);
  });

  function renderFilterPills() {
    filterPillsEl.innerHTML = "";
    const makePill = (val, label) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `pill-btn${activeTermFilter === val ? " active" : ""}`;
      btn.textContent = label;
      btn.addEventListener("click", () => {
        activeTermFilter = val;
        renderFilterPills();
        renderList();
      });
      filterPillsEl.appendChild(btn);
    };
    makePill("all", `All Terms (${courses.length})`);
    termKeys.forEach((tk) => {
      const count = courses.filter((c) => `${c.term} ${c.year}` === tk).length;
      makePill(tk, `${tk} (${count})`);
    });
  }

  function updateSummaryStats() {
    document.getElementById("statCourses").textContent = String(courses.length);
    document.getElementById("statTerms").textContent = String(termKeys.length);
    const avg = courses.length
      ? Math.round(
          courses.reduce((s, c) => s + computeReadiness(c.id, c.counts).percent, 0) / courses.length
        )
      : 0;
    document.getElementById("statReadiness").textContent = `${avg}%`;
  }

  function renderList() {
    const query = (searchEl.value || "").trim().toLowerCase();
    const sortBy = sortEl.value;

    let visible = courses.filter((c) => {
      if (activeTermFilter !== "all" && `${c.term} ${c.year}` !== activeTermFilter) return false;
      if (!query) return true;
      const hay = `${c.title} ${c.code || ""} ${c.subtitle || ""} ${c.term} ${c.year} ${(c.tags || []).join(" ")}`.toLowerCase();
      return hay.includes(query);
    });

    if (sortBy === "newest") {
      visible.sort(compareNewestFirst);
    } else if (sortBy === "oldest") {
      visible.sort((a, b) => compareNewestFirst(b, a));
    } else if (sortBy === "title") {
      visible.sort((a, b) => a.title.localeCompare(b.title));
    }

    updateSummaryStats();
    listEl.innerHTML = "";

    if (!visible.length) {
      listEl.innerHTML = `
        <div class="hub-empty">
          <h3>No matching study courses</h3>
          <p>Try clearing the search or switching the term filter.</p>
        </div>
      `;
      return;
    }

    visible.forEach((c) => {
      const readiness = computeReadiness(c.id, c.counts);
      const accentColor =
        c.accent === "b" || c.accent === "teal"
          ? "var(--part-b)"
          : c.accent === "c" || c.accent === "amber"
          ? "var(--part-c)"
          : c.accent === "d" || c.accent === "purple"
          ? "var(--part-d)"
          : "var(--primary)";

      const card = document.createElement("a");
      card.className = "hub-course-card";
      card.href = c.file;
      card.style.borderLeftColor = accentColor;

      const tagsHtml = (c.tags || []).map((t) => `<span class="hub-tag">${t}</span>`).join("");
      const modesHtml = (c.modes || [])
        .map((m) => `<span class="badge" style="background:var(--surface-alt);color:var(--ink-muted);font-weight:600;">${m}</span>`)
        .join("");

      card.innerHTML = `
        <div>
          <div class="hub-course-top">
            <span class="term-chip">📅 ${c.term} ${c.year}</span>
            ${c.code ? `<span class="badge badge-a">${c.code}</span>` : ""}
            ${c.examLabel ? `<span class="badge badge-b">${c.examLabel}</span>` : ""}
          </div>
          <h3 class="hub-course-title">${c.title}</h3>
          ${c.subtitle ? `<p class="hub-course-sub">${c.subtitle}</p>` : ""}
          <div class="hub-course-tags">
            ${tagsHtml}
            ${modesHtml}
          </div>
        </div>

        <div class="hub-course-side">
          <div class="hub-progress-wrap">
            <div class="hub-progress-meta">
              <span>${readiness.label}</span>
              <span class="mono">${readiness.percent}%</span>
            </div>
            <div class="hub-progress-track">
              <div class="hub-progress-fill" style="width:${readiness.percent}%"></div>
            </div>
          </div>
          <div class="hub-date">Added ${formatDate(c.createdAt)} · Open →</div>
        </div>
      `;

      listEl.appendChild(card);
    });
  }

  searchEl.addEventListener("input", renderList);
  sortEl.addEventListener("change", renderList);

  renderFilterPills();
  renderList();
}

document.addEventListener("DOMContentLoaded", initHub);
