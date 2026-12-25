/* ==========================================================================
   Study Hub — Mode: Night-Before Cram Sheet (Printable 1-Page Review)
   ========================================================================== */

import { renderBlocks } from "../blocks.js";
import { renderMath } from "../math.js";

export function initCramMode(panel, ctx) {
  const cram = ctx.course.cram;
  if (!cram) return null;

  const title = cram.title || "Night-Before 1-Page Cram Sheet";
  const subtitle = cram.subtitle || "High-yield facts, formulas, and exam traps to skim right before the exam.";

  panel.innerHTML = `
    <div class="section-banner">
      <div>
        <h2>${title}</h2>
        <p>${subtitle}</p>
      </div>
      <button type="button" class="btn btn-secondary sh-cram-print">🖨️ Print / Save PDF</button>
    </div>
    <div class="cram-grid sh-cram-grid"></div>
  `;

  panel.querySelector(".sh-cram-print").addEventListener("click", () => window.print());
  const grid = panel.querySelector(".sh-cram-grid");

  if (typeof cram === "string") {
    grid.innerHTML = cram;
  } else if (cram.html) {
    grid.innerHTML = cram.html;
  } else if (Array.isArray(cram.cards)) {
    cram.cards.forEach((c) => {
      const card = document.createElement("div");
      card.className = `cram-card${c.fullSpan ? " full-span" : ""}${c.variant === "alert" ? " omr-alert" : ""}`;
      if (c.title) {
        const h3 = document.createElement("h3");
        h3.innerHTML = c.title;
        card.appendChild(h3);
      }
      if (c.blocks?.length) {
        card.appendChild(renderBlocks(c.blocks, ctx));
      } else if (c.html) {
        const div = document.createElement("div");
        div.innerHTML = c.html;
        card.appendChild(div);
      }
      grid.appendChild(card);
    });
  }

  renderMath(grid);
  return { refresh: () => renderMath(grid) };
}
