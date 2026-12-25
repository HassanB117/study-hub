/* ==========================================================================
   Study Hub — Mode: Overview & Master Blueprint
   ========================================================================== */

import { renderBlocks, badgeClass } from "../blocks.js";
import { renderMath } from "../math.js";

export function initOverviewMode(panel, ctx) {
  const ov = ctx.course.overview;
  if (!ov) return null;

  panel.innerHTML = "";

  // Hero Blueprint Card
  if (ov.hero) {
    const h = ov.hero;
    const heroEl = document.createElement("div");
    heroEl.className = `overview-hero${h.noteBox ? "" : " single-col"}`;

    const statsHtml = (h.stats || [])
      .map(
        (s) => `
        <div class="overview-stat">
          <div class="num">${s.num}</div>
          <div class="lbl">${s.label}</div>
        </div>`
      )
      .join("");

    const exclHtml = (h.excluded || [])
      .map((ex) => `<span class="badge badge-danger">${ex}</span>`)
      .join("");

    const noteHtml = h.noteBox
      ? `<div class="prof-box${h.noteBox.rtl ? " rtl-box" : ""}">
           ${h.noteBox.title ? `<div class="title">${h.noteBox.title}</div>` : ""}
           <div>${h.noteBox.body || ""}</div>
         </div>`
      : "";

    heroEl.innerHTML = `
      <div>
        <h2>${h.title || ctx.course.title}</h2>
        ${h.subtitle ? `<p>${h.subtitle}</p>` : ""}
        ${statsHtml ? `<div class="overview-stats">${statsHtml}</div>` : ""}
        ${exclHtml ? `<div class="excl-strip">${exclHtml}</div>` : ""}
      </div>
      ${noteHtml}
    `;
    panel.appendChild(heroEl);
  }

  // Optional sections with ready-to-use blocks
  (ov.sections || []).forEach((sec) => {
    if (sec.title) {
      const head = document.createElement("div");
      head.style.cssText =
        "display:flex;justify-content:space-between;align-items:center;gap:12px;margin:22px 0 12px;flex-wrap:wrap;";
      head.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <h2 style="margin:0;font-size:1.25rem;">${sec.title}</h2>
          ${sec.badge ? `<span class="${badgeClass(sec.badgeAccent)}">${sec.badge}</span>` : ""}
        </div>
        ${sec.printable ? `<button type="button" class="btn btn-secondary btn-sm no-print sh-print-btn">🖨️ Print / Save PDF</button>` : ""}
      `;
      const printBtn = head.querySelector(".sh-print-btn");
      if (printBtn) printBtn.addEventListener("click", () => window.print());
      panel.appendChild(head);
    }

    if (sec.card) {
      const card = document.createElement("div");
      card.className = "study-card";
      card.style.marginBottom = "18px";
      if (sec.subtitle) {
        const p = document.createElement("p");
        p.className = "muted-text";
        p.style.margin = "0 0 12px";
        p.innerHTML = sec.subtitle;
        card.appendChild(p);
      }
      card.appendChild(renderBlocks(sec.blocks || [], ctx));
      panel.appendChild(card);
    } else {
      const wrap = document.createElement("div");
      wrap.style.marginBottom = "18px";
      wrap.appendChild(renderBlocks(sec.blocks || [], ctx));
      panel.appendChild(wrap);
    }
  });

  if (ov.blocks?.length) {
    panel.appendChild(renderBlocks(ov.blocks, ctx));
  }

  renderMath(panel);
  return { refresh: () => renderMath(panel) };
}
