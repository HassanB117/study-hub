/* ==========================================================================
   Study Hub — Ready-to-Use Declarative Content Object Renderer
   Supported block types:
     - text          { type: "text", body }
     - callout       { type: "callout", variant, title?, body?, items?, rtl? }
     - trap          { type: "trap", title?, body }
     - compare       { type: "compare", columns?, cards: [{ title, accent?, body?, items? }] }
     - table         { type: "table", headers: [], rows: [[]], caption? }
     - pills         { type: "pills", title?, items: [] }
     - formula-list  { type: "formula-list", badge?, accent?, title, rows: [{ name, formula }] }
     - example       { type: "example", title, badge?, accent?, intro?, body?, steps?: [], blocks?: [], open? }
     - flow          { type: "flow", title?, steps: [{ title, body }] }
     - stat-grid     { type: "stat-grid", items: [{ label, value, highlight? }] }
     - checklist     { type: "checklist", title?, subtitle?, groups: [{ id, label, accent?, items: [{ id, text }] }] }
     - grid          { type: "grid", columns?: 2|3, items: [ ...blocks ] }
     - widget        { type: "widget", name, title?, subtitle? }
     - html          { type: "html", content } (legacy/custom diagram escape hatch)
   ========================================================================== */

import { renderMath } from "./math.js";

export const VALID_BLOCK_TYPES = [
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
];

export function accentClass(accent) {
  if (accent === "b" || accent === "B" || accent === "teal" || accent === "ch5") return "accent-b";
  if (accent === "c" || accent === "C" || accent === "amber" || accent === "ch6") return "accent-c";
  if (accent === "d" || accent === "D" || accent === "purple") return "accent-d";
  if (accent === "warn") return "accent-warn";
  if (accent === "hl" || accent === "highlight") return "accent-hl";
  if (accent === "green" || accent === "success") return "accent-green";
  if (accent === "red" || accent === "danger") return "accent-red";
  return "accent-a";
}

export function badgeClass(accent) {
  if (accent === "b" || accent === "B" || accent === "teal" || accent === "ch5") return "badge badge-b";
  if (accent === "c" || accent === "C" || accent === "amber" || accent === "ch6") return "badge badge-c";
  if (accent === "d" || accent === "D" || accent === "purple") return "badge badge-d";
  if (accent === "success" || accent === "green") return "badge badge-success";
  if (accent === "danger" || accent === "red") return "badge badge-danger";
  if (accent === "trap" || accent === "warn") return "badge badge-trap";
  if (accent === "hl" || accent === "highlight") return "badge badge-hl";
  return "badge badge-a";
}

function renderListItems(items = []) {
  if (!items || !items.length) return "";
  return `<ul class="clean-list">${items.map((it) => `<li>${it}</li>`).join("")}</ul>`;
}

/**
 * Render a single block into a DOM Node (or DocumentFragment).
 * `ctx` provides { progress, saveProgress, widgets, onChecklistChange }.
 */
export function renderBlock(block, ctx = {}) {
  if (!block || !block.type) return document.createTextNode("");

  switch (block.type) {
    case "text": {
      const div = document.createElement("div");
      div.className = block.rtl ? "rtl-box" : "";
      div.innerHTML = block.body || "";
      return div;
    }

    case "callout": {
      const div = document.createElement("div");
      const variant = block.variant || "info";
      div.className = `sh-callout variant-${variant}${block.rtl ? " rtl-box" : ""}`;
      div.innerHTML = `
        ${block.title ? `<h4>${block.title}</h4>` : ""}
        ${block.body ? `<p style="margin:0${block.items?.length ? " 0 8px" : ""};">${block.body}</p>` : ""}
        ${renderListItems(block.items)}
      `;
      return div;
    }

    case "trap": {
      const div = document.createElement("div");
      div.className = "sh-trap";
      const label = block.title || "⚠️ Exam Trap:";
      div.innerHTML = `<strong>${label}</strong> ${block.body || ""}`;
      return div;
    }

    case "compare": {
      const cols = block.columns === 3 ? "sh-grid-3" : "sh-grid-2";
      const wrap = document.createElement("div");
      wrap.className = cols;
      (block.cards || []).forEach((c) => {
        const card = document.createElement("div");
        card.className = `mini-box ${accentClass(c.accent)}`;
        card.innerHTML = `
          ${c.title ? `<h4>${c.title}</h4>` : ""}
          ${c.body ? `<p style="margin:0${c.items?.length ? " 0 8px" : ""};">${c.body}</p>` : ""}
          ${renderListItems(c.items)}
        `;
        wrap.appendChild(card);
      });
      return wrap;
    }

    case "table": {
      const wrap = document.createElement("div");
      wrap.className = "table-wrap";
      const headers = (block.headers || []).map((h) => `<th>${h}</th>`).join("");
      const rows = (block.rows || [])
        .map((r) => `<tr>${r.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
        .join("");
      wrap.innerHTML = `
        <table class="study-table">
          ${headers ? `<thead><tr>${headers}</tr></thead>` : ""}
          <tbody>${rows}</tbody>
        </table>
      `;
      return wrap;
    }

    case "pills": {
      const box = document.createElement("div");
      box.className = "mini-box";
      box.innerHTML = `
        ${block.title ? `<h4>${block.title}</h4>` : ""}
        <div class="pill-list">
          ${(block.items || []).map((it) => `<span class="pill-item">${it}</span>`).join("")}
        </div>
      `;
      return box;
    }

    case "formula-list": {
      const card = document.createElement("div");
      card.className = `sh-formula-card ${accentClass(block.accent)}`;
      const rowsHtml = (block.rows || [])
        .map(
          (r) => `
          <div class="formula-row">
            <span class="formula-name">${r.name}</span>
            <span>${r.formula}</span>
          </div>`
        )
        .join("");
      card.innerHTML = `
        ${block.badge ? `<span class="${badgeClass(block.accent)}">${block.badge}</span>` : ""}
        ${block.title ? `<h4>${block.title}</h4>` : ""}
        ${rowsHtml}
      `;
      return card;
    }

    case "example": {
      const det = document.createElement("details");
      det.className = "sh-example";
      if (block.open) det.open = true;

      const summary = document.createElement("summary");
      summary.innerHTML = `
        <span>
          ${block.badge ? `<span class="${badgeClass(block.accent)}" style="margin-right:8px;">${block.badge}</span>` : ""}
          ${block.title || "Worked Example"}
        </span>
      `;
      det.appendChild(summary);

      const body = document.createElement("div");
      body.className = "sh-example-body";
      if (block.intro) {
        const p = document.createElement("p");
        p.style.marginTop = "0";
        p.innerHTML = block.intro;
        body.appendChild(p);
      }
      if (block.body) {
        const div = document.createElement("div");
        div.innerHTML = block.body;
        body.appendChild(div);
      }
      if (block.steps?.length) {
        const ol = document.createElement("ol");
        ol.className = "step-list";
        ol.innerHTML = block.steps.map((s) => `<li>${s}</li>`).join("");
        body.appendChild(ol);
      }
      if (block.blocks?.length) {
        const inner = renderBlocks(block.blocks, ctx);
        body.appendChild(inner);
      }
      det.appendChild(body);
      return det;
    }

    case "flow": {
      const wrap = document.createElement("div");
      if (block.title) {
        const h = document.createElement("h4");
        h.style.margin = "0 0 10px";
        h.innerHTML = block.title;
        wrap.appendChild(h);
      }
      const grid = document.createElement("div");
      grid.className = "sh-flow-grid";
      (block.steps || []).forEach((st) => {
        const card = document.createElement("div");
        card.className = "sh-flow-card";
        card.innerHTML = `<h4>${st.title}</h4><div>${st.body}</div>`;
        grid.appendChild(card);
      });
      wrap.appendChild(grid);
      return wrap;
    }

    case "stat-grid": {
      const grid = document.createElement("div");
      grid.className = "stat-grid";
      (block.items || []).forEach((it) => {
        const tile = document.createElement("div");
        tile.className = `stat-tile${it.highlight ? " highlight" : ""}`;
        tile.innerHTML = `
          <span class="stat-lbl">${it.label}</span>
          <span class="stat-val">${it.value}</span>
        `;
        grid.appendChild(tile);
      });
      return grid;
    }

    case "checklist": {
      const wrap = document.createElement("div");
      wrap.className = "study-card";

      const renderInner = () => {
        wrap.innerHTML = `
          <div class="study-card-header">
            <div>
              <h3>${block.title || "✅ Mastery Checklist"}</h3>
              ${block.subtitle ? `<p class="muted-text" style="margin:4px 0 0;">${block.subtitle}</p>` : ""}
            </div>
            <button type="button" class="btn btn-secondary btn-sm sh-reset-checks">Reset Checklist</button>
          </div>
          <div class="sh-grid-3 sh-checklist-grid"></div>
        `;
        const grid = wrap.querySelector(".sh-checklist-grid");
        const checked = ctx.progress?.checked || {};

        (block.groups || []).forEach((grp) => {
          const col = document.createElement("div");
          col.className = "sh-checklist-col";
          const doneCount = (grp.items || []).filter((it) => checked[it.id]).length;
          col.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <span class="${badgeClass(grp.accent)}">${grp.label}</span>
              <span class="mono muted-text" style="font-size:0.78rem;">${doneCount}/${(grp.items || []).length}</span>
            </div>
          `;
          (grp.items || []).forEach((it) => {
            const isChecked = !!checked[it.id];
            const lbl = document.createElement("label");
            lbl.className = `check-item${isChecked ? " done" : ""}`;
            lbl.innerHTML = `<input type="checkbox" ${isChecked ? "checked" : ""}/><span>${it.text}</span>`;
            lbl.querySelector("input").addEventListener("change", (e) => {
              if (!ctx.progress.checked) ctx.progress.checked = {};
              ctx.progress.checked[it.id] = e.target.checked;
              ctx.saveProgress?.();
              renderInner();
              renderMath(wrap);
            });
            col.appendChild(lbl);
          });
          grid.appendChild(col);
        });

        wrap.querySelector(".sh-reset-checks").addEventListener("click", () => {
          ctx.progress.checked = {};
          ctx.saveProgress?.();
          renderInner();
          renderMath(wrap);
        });
      };

      renderInner();
      return wrap;
    }

    case "grid": {
      const cols = block.columns === 3 ? "sh-grid-3" : "sh-grid-2";
      const grid = document.createElement("div");
      grid.className = cols;
      (block.items || []).forEach((child) => {
        grid.appendChild(renderBlock(child, ctx));
      });
      return grid;
    }

    case "widget": {
      const host = document.createElement("div");
      host.className = "sh-widget-host";
      const widgetFn = ctx.widgets?.[block.name];
      if (typeof widgetFn === "function") {
        widgetFn(host, { block, renderMath, ...ctx });
      } else {
        host.innerHTML = `
          <div class="sh-callout variant-warn">
            <strong>Widget "${block.name}" not loaded.</strong>
            Register it in the course's HTML file via <code>mountCourse(dataUrl, { widgets: { "${block.name}": fn } })</code>.
          </div>
        `;
      }
      return host;
    }

    case "html": {
      const div = document.createElement("div");
      div.innerHTML = block.content || "";
      return div;
    }

    default: {
      const div = document.createElement("div");
      div.className = "sh-callout variant-warn";
      div.textContent = `Unknown block type: ${block.type}`;
      return div;
    }
  }
}

export function renderBlocks(blocks = [], ctx = {}) {
  const stack = document.createElement("div");
  stack.className = "sh-blocks-stack";
  blocks.forEach((b) => stack.appendChild(renderBlock(b, ctx)));
  return stack;
}

/**
 * Extract plain searchable text from a block array (for Global Live Search).
 */
export function extractBlocksText(blocks = []) {
  const chunks = [];
  const strip = (s) => String(s || "").replace(/<[^>]+>/g, " ");
  const walk = (b) => {
    if (!b) return;
    if (b.title) chunks.push(strip(b.title));
    if (b.body) chunks.push(strip(b.body));
    if (b.intro) chunks.push(strip(b.intro));
    if (b.content) chunks.push(strip(b.content));
    if (Array.isArray(b.items)) {
      b.items.forEach((it) => {
        if (typeof it === "string") chunks.push(strip(it));
        else if (it && typeof it === "object") {
          if (it.type) walk(it);
          else chunks.push(strip(it.label), strip(it.value), strip(it.text));
        }
      });
    }
    if (Array.isArray(b.cards)) {
      b.cards.forEach((c) => {
        chunks.push(strip(c.title), strip(c.body));
        (c.items || []).forEach((it) => chunks.push(strip(it)));
      });
    }
    if (Array.isArray(b.headers)) chunks.push(...b.headers.map(strip));
    if (Array.isArray(b.rows)) {
      b.rows.forEach((r) => {
        if (Array.isArray(r)) chunks.push(...r.map(strip));
        else if (r && typeof r === "object") chunks.push(strip(r.name), strip(r.formula));
      });
    }
    if (Array.isArray(b.steps)) {
      b.steps.forEach((s) => {
        if (typeof s === "string") chunks.push(strip(s));
        else chunks.push(strip(s.title), strip(s.body));
      });
    }
    if (Array.isArray(b.blocks)) b.blocks.forEach(walk);
  };
  blocks.forEach(walk);
  return chunks.join(" ").replace(/\s+/g, " ").trim();
}
