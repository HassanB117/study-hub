/* ==========================================================================
   Study Hub — Mode: Scenario & Essay Trainer (with Self-Grading Rubrics)
   ========================================================================== */

import { badgeClass } from "../blocks.js";
import { renderMath } from "../math.js";

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function initEssaysMode(panel, ctx) {
  const essays = ctx.course.essays || [];
  if (!essays.length) return null;

  const chapters = ctx.course.chapters || [];
  const parts = ctx.course.parts || [];
  const chapterMap = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const cfg = ctx.course.essayConfig || {};
  const mockCount = Math.min(cfg.mockCount || 5, essays.length);

  let currentList = [...essays];

  const partOptions = parts
    .map((p) => `<option value="part:${p.id}">${p.label}</option>`)
    .join("");
  const chOptions = chapters
    .filter((c) => essays.some((e) => e.ch === c.id))
    .map((c) => `<option value="ch:${c.id}">${c.number !== undefined ? `Ch.${c.number}: ` : ""}${c.shortTitle || c.title}</option>`)
    .join("");

  panel.innerHTML = `
    <div class="section-banner">
      <div>
        <h2>${cfg.title || "Scenario & Essay Trainer"}</h2>
        <p>${cfg.subtitle || "Draft your answer first, then reveal the model solution and self-grade each rubric point."}</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <select class="select-input sh-essay-filter" aria-label="Filter essay questions">
          <option value="all">All ${essays.length} Questions</option>
          ${essays.length > mockCount ? `<option value="mock">🎯 Random ${mockCount}-Question Exam Set</option>` : ""}
          ${partOptions}
          ${chOptions}
        </select>
        ${essays.length > mockCount ? `<button type="button" class="btn btn-accent sh-essay-deal">🎲 Deal New ${mockCount}-Q Set</button>` : ""}
      </div>
    </div>

    <div class="essay-score-bar">
      <span>Self-Graded Score: <strong class="sh-essay-score">0 / 0 marks</strong></span>
      <span class="muted-text">${cfg.tip || "Tip: Write concise, structured points — 1 clear point = 1 mark."}</span>
    </div>

    <div class="essay-grid sh-essay-container"></div>
  `;

  const filterEl = panel.querySelector(".sh-essay-filter");
  const scoreEl = panel.querySelector(".sh-essay-score");
  const container = panel.querySelector(".sh-essay-container");

  function updateScore() {
    let maxMarks = 0;
    let earned = 0;
    const checks = ctx.progress.essayChecks || {};
    currentList.forEach((e) => {
      const pts = e.rubric?.length || e.points?.length || 0;
      maxMarks += pts;
      for (let i = 0; i < pts; i++) {
        if (checks[`${e.id}_${i}`]) earned++;
      }
    });
    scoreEl.textContent = `${earned} / ${maxMarks} marks`;
  }

  function render() {
    container.innerHTML = "";
    const checks = ctx.progress.essayChecks || {};

    currentList.forEach((e, idx) => {
      const ch = chapterMap[e.ch];
      const chLabel = ch ? (ch.number !== undefined ? `Chapter ${ch.number}` : ch.shortTitle) : e.ch || "";
      const acc = ch?.accent || (e.part === "B" || e.part === "partB" ? "b" : "a");
      const pts = e.points || [];
      const rubricItems = e.rubric || pts.map((_, i) => `Got Point ${i + 1} (+1)`);

      const card = document.createElement("div");
      card.className = "essay-card";

      const pointsHtml = pts
        .map((p, i) => `<li><strong>Point ${i + 1} (1 mark):</strong> ${p}</li>`)
        .join("");

      const checksHtml = rubricItems
        .map((label, i) => {
          const key = `${e.id}_${i}`;
          const checked = checks[key] ? "checked" : "";
          return `<label><input type="checkbox" data-key="${key}" ${checked} /> ${label}</label>`;
        })
        .join("");

      card.innerHTML = `
        <div class="mcq-head">
          <span class="mcq-num">Essay / Scenario #${idx + 1}</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${e.type ? `<span class="badge badge-trap">${e.type}</span>` : ""}
            ${chLabel ? `<span class="${badgeClass(acc)}">${chLabel}</span>` : ""}
          </div>
        </div>
        ${e.scenario ? `<div class="scenario-box ${acc === "b" ? "accent-b" : ""}">${e.scenario}</div>` : ""}
        <div class="essay-prompt">${e.prompt}</div>
        <textarea class="essay-textarea" placeholder="Draft your key points here before checking the model answer..."></textarea>
        <button type="button" class="btn btn-primary sh-toggle-model">👁️ Reveal Full-Mark Model Answer (${rubricItems.length}/${rubricItems.length})</button>
        <div class="model-answer-box hidden">
          <h4>✅ Full-Mark Model Answer (${rubricItems.length} Marks)</h4>
          <ul class="clean-list">${pointsHtml}</ul>
          <div class="rubric-row">
            <strong>Self-Grade:</strong>
            ${checksHtml}
          </div>
        </div>
      `;

      const toggleBtn = card.querySelector(".sh-toggle-model");
      const answerBox = card.querySelector(".model-answer-box");
      toggleBtn.addEventListener("click", () => {
        const hidden = answerBox.classList.toggle("hidden");
        toggleBtn.textContent = hidden
          ? `👁️ Reveal Full-Mark Model Answer (${rubricItems.length}/${rubricItems.length})`
          : "🙈 Hide Model Answer";
      });

      card.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.addEventListener("change", () => {
          if (!ctx.progress.essayChecks) ctx.progress.essayChecks = {};
          ctx.progress.essayChecks[cb.dataset.key] = cb.checked;
          ctx.saveProgress();
          updateScore();
        });
      });

      container.appendChild(card);
    });

    updateScore();
    renderMath(container);
  }

  function applyFilter() {
    const val = filterEl.value;
    if (val === "all") currentList = [...essays];
    else if (val === "mock") currentList = shuffle(essays).slice(0, mockCount);
    else if (val.startsWith("part:")) {
      const pid = val.slice(5);
      currentList = essays.filter((e) => e.part === pid || chapterMap[e.ch]?.part === pid);
    } else if (val.startsWith("ch:")) {
      const cid = val.slice(3);
      currentList = essays.filter((e) => e.ch === cid);
    }
    render();
  }

  filterEl.addEventListener("change", applyFilter);
  panel.querySelector(".sh-essay-deal")?.addEventListener("click", () => {
    filterEl.value = "mock";
    applyFilter();
  });

  render();
  return { refresh: render };
}
