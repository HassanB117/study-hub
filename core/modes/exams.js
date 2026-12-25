/* ==========================================================================
   Study Hub — Mode: Full Timed Multi-Part Mock Exams (MCQs + Rubric Essays)
   ========================================================================== */

import { badgeClass } from "../blocks.js";
import { renderMath } from "../math.js";
import { getShuffledOrder } from "./mcq.js";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export function initExamsMode(panel, ctx) {
  const exams = ctx.course.mockExams || [];
  if (!exams.length) return null;

  const chapters = ctx.course.chapters || [];
  const chapterMap = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const defaultMinutes = ctx.course.features?.timerMinutes || 90;

  let currentExamId = exams[0].id;
  let timerSeconds = defaultMinutes * 60;
  let timerInterval = null;

  function ensureExamState(examId) {
    if (!ctx.progress.exams) ctx.progress.exams = {};
    if (!ctx.progress.exams[examId]) {
      ctx.progress.exams[examId] = { mcq: {}, submitted: false, rubric: {} };
    }
    return ctx.progress.exams[examId];
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `⏱️ ${m}:${s}`;
  }

  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap;">
      <h2 style="margin:0;font-size:1.35rem;">🏆 Full-Length Mock Final Exams</h2>
      <div class="filter-bar sh-exam-tabs" style="margin:0;">
        ${exams
          .map(
            (ex, i) =>
              `<button type="button" class="pill-btn${i === 0 ? " active" : ""}" data-exam="${ex.id}">${ex.title}${ex.totalMarks ? ` (${ex.totalMarks} Marks)` : ""}</button>`
          )
          .join("")}
      </div>
    </div>

    <div class="exam-bar">
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
        <div>
          <div style="font-size:0.72rem;color:var(--ink-muted);font-weight:700;text-transform:uppercase;">Live Exam Score</div>
          <div class="score-big sh-exam-total">—</div>
        </div>
        <div style="font-size:0.86rem;color:var(--ink-secondary);" class="sh-exam-sub"></div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="readiness-pill mono sh-timer-display">${formatTime(timerSeconds)}</span>
        <button type="button" class="btn btn-secondary btn-sm sh-timer-btn">Start Timer</button>
        <button type="button" class="btn btn-success btn-sm sh-grade-btn">Grade Part 1 MCQs</button>
        <button type="button" class="btn btn-ghost btn-sm sh-reset-exam-btn">Reset Exam</button>
      </div>
    </div>

    <div class="sh-exam-feedback hidden" style="margin-bottom:18px;"></div>

    <div class="study-card sh-exam-part1" style="margin-bottom:20px;">
      <h3 class="sh-p1-title" style="margin-bottom:4px;">Part 1: Multiple Choice Questions</h3>
      <p class="muted-text sh-p1-sub" style="margin:0 0 14px;"></p>
      <div class="mcq-container sh-exam-mcqs"></div>
    </div>

    <div class="study-card sh-exam-part2">
      <h3 class="sh-p2-title" style="margin-bottom:4px;">Part 2: Essay / Free-Response Questions</h3>
      <p class="muted-text sh-p2-sub" style="margin:0 0 14px;"></p>
      <div class="essay-grid sh-exam-essays"></div>
    </div>
  `;

  const totalEl = panel.querySelector(".sh-exam-total");
  const subEl = panel.querySelector(".sh-exam-sub");
  const feedbackEl = panel.querySelector(".sh-exam-feedback");
  const timerDisplay = panel.querySelector(".sh-timer-display");
  const timerBtn = panel.querySelector(".sh-timer-btn");
  const mcqBox = panel.querySelector(".sh-exam-mcqs");
  const essayBox = panel.querySelector(".sh-exam-essays");
  const part1Card = panel.querySelector(".sh-exam-part1");
  const part2Card = panel.querySelector(".sh-exam-part2");

  function getExam() {
    return exams.find((e) => e.id === currentExamId) || exams[0];
  }

  function updateHeader() {
    const ex = getExam();
    const st = ensureExamState(ex.id);
    const mcqPts = ex.mcqMarksEach ?? 1;
    const mcqMax = (ex.mcqs || []).length * mcqPts;
    const essayMax = (ex.essays || []).reduce((s, e) => s + (e.rubric?.length || 0), 0);
    const totalMax = ex.totalMarks || mcqMax + essayMax;

    let essayMarks = 0;
    Object.values(st.rubric || {}).forEach((v) => {
      if (v) essayMarks++;
    });

    if (st.submitted) {
      let mcqEarned = 0;
      const byCh = {};
      (ex.mcqs || []).forEach((q, idx) => {
        if (!byCh[q.ch]) byCh[q.ch] = [0, 0];
        byCh[q.ch][1]++;
        if (st.mcq[idx] === q.ans) {
          mcqEarned += mcqPts;
          byCh[q.ch][0]++;
        }
      });
      const total = mcqEarned + essayMarks;
      const breakdown = Object.entries(byCh)
        .map(([cid, [ok, tot]]) => {
          const ch = chapterMap[cid];
          return `${ch?.number !== undefined ? `Ch.${ch.number}` : cid}: ${ok}/${tot}`;
        })
        .join(" · ");

      totalEl.textContent = `${total} / ${totalMax}`;
      subEl.innerHTML = `
        Part 1 (${(ex.mcqs || []).length} MCQs): <strong>${mcqEarned} / ${mcqMax}</strong>${breakdown ? ` (${breakdown})` : ""}<br>
        Part 2 (${(ex.essays || []).length} Essays): <strong>${essayMarks} / ${essayMax}</strong> (self-graded rubric)
      `;
      feedbackEl.classList.remove("hidden");
      const pct = Math.round((total / Math.max(1, totalMax)) * 100);
      const variant = pct >= 85 ? "success" : pct >= 65 ? "info" : "warn";
      const msg =
        pct >= 92
          ? "🏆 Full-Grade Ready (A+ Zone)!"
          : pct >= 78
          ? "💪 Strong Score! Review any red MCQs below to lock in full marks."
          : "📚 Good diagnostic run! Check the chapter breakdown and revisit missed concepts.";
      feedbackEl.innerHTML = `<div class="sh-callout variant-${variant}"><strong>${ex.title} Result: ${total} / ${totalMax} (${pct}%)</strong> — ${msg}</div>`;
    } else {
      const answered = Object.keys(st.mcq || {}).length;
      totalEl.textContent = `— / ${totalMax}`;
      subEl.innerHTML = `
        Part 1 (${(ex.mcqs || []).length} MCQs): <strong>${answered} / ${(ex.mcqs || []).length} answered</strong> (click Grade to score)<br>
        Part 2 (${(ex.essays || []).length} Essays): <strong>${essayMarks} / ${essayMax}</strong> (self-graded rubric)
      `;
      feedbackEl.classList.add("hidden");
    }
  }

  function renderExam() {
    const ex = getExam();
    const st = ensureExamState(ex.id);
    const mcqPts = ex.mcqMarksEach ?? 1;

    part1Card.classList.toggle("hidden", !(ex.mcqs || []).length);
    part2Card.classList.toggle("hidden", !(ex.essays || []).length);
    panel.querySelector(".sh-p1-title").textContent =
      ex.part1Title || `Part 1: ${(ex.mcqs || []).length} Multiple Choice Questions`;
    panel.querySelector(".sh-p1-sub").textContent =
      ex.part1Subtitle || "Select all answers, then click Grade Part 1 MCQs above.";
    panel.querySelector(".sh-p2-title").textContent =
      ex.part2Title || `Part 2: ${(ex.essays || []).length} Essay / Free-Response Questions`;
    panel.querySelector(".sh-p2-sub").textContent =
      ex.part2Subtitle || "Solve on paper first, then reveal the model solution and check off earned rubric marks.";

    // Part 1 MCQs
    mcqBox.innerHTML = "";
    (ex.mcqs || []).forEach((item, idx) => {
      const picked = st.mcq[idx];
      const opts = item.options || item.opts || [];
      const order = getShuffledOrder(`exam_${ex.id}_${idx}`, opts.length);
      const ch = chapterMap[item.ch];
      const acc = ch?.accent || "a";
      const chLabel = ch ? (ch.number !== undefined ? `Ch. ${ch.number}` : ch.shortTitle) : item.ch || "";

      const card = document.createElement("div");
      card.className = "mcq-card";
      card.innerHTML = `
        <div class="mcq-head">
          <span class="${badgeClass(acc)}">Q${idx + 1}${chLabel ? ` · ${chLabel}` : ""} (${mcqPts} ${mcqPts === 1 ? "Mark" : "Marks"})</span>
          ${st.submitted ? (picked === item.ans ? `<span class="badge badge-success">+${mcqPts}</span>` : `<span class="badge badge-danger">0 / ${mcqPts}</span>`) : ""}
        </div>
        <div class="mcq-q">${item.q}</div>
        <div class="mcq-options"></div>
        ${st.submitted ? `<div class="mcq-explanation ${picked === item.ans ? "exp-correct" : "exp-wrong"}"><strong>Solution:</strong> ${item.exp || ""}</div>` : ""}
      `;

      const optGrid = card.querySelector(".mcq-options");
      order.forEach((origIdx, dispIdx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "mcq-opt";
        btn.disabled = st.submitted;
        if (!st.submitted && picked === origIdx) btn.classList.add("selected");
        if (st.submitted) {
          if (origIdx === item.ans) btn.classList.add("correct");
          else if (origIdx === picked) btn.classList.add("wrong");
        }
        btn.innerHTML = `<span class="opt-letter">${LETTERS[dispIdx]}</span><span>${opts[origIdx]}</span>`;
        btn.addEventListener("click", () => {
          if (st.submitted) return;
          st.mcq[idx] = origIdx;
          ctx.saveProgress();
          renderExam();
        });
        optGrid.appendChild(btn);
      });
      mcqBox.appendChild(card);
    });

    // Part 2 Essays
    essayBox.innerHTML = "";
    (ex.essays || []).forEach((es, eIdx) => {
      const rubric = es.rubric || [];
      let earned = 0;
      rubric.forEach((_, rIdx) => {
        if (st.rubric[`${eIdx}_${rIdx}`]) earned++;
      });

      const wrap = document.createElement("div");
      wrap.className = "mcq-card";
      wrap.innerHTML = `
        <div class="mcq-head">
          <h4 style="margin:0;font-size:1.02rem;">${es.title}</h4>
          <span class="badge badge-success sh-es-earned">Self-Graded: ${earned} / ${rubric.length}</span>
        </div>
        <div class="mcq-q" style="font-weight:500;">${es.prompt}</div>
        <details class="sh-example">
          <summary>Show Model Solution &amp; ${rubric.length}-Mark Grading Rubric</summary>
          <div class="sh-example-body">
            <ol class="step-list">${(es.solution || []).map((s) => `<li>${s}</li>`).join("")}</ol>
            <div class="rubric-box">
              <div style="font-weight:700;font-size:0.84rem;margin-bottom:6px;">✅ Self-Grade Your Written Work (1 mark each):</div>
              <div class="sh-rubric-list"></div>
            </div>
          </div>
        </details>
      `;

      const rList = wrap.querySelector(".sh-rubric-list");
      rubric.forEach((rText, rIdx) => {
        const key = `${eIdx}_${rIdx}`;
        const checked = !!st.rubric[key];
        const row = document.createElement("div");
        row.className = "rubric-line";
        row.innerHTML = `<label><input type="checkbox" ${checked ? "checked" : ""}/><span>${rText}</span></label><span class="mono" style="font-size:0.78rem;font-weight:700;">+1</span>`;
        row.querySelector("input").addEventListener("change", (ev) => {
          st.rubric[key] = ev.target.checked;
          ctx.saveProgress();
          updateHeader();
          const nextEarned = rubric.filter((_, i) => st.rubric[`${eIdx}_${i}`]).length;
          wrap.querySelector(".sh-es-earned").textContent = `Self-Graded: ${nextEarned} / ${rubric.length}`;
        });
        rList.appendChild(row);
      });
      essayBox.appendChild(wrap);
    });

    updateHeader();
    renderMath(panel);
  }

  timerBtn.addEventListener("click", () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
      timerBtn.textContent = "Resume Timer";
    } else {
      timerBtn.textContent = "Pause Timer";
      timerInterval = setInterval(() => {
        if (timerSeconds > 0) {
          timerSeconds--;
          timerDisplay.textContent = formatTime(timerSeconds);
        } else {
          clearInterval(timerInterval);
          timerInterval = null;
          timerBtn.textContent = "Time Up!";
        }
      }, 1000);
    }
  });

  panel.querySelectorAll(".sh-exam-tabs .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      panel.querySelectorAll(".sh-exam-tabs .pill-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentExamId = btn.dataset.exam;
      renderExam();
    });
  });

  panel.querySelector(".sh-grade-btn").addEventListener("click", () => {
    const st = ensureExamState(currentExamId);
    st.submitted = true;
    ctx.saveProgress();
    renderExam();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  panel.querySelector(".sh-reset-exam-btn").addEventListener("click", () => {
    ctx.progress.exams[currentExamId] = { mcq: {}, submitted: false, rubric: {} };
    timerSeconds = (getExam().timerMinutes || defaultMinutes) * 60;
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    timerBtn.textContent = "Start Timer";
    timerDisplay.textContent = formatTime(timerSeconds);
    ctx.saveProgress();
    renderExam();
  });

  renderExam();
  return { refresh: renderExam };
}
