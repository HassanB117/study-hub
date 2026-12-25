/* ==========================================================================
   Study Hub — Mode: Study Notes (Sidebar + Chapters + Ready-to-Use Blocks)
   ========================================================================== */

import { renderBlocks, accentClass, badgeClass } from "../blocks.js";
import { renderMath } from "../math.js";

export function initNotesMode(panel, ctx) {
  const chapters = ctx.course.chapters || [];
  if (!chapters.length) return null;

  let currentChapterId = chapters[0].id;
  const parts = ctx.course.parts || [];

  panel.innerHTML = `
    <div class="notes-layout">
      <aside class="chapter-sidebar" aria-label="Chapter List">
        <div class="sidebar-header">
          <h2>Chapters</h2>
          <button type="button" class="text-btn sh-reset-progress-btn" title="Reset saved course progress">Reset</button>
        </div>
        <div class="sh-sidebar-groups"></div>
      </aside>
      <article class="chapter-content sh-chapter-content"></article>
    </div>
  `;

  const sidebarGroups = panel.querySelector(".sh-sidebar-groups");
  const contentEl = panel.querySelector(".sh-chapter-content");

  panel.querySelector(".sh-reset-progress-btn").addEventListener("click", () => {
    ctx.resetCourse?.();
  });

  function getChapterPart(ch) {
    return parts.find((p) => p.id === ch.part);
  }

  function getChapterAccent(ch) {
    if (ch.accent) return ch.accent;
    const part = getChapterPart(ch);
    return part?.accent || "a";
  }

  function renderSidebar() {
    sidebarGroups.innerHTML = "";

    const renderGroup = (label, accent, list) => {
      const grp = document.createElement("div");
      grp.className = "part-group";
      if (label) {
        grp.innerHTML = `<div class="part-label ${accentClass(accent)}">${label}</div>`;
      }
      const listEl = document.createElement("div");
      listEl.className = "chapter-list";

      list.forEach((ch) => {
        const done = (ctx.progress.masteredChapters || []).includes(ch.id);
        const acc = getChapterAccent(ch);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `chapter-btn ${accentClass(acc)}${ch.id === currentChapterId ? " active" : ""}`;
        const numLabel = ch.number !== undefined ? `Ch.${ch.number}` : ch.shortCode || "•";
        const meta =
          ch.meta ||
          `${(ch.sections || []).length} ${(ch.sections || []).length === 1 ? "section" : "sections"}`;

        btn.innerHTML = `
          <span class="ch-num">${numLabel}</span>
          <span class="ch-title-wrap">
            <span class="ch-title">${ch.shortTitle || ch.title}</span>
            <span class="ch-meta">${meta}</span>
          </span>
          <span class="ch-check">${done ? "✅" : ""}</span>
        `;
        btn.addEventListener("click", () => {
          currentChapterId = ch.id;
          renderSidebar();
          renderChapter();
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
        listEl.appendChild(btn);
      });

      grp.appendChild(listEl);
      sidebarGroups.appendChild(grp);
    };

    if (parts.length) {
      parts.forEach((p) => {
        const list = chapters.filter((ch) => ch.part === p.id);
        if (list.length) renderGroup(p.label, p.accent, list);
      });
      const ungrouped = chapters.filter((ch) => !ch.part || !parts.some((p) => p.id === ch.part));
      if (ungrouped.length) renderGroup("Other", "a", ungrouped);
    } else {
      renderGroup(null, "a", chapters);
    }
  }

  function renderChapter() {
    const idx = chapters.findIndex((c) => c.id === currentChapterId);
    const ch = chapters[idx] || chapters[0];
    const prevCh = chapters[idx - 1];
    const nextCh = chapters[idx + 1];
    const isMastered = (ctx.progress.masteredChapters || []).includes(ch.id);
    const acc = getChapterAccent(ch);
    const part = getChapterPart(ch);
    const chMcqs = (ctx.course.mcqs || []).filter((q) => q.ch === ch.id);

    contentEl.innerHTML = "";

    // Hero
    const hero = document.createElement("div");
    hero.className = `chapter-hero ${accentClass(acc)}`;
    hero.innerHTML = `
      <div class="hero-top">
        <div>
          ${part ? `<span class="${badgeClass(acc)}">${part.label}</span>` : ch.badge ? `<span class="${badgeClass(acc)}">${ch.badge}</span>` : ""}
          <h2>${ch.title}</h2>
          ${ch.subtitle ? `<p class="hero-desc">${ch.subtitle}</p>` : ""}
          ${ch.excluded ? `<div style="margin-top:6px;"><span class="badge badge-danger">${ch.excluded}</span></div>` : ""}
        </div>
        <div class="hero-actions">
          <button type="button" class="btn ${isMastered ? "btn-success" : "btn-secondary"} sh-mastery-btn">
            ${isMastered ? "✅ Chapter Mastered" : "⬜ Mark Chapter Mastered"}
          </button>
          ${chMcqs.length ? `<button type="button" class="btn btn-primary sh-quiz-ch-btn">Quiz ${ch.number !== undefined ? `Ch.${ch.number}` : "Chapter"} (${chMcqs.length} MCQs)</button>` : ""}
        </div>
      </div>
    `;

    hero.querySelector(".sh-mastery-btn").addEventListener("click", () => {
      const list = ctx.progress.masteredChapters || [];
      ctx.progress.masteredChapters = list.includes(ch.id)
        ? list.filter((id) => id !== ch.id)
        : [...list, ch.id];
      ctx.saveProgress();
      renderSidebar();
      renderChapter();
    });

    const quizBtn = hero.querySelector(".sh-quiz-ch-btn");
    if (quizBtn) {
      quizBtn.addEventListener("click", () => {
        ctx.modes.mcq?.filterByChapter?.(ch.id);
        ctx.switchMode("mcq");
      });
    }

    contentEl.appendChild(hero);

    // Sections
    (ch.sections || []).forEach((sec) => {
      const card = document.createElement("section");
      card.className = "study-card";

      const badgeText = sec.badge || "";
      const bCls = sec.badgeAccent
        ? badgeClass(sec.badgeAccent)
        : badgeText.includes("Trap")
        ? "badge badge-trap"
        : badgeText.includes("Highlight") || badgeText.includes("Guaranteed")
        ? "badge badge-hl"
        : badgeClass(acc);

      if (sec.title || badgeText) {
        const header = document.createElement("div");
        header.className = "study-card-header";
        header.innerHTML = `
          <h3>${sec.title || ""}</h3>
          ${badgeText ? `<span class="${bCls}">${badgeText}</span>` : ""}
        `;
        card.appendChild(header);
      }

      if (sec.blocks?.length) {
        card.appendChild(renderBlocks(sec.blocks, ctx));
      } else if (sec.html) {
        const body = document.createElement("div");
        body.innerHTML = sec.html;
        card.appendChild(body);
      }

      contentEl.appendChild(card);
    });

    // Direct chapter-level blocks (optional shorthand)
    if (ch.blocks?.length) {
      contentEl.appendChild(renderBlocks(ch.blocks, ctx));
    }

    // Footer Prev/Next Navigation
    const nav = document.createElement("div");
    nav.className = "chapter-footer-nav";
    const leftDiv = document.createElement("div");
    const rightDiv = document.createElement("div");

    if (prevCh) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-secondary";
      btn.textContent = `← ${prevCh.number !== undefined ? `Ch.${prevCh.number}: ` : ""}${prevCh.shortTitle || prevCh.title}`;
      btn.addEventListener("click", () => openChapter(prevCh.id));
      leftDiv.appendChild(btn);
    }

    if (nextCh) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primary";
      btn.textContent = `Next: ${nextCh.number !== undefined ? `Ch.${nextCh.number}: ` : ""}${nextCh.shortTitle || nextCh.title} →`;
      btn.addEventListener("click", () => openChapter(nextCh.id));
      rightDiv.appendChild(btn);
    } else if (ctx.modes.exams || ctx.course.mcqConfig?.quickMockCount) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-accent";
      btn.textContent = "🎯 Ready for a Mock Exam →";
      btn.addEventListener("click", () => {
        if (ctx.course.mockExams?.length) {
          ctx.switchMode("exams");
        } else {
          ctx.switchMode("mcq");
          ctx.modes.mcq?.startQuickMock?.();
        }
      });
      rightDiv.appendChild(btn);
    }

    nav.appendChild(leftDiv);
    nav.appendChild(rightDiv);
    contentEl.appendChild(nav);

    renderMath(contentEl);
  }

  function openChapter(chId) {
    if (!chapters.some((c) => c.id === chId)) return;
    currentChapterId = chId;
    renderSidebar();
    renderChapter();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  renderSidebar();
  renderChapter();

  return {
    openChapter,
    getCurrentChapter: () => chapters.find((c) => c.id === currentChapterId) || chapters[0] || null,
    refresh: () => {
      renderSidebar();
      renderChapter();
    }
  };
}
