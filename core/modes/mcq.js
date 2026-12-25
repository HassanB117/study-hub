/* ==========================================================================
   Study Hub — Mode: MCQ Practice Bank, Quick Mock & Solved Book Exercises
   ========================================================================== */

import { badgeClass } from "../blocks.js";
import { renderMath } from "../math.js";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Deterministic option order per question ID so index 0 isn't always A. */
export function getShuffledOrder(seedStr, len) {
  let h = 0;
  for (let i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) >>> 0;
  const arr = Array.from({ length: len }, (_, i) => i);
  for (let i = len - 1; i > 0; i--) {
    h = (h * 1664525 + 1013904223) >>> 0;
    const j = h % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function initMcqMode(panel, ctx) {
  const mcqs = ctx.course.mcqs || [];
  const exercises = ctx.course.exercises || [];
  if (!mcqs.length && !exercises.length) return null;

  const chapters = ctx.course.chapters || [];
  const parts = ctx.course.parts || [];
  const chapterMap = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const cfg = ctx.course.mcqConfig || {};
  const ptsPerQ = cfg.pointsPerQuestion ?? 1;
  const quickMockCount = cfg.quickMockCount || 0;
  const shuffleOptions = cfg.shuffleOptions !== false;

  let activeMode = "practice"; // "practice" | "quickMock"
  let list = [...mcqs];
  let mockQuestions = [];
  let mockAnswers = {};
  let mockSubmitted = false;
  let activeExFilter = "all";

  const partOptions = parts
    .map((p) => `<option value="part:${p.id}">${p.label}</option>`)
    .join("");
  const chOptions = chapters
    .map((c) => {
      const count = mcqs.filter((q) => q.ch === c.id).length;
      if (!count) return "";
      return `<option value="ch:${c.id}">${c.number !== undefined ? `Ch.${c.number}: ` : ""}${c.shortTitle || c.title} (${count})</option>`;
    })
    .join("");

  panel.innerHTML = `
    ${mcqs.length ? `
      <div class="section-banner">
        <div>
          <h2>${cfg.title || "MCQ Practice Bank"}</h2>
          <p>${cfg.subtitle || `Test yourself across ${mcqs.length} exam-style questions with instant explanations.`}</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary sh-start-practice">Practice Bank (${mcqs.length} Qs)</button>
          ${quickMockCount ? `<button type="button" class="btn btn-accent sh-start-mock">🎯 Start ${quickMockCount}-Q Mock (${(quickMockCount * ptsPerQ).toFixed(ptsPerQ % 1 ? 1 : 0)} pts)</button>` : ""}
        </div>
      </div>

      <div class="filter-bar sh-mcq-filter-bar">
        <select class="select-input sh-mcq-filter" aria-label="Filter MCQ chapter">
          <option value="all">All Questions (${mcqs.length})</option>
          <option value="missed">Missed Questions Only</option>
          ${partOptions}
          ${chOptions}
        </select>
        <button type="button" class="btn btn-secondary btn-sm sh-mcq-shuffle">🔀 Shuffle Order</button>
        <button type="button" class="btn btn-ghost btn-sm sh-mcq-reset">Reset Answers</button>
        <div class="mcq-live-score sh-mcq-score">Score: 0 / 0</div>
      </div>

      <div class="mcq-container sh-mcq-container"></div>
    ` : ""}

    ${exercises.length ? `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin:34px 0 14px;flex-wrap:wrap;">
        <h2 style="margin:0;font-size:1.3rem;">📚 Solved Book &amp; Worked Exercises (${exercises.length})</h2>
        <div class="filter-bar sh-ex-filters" style="margin:0;">
          <button type="button" class="pill-btn active" data-ex="all">All (${exercises.length})</button>
          ${chapters
            .filter((c) => exercises.some((e) => e.ch === c.id))
            .map((c) => `<button type="button" class="pill-btn" data-ex="${c.id}">${c.number !== undefined ? `Ch.${c.number}` : c.shortTitle}</button>`)
            .join("")}
        </div>
      </div>
      <div class="sh-blocks-stack sh-ex-container"></div>
    ` : ""}
  `;

  const filterBar = panel.querySelector(".sh-mcq-filter-bar");
  const filterSelect = panel.querySelector(".sh-mcq-filter");
  const scoreEl = panel.querySelector(".sh-mcq-score");
  const mcqContainer = panel.querySelector(".sh-mcq-container");

  function fmtPts(n) {
    return ptsPerQ % 1 ? n.toFixed(1) : String(n);
  }

  function updatePracticeScore() {
    if (!scoreEl) return;
    const drills = ctx.progress.drills || {};
    const answered = list.filter((q) => drills[q.id] !== undefined);
    const correct = answered.filter((q) => drills[q.id] === q.ans).length;
    const acc = answered.length ? Math.round((correct / answered.length) * 100) : 0;
    scoreEl.textContent =
      ptsPerQ !== 1
        ? `Answered: ${answered.length}/${list.length} · Correct: ${correct} (${fmtPts(correct * ptsPerQ)} / ${fmtPts(list.length * ptsPerQ)} pts)`
        : `Answered: ${answered.length}/${list.length} · Correct: ${correct}${answered.length ? ` (${acc}%)` : ""}`;
  }

  function renderPractice() {
    if (!mcqContainer) return;
    mcqContainer.innerHTML = "";
    const drills = ctx.progress.drills || {};

    if (!list.length) {
      mcqContainer.innerHTML = `<div class="study-card" style="text-align:center;"><p class="muted-text" style="margin:0;">🎉 No questions match this filter.</p></div>`;
      updatePracticeScore();
      return;
    }

    list.forEach((q, idx) => {
      const chosen = drills[q.id];
      const isAnswered = chosen !== undefined;
      const ch = chapterMap[q.ch];
      const chLabel = ch ? (ch.number !== undefined ? `Ch. ${ch.number}` : ch.shortTitle) : q.ch || "";
      const acc = ch?.accent || (q.part === "B" || q.part === "partB" ? "b" : "a");
      const order = shuffleOptions ? getShuffledOrder(q.id, q.options.length) : q.options.map((_, i) => i);

      const card = document.createElement("div");
      card.className = "mcq-card";
      card.id = `mcq-${q.id}`;

      const optsHtml = order
        .map((origIdx, dispIdx) => {
          let cls = "mcq-opt";
          if (isAnswered) {
            if (origIdx === q.ans) cls += " correct";
            else if (origIdx === chosen) cls += " wrong";
          }
          return `
            <button type="button" class="${cls}" data-orig="${origIdx}" ${isAnswered ? "disabled" : ""}>
              <span class="opt-letter">${LETTERS[dispIdx]}</span>
              <span>${q.options[origIdx]}</span>
            </button>
          `;
        })
        .join("");

      const expHtml = isAnswered
        ? `<div class="mcq-explanation ${chosen === q.ans ? "exp-correct" : "exp-wrong"}">
             <strong>${chosen === q.ans ? `✅ Correct${ptsPerQ !== 1 ? ` (+${ptsPerQ} mark)` : "!"}` : "❌ Not quite."}</strong> ${q.exp || ""}
           </div>`
        : "";

      card.innerHTML = `
        <div class="mcq-head">
          <span class="mcq-num">Question ${idx + 1} of ${list.length}${q.tag ? ` · ${q.tag}` : ""}</span>
          ${chLabel ? `<span class="${badgeClass(acc)}">${chLabel}</span>` : ""}
        </div>
        <div class="mcq-q">${q.q}</div>
        <div class="mcq-options">${optsHtml}</div>
        ${expHtml}
      `;

      if (!isAnswered) {
        card.querySelectorAll(".mcq-opt").forEach((btn) => {
          btn.addEventListener("click", () => {
            const pick = Number(btn.dataset.orig);
            if (!ctx.progress.drills) ctx.progress.drills = {};
            ctx.progress.drills[q.id] = pick;
            const missed = new Set(ctx.progress.missedMcqs || []);
            if (pick !== q.ans) missed.add(q.id);
            else missed.delete(q.id);
            ctx.progress.missedMcqs = [...missed];
            ctx.saveProgress();
            renderPractice();
          });
        });
      }

      mcqContainer.appendChild(card);
    });

    updatePracticeScore();
    renderMath(mcqContainer);
  }

  function applyFilter() {
    if (!filterSelect) return;
    activeMode = "practice";
    filterBar?.classList.remove("hidden");
    const val = filterSelect.value;
    if (val === "all") {
      list = [...mcqs];
    } else if (val === "missed") {
      const drills = ctx.progress.drills || {};
      const missedSet = new Set(ctx.progress.missedMcqs || []);
      list = mcqs.filter((q) => missedSet.has(q.id) || (drills[q.id] !== undefined && drills[q.id] !== q.ans));
      if (!list.length) {
        ctx.toast?.("🎉 Zero missed questions right now! Showing all questions.");
        filterSelect.value = "all";
        list = [...mcqs];
      }
    } else if (val.startsWith("part:")) {
      const pid = val.slice(5);
      list = mcqs.filter((q) => q.part === pid || chapterMap[q.ch]?.part === pid);
    } else if (val.startsWith("ch:")) {
      const cid = val.slice(3);
      list = mcqs.filter((q) => q.ch === cid);
    }
    renderPractice();
  }

  function startQuickMock() {
    if (!quickMockCount) return;
    activeMode = "quickMock";
    mockSubmitted = false;
    mockAnswers = {};
    // Balanced draw across chapters
    const chIds = chapters.map((c) => c.id).filter((id) => mcqs.some((q) => q.ch === id));
    const perCh = Math.max(1, Math.floor(quickMockCount / Math.max(1, chIds.length)));
    const picked = [];
    const usedIds = new Set();
    chIds.forEach((cid) => {
      const pool = shuffle(mcqs.filter((q) => q.ch === cid)).slice(0, perCh);
      pool.forEach((q) => {
        picked.push(q);
        usedIds.add(q.id);
      });
    });
    if (picked.length < quickMockCount) {
      const rest = shuffle(mcqs.filter((q) => !usedIds.has(q.id)));
      picked.push(...rest.slice(0, quickMockCount - picked.length));
    }
    mockQuestions = shuffle(picked.slice(0, quickMockCount));
    filterBar?.classList.add("hidden");
    renderQuickMock();
  }

  function renderQuickMock() {
    if (!mcqContainer) return;
    const answeredCount = Object.keys(mockAnswers).length;
    const totalQ = mockQuestions.length;
    const maxPts = totalQ * ptsPerQ;

    let html = `
      <div class="mock-banner">
        <div>
          <h3 style="margin:0;">🎯 Timed-Style Mock Exam — ${totalQ} Questions</h3>
          <p style="margin:4px 0 0;opacity:0.95;font-size:0.9rem;">${ptsPerQ} mark each · Total = ${fmtPts(maxPts)} marks · Answered: ${answeredCount}/${totalQ}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${!mockSubmitted ? `<button type="button" class="btn btn-secondary sh-submit-mock">Grade My Exam</button>` : `<button type="button" class="btn btn-secondary sh-retake-mock">🔄 New Mock</button>`}
          <button type="button" class="btn btn-ghost sh-exit-mock" style="color:#fff;border-color:rgba(255,255,255,0.45);">Back to Practice</button>
        </div>
      </div>
    `;

    if (mockSubmitted) {
      const correct = mockQuestions.filter((q) => mockAnswers[q.id] === q.ans).length;
      const score = fmtPts(correct * ptsPerQ);
      const pct = Math.round((correct / totalQ) * 100);
      const msg =
        pct >= 90
          ? "🔥 Exam-Ready! Full-mark territory!"
          : pct >= 75
          ? "👏 Solid score! Review any red explanations below to lock in full marks."
          : "💪 Great warm-up! Review missed explanations below and retry once more.";

      html += `
        <div class="mock-results-box">
          <div class="muted-text">Mock Exam Score</div>
          <div class="mock-big-score">${score} / ${fmtPts(maxPts)} marks</div>
          <p style="margin:0;"><strong>${correct} / ${totalQ} correct (${pct}%)</strong> — ${msg}</p>
        </div>
      `;
    }

    mcqContainer.innerHTML = html;

    mockQuestions.forEach((q, idx) => {
      const chosen = mockAnswers[q.id];
      const ch = chapterMap[q.ch];
      const chLabel = ch ? (ch.number !== undefined ? `Ch. ${ch.number}` : ch.shortTitle) : q.ch || "";
      const acc = ch?.accent || (q.part === "B" || q.part === "partB" ? "b" : "a");
      const order = shuffleOptions ? getShuffledOrder(`mock_${q.id}`, q.options.length) : q.options.map((_, i) => i);

      const card = document.createElement("div");
      card.className = "mcq-card";
      const optsHtml = order
        .map((origIdx, dispIdx) => {
          let cls = "mcq-opt";
          if (!mockSubmitted && chosen === origIdx) cls += " selected";
          if (mockSubmitted) {
            if (origIdx === q.ans) cls += " correct";
            else if (origIdx === chosen) cls += " wrong";
          }
          return `
            <button type="button" class="${cls}" data-orig="${origIdx}" ${mockSubmitted ? "disabled" : ""}>
              <span class="opt-letter">${LETTERS[dispIdx]}</span>
              <span>${q.options[origIdx]}</span>
            </button>
          `;
        })
        .join("");

      const expHtml = mockSubmitted
        ? `<div class="mcq-explanation ${chosen === q.ans ? "exp-correct" : "exp-wrong"}">
             <strong>${chosen === q.ans ? `✅ Correct (+${ptsPerQ})` : "❌ Missed (0)"}</strong> ${q.exp || ""}
           </div>`
        : "";

      card.innerHTML = `
        <div class="mcq-head">
          <span class="mcq-num">Exam Q${idx + 1} / ${totalQ}</span>
          ${chLabel ? `<span class="${badgeClass(acc)}">${chLabel}</span>` : ""}
        </div>
        <div class="mcq-q">${q.q}</div>
        <div class="mcq-options">${optsHtml}</div>
        ${expHtml}
      `;

      if (!mockSubmitted) {
        card.querySelectorAll(".mcq-opt").forEach((btn) => {
          btn.addEventListener("click", () => {
            mockAnswers[q.id] = Number(btn.dataset.orig);
            renderQuickMock();
          });
        });
      }
      mcqContainer.appendChild(card);
    });

    if (!mockSubmitted) {
      const bottom = document.createElement("div");
      bottom.style.textAlign = "center";
      bottom.innerHTML = `<button type="button" class="btn btn-accent sh-bottom-submit" style="padding:13px 26px;">✅ Submit &amp; Grade ${totalQ}-Question Mock</button>`;
      mcqContainer.appendChild(bottom);

      const doSubmit = () => {
        const unanswered = totalQ - Object.keys(mockAnswers).length;
        if (unanswered > 0 && !confirm(`You still have ${unanswered} unanswered question(s). Grade now?`)) return;
        mockSubmitted = true;
        const missed = new Set(ctx.progress.missedMcqs || []);
        mockQuestions.forEach((q) => {
          if (mockAnswers[q.id] !== q.ans) missed.add(q.id);
          else missed.delete(q.id);
        });
        ctx.progress.missedMcqs = [...missed];
        ctx.saveProgress();
        renderQuickMock();
        window.scrollTo({ top: 0, behavior: "smooth" });
      };
      mcqContainer.querySelector(".sh-submit-mock")?.addEventListener("click", doSubmit);
      mcqContainer.querySelector(".sh-bottom-submit")?.addEventListener("click", doSubmit);
    } else {
      mcqContainer.querySelector(".sh-retake-mock")?.addEventListener("click", startQuickMock);
    }

    mcqContainer.querySelector(".sh-exit-mock")?.addEventListener("click", applyFilter);
    renderMath(mcqContainer);
  }

  // Solved Exercises section
  function renderExercises() {
    const exBox = panel.querySelector(".sh-ex-container");
    if (!exBox) return;
    exBox.innerHTML = "";
    exercises
      .filter((e) => activeExFilter === "all" || e.ch === activeExFilter)
      .forEach((ex) => {
        const ch = chapterMap[ex.ch];
        const acc = ch?.accent || "a";
        const det = document.createElement("details");
        det.className = "sh-example";
        det.innerHTML = `
          <summary><span><span class="${badgeClass(acc)}" style="margin-right:8px;">${ex.ref || ch?.shortTitle || "Exercise"}</span>${ex.title}</span></summary>
          <div class="sh-example-body"><ol class="step-list">${(ex.steps || []).map((s) => `<li>${s}</li>`).join("")}</ol></div>
        `;
        exBox.appendChild(det);
      });
    renderMath(exBox);
  }

  // Wire events
  filterSelect?.addEventListener("change", applyFilter);
  panel.querySelector(".sh-mcq-shuffle")?.addEventListener("click", () => {
    list = shuffle(list);
    renderPractice();
  });
  panel.querySelector(".sh-mcq-reset")?.addEventListener("click", () => {
    ctx.progress.drills = {};
    ctx.progress.missedMcqs = [];
    ctx.saveProgress();
    renderPractice();
  });
  panel.querySelector(".sh-start-practice")?.addEventListener("click", applyFilter);
  panel.querySelector(".sh-start-mock")?.addEventListener("click", startQuickMock);

  panel.querySelectorAll(".sh-ex-filters .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      panel.querySelectorAll(".sh-ex-filters .pill-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeExFilter = btn.dataset.ex;
      renderExercises();
    });
  });

  if (mcqs.length) renderPractice();
  if (exercises.length) renderExercises();

  return {
    filterByChapter(chId) {
      if (!filterSelect) return;
      const optVal = `ch:${chId}`;
      if ([...filterSelect.options].some((o) => o.value === optVal)) {
        filterSelect.value = optVal;
      } else {
        filterSelect.value = "all";
      }
      applyFilter();
    },
    scrollToQuestion(qId) {
      if (filterSelect) {
        filterSelect.value = "all";
        applyFilter();
      }
      setTimeout(() => {
        const el = document.getElementById(`mcq-${qId}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
    },
    startQuickMock,
    refresh() {
      if (activeMode === "practice" && mcqs.length) renderPractice();
      if (exercises.length) renderExercises();
    }
  };
}
