/* ==========================================================================
   Study Hub — Interactive Docked Study Whiteboard
   Opens docked on the right side while smoothly shifting the entire page left.
   Features:
     - Vector stroke & shape engine (Pen, Highlighter, Arrow, Line, Rect, Circle, Text, Stroke Eraser, Pan)
     - Smooth Bézier ink with stylus pressure support & Retina DPR rendering
     - Infinite pan (Hand tool, Space+drag, mouse wheel) + zoom (Ctrl+wheel)
     - Smart Auto-Ink that adapts automatically between Light & Dark themes
     - Paper backgrounds: Dot Grid, Square Grid, Ruled Lines, Blank
     - Multi-page scratchpad auto-saved per course in localStorage
     - Full Undo / Redo stack (including Clear Page) + Resizable left edge + PNG Export
   ========================================================================== */

const WB_WIDTH_KEY = "studyhub:v1:wb:width";
const WB_DATA_PREFIX = "studyhub:v1:wb:data:";
const DEFAULT_WIDTH = 480;
const MIN_WIDTH = 320;

const PALETTE = [
  { id: "auto", label: "Auto Ink (adapts to theme)", light: "#0f172a", dark: "#f1f5f9" },
  { id: "blue", label: "Blue", light: "#2563eb", dark: "#60a5fa" },
  { id: "teal", label: "Teal", light: "#0d9488", dark: "#2dd4bf" },
  { id: "red", label: "Red", light: "#dc2626", dark: "#f87171" },
  { id: "amber", label: "Amber", light: "#d97706", dark: "#fbbf24" },
  { id: "purple", label: "Purple", light: "#7c3aed", dark: "#a78bfa" }
];

const SIZES = [
  { id: "s", label: "Fine", px: 2.2 },
  { id: "m", label: "Medium", px: 4.2 },
  { id: "l", label: "Thick", px: 7.5 }
];

const GRIDS = [
  { id: "dots", label: "Dots", icon: "⁘" },
  { id: "grid", label: "Grid", icon: "⊞" },
  { id: "lined", label: "Lines", icon: "☰" },
  { id: "blank", label: "Blank", icon: "▭" }
];

const TOOLS = [
  { id: "pen", label: "Pen (P)", icon: "✏️" },
  { id: "highlighter", label: "Highlighter (H)", icon: "🖍️" },
  { id: "arrow", label: "Arrow (A)", icon: "↗" },
  { id: "line", label: "Line (L)", icon: "╱" },
  { id: "rect", label: "Rectangle (R)", icon: "▢" },
  { id: "ellipse", label: "Circle (O)", icon: "◯" },
  { id: "text", label: "Text (T)", icon: "T" },
  { id: "eraser", label: "Stroke Eraser (E)", icon: "⌫" },
  { id: "pan", label: "Pan Canvas (Space)", icon: "✋" }
];

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function isDark() {
  return document.documentElement.getAttribute("data-theme") === "dark";
}

function resolveColor(colorId, darkOverride = null) {
  const entry = PALETTE.find((c) => c.id === colorId) || PALETTE[0];
  const dark = darkOverride === null ? isDark() : !!darkOverride;
  return dark ? entry.dark : entry.light;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hitTestObject(obj, wx, wy, radius) {
  const r = Math.max(radius, (obj.size || 3) * 1.4);
  if (obj.type === "pen" || obj.type === "highlighter") {
    const pts = obj.points || [];
    if (pts.length === 1) return Math.hypot(wx - pts[0].x, wy - pts[0].y) <= r;
    for (let i = 1; i < pts.length; i++) {
      if (distToSegment(wx, wy, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= r) return true;
    }
    return false;
  }
  if (obj.type === "line" || obj.type === "arrow") {
    return distToSegment(wx, wy, obj.x1, obj.y1, obj.x2, obj.y2) <= r;
  }
  if (obj.type === "rect") {
    const x1 = Math.min(obj.x, obj.x + obj.w);
    const x2 = Math.max(obj.x, obj.x + obj.w);
    const y1 = Math.min(obj.y, obj.y + obj.h);
    const y2 = Math.max(obj.y, obj.y + obj.h);
    const nearLeft = distToSegment(wx, wy, x1, y1, x1, y2) <= r;
    const nearRight = distToSegment(wx, wy, x2, y1, x2, y2) <= r;
    const nearTop = distToSegment(wx, wy, x1, y1, x2, y1) <= r;
    const nearBottom = distToSegment(wx, wy, x1, y2, x2, y2) <= r;
    return nearLeft || nearRight || nearTop || nearBottom;
  }
  if (obj.type === "ellipse") {
    const cx = obj.x + obj.w / 2;
    const cy = obj.y + obj.h / 2;
    const rx = Math.max(4, Math.abs(obj.w) / 2);
    const ry = Math.max(4, Math.abs(obj.h) / 2);
    const norm = Math.hypot((wx - cx) / rx, (wy - cy) / ry);
    const tol = r / Math.min(rx, ry);
    return Math.abs(norm - 1) <= Math.max(0.18, tol);
  }
  if (obj.type === "text") {
    const lines = String(obj.text || "").split("\n");
    const fontSize = obj.fontSize || 17;
    const maxLen = Math.max(...lines.map((l) => l.length), 1);
    const bw = Math.max(48, maxLen * fontSize * 0.62);
    const bh = lines.length * fontSize * 1.38;
    return wx >= obj.x - r && wx <= obj.x + bw + r && wy >= obj.y - r && wy <= obj.y + bh + r;
  }
  return false;
}

function snapEndpoint(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const angle = Math.atan2(dy, dx);
  const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  const len = Math.hypot(dx, dy);
  return { x: x1 + Math.cos(snapped) * len, y: y1 + Math.sin(snapped) * len };
}

function drawGridBackground(ctx, width, height, view, gridType, dark) {
  ctx.fillStyle = dark ? "#0e1628" : "#fdfefe";
  ctx.fillRect(0, 0, width, height);
  if (gridType === "blank") return;

  const spacing = 26 * view.scale;
  if (spacing < 8) return;

  const offsetX = ((view.tx % spacing) + spacing) % spacing;
  const offsetY = ((view.ty % spacing) + spacing) % spacing;

  ctx.save();
  if (gridType === "dots") {
    ctx.fillStyle = dark ? "rgba(148, 163, 184, 0.22)" : "rgba(100, 116, 139, 0.24)";
    const dotR = Math.max(1, Math.min(1.6, view.scale * 1.15));
    for (let x = offsetX; x < width; x += spacing) {
      for (let y = offsetY; y < height; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (gridType === "grid") {
    ctx.strokeStyle = dark ? "rgba(148, 163, 184, 0.1)" : "rgba(100, 116, 139, 0.13)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < width; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = offsetY; y < height; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  } else if (gridType === "lined") {
    const lineStep = 32 * view.scale;
    const ly0 = ((view.ty % lineStep) + lineStep) % lineStep;
    ctx.strokeStyle = dark ? "rgba(96, 165, 250, 0.13)" : "rgba(37, 99, 235, 0.13)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = ly0; y < height; y += lineStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawObject(ctx, obj, darkOverride = null) {
  ctx.save();
  const strokeColor = resolveColor(obj.color, darkOverride);
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (obj.type === "highlighter") {
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = (obj.size || 4) * 4.2;
    drawSmoothPath(ctx, obj.points || []);
  } else if (obj.type === "pen") {
    ctx.lineWidth = obj.size || 3;
    drawSmoothPath(ctx, obj.points || []);
  } else if (obj.type === "line" || obj.type === "arrow") {
    ctx.lineWidth = obj.size || 3;
    ctx.beginPath();
    ctx.moveTo(obj.x1, obj.y1);
    ctx.lineTo(obj.x2, obj.y2);
    ctx.stroke();

    if (obj.type === "arrow") {
      const angle = Math.atan2(obj.y2 - obj.y1, obj.x2 - obj.x1);
      const headLen = Math.max(11, (obj.size || 3) * 3.8);
      ctx.beginPath();
      ctx.moveTo(obj.x2, obj.y2);
      ctx.lineTo(obj.x2 - headLen * Math.cos(angle - Math.PI / 6), obj.y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(obj.x2, obj.y2);
      ctx.lineTo(obj.x2 - headLen * Math.cos(angle + Math.PI / 6), obj.y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
  } else if (obj.type === "rect") {
    ctx.lineWidth = obj.size || 3;
    ctx.strokeRect(obj.x, obj.y, obj.w, obj.h);
  } else if (obj.type === "ellipse") {
    ctx.lineWidth = obj.size || 3;
    const cx = obj.x + obj.w / 2;
    const cy = obj.y + obj.h / 2;
    const rx = Math.abs(obj.w) / 2;
    const ry = Math.abs(obj.h) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (obj.type === "text") {
    const fontSize = obj.fontSize || 17;
    ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
    ctx.textBaseline = "top";
    const lines = String(obj.text || "").split("\n");
    lines.forEach((line, idx) => {
      ctx.fillText(line, obj.x, obj.y + idx * fontSize * 1.38);
    });
  }

  ctx.restore();
}

function drawSmoothPath(ctx, pts) {
  if (!pts.length) return;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

function loadBoardState(scopeId) {
  try {
    const raw = localStorage.getItem(`${WB_DATA_PREFIX}${scopeId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.pages) && parsed.pages.length) {
        return {
          pages: parsed.pages,
          pageIdx: Math.min(parsed.pageIdx || 0, parsed.pages.length - 1),
          grid: parsed.grid || "dots"
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { pages: [{ id: uid(), objects: [] }], pageIdx: 0, grid: "dots" };
}

function saveBoardState(scopeId, state) {
  try {
    localStorage.setItem(
      `${WB_DATA_PREFIX}${scopeId}`,
      JSON.stringify({ pages: state.pages, pageIdx: state.pageIdx, grid: state.grid })
    );
  } catch {
    // ignore storage quota errors
  }
}

function getSavedWidth() {
  try {
    const v = parseInt(localStorage.getItem(WB_WIDTH_KEY), 10);
    if (v >= MIN_WIDTH && v <= 1200) return v;
  } catch {
    // ignore
  }
  return DEFAULT_WIDTH;
}

/**
 * Initialize the Study Hub Whiteboard docked panel and wire it to header toggle button(s).
 * @param {object} options - { scopeId, toggleBtn, onToast, onAskAI }
 */
export function initWhiteboard({ scopeId = "hub", toggleBtn = null, onToast = null, onAskAI = null } = {}) {
  // Remove any previously mounted drawer if re-initialized
  document.querySelector(".wb-drawer")?.remove();

  const board = loadBoardState(scopeId);
  let tool = "pen";
  let color = "auto";
  let sizeId = "m";
  let isOpen = false;
  let spaceHeld = false;

  // Per-session undo/redo stacks keyed by page id
  const historyMap = new Map();
  const getHistory = (pageId) => {
    if (!historyMap.has(pageId)) historyMap.set(pageId, { undo: [], redo: [] });
    return historyMap.get(pageId);
  };
  const currentPage = () => board.pages[board.pageIdx];

  // Camera view state (pan + zoom)
  const view = { tx: 0, ty: 0, scale: 1 };

  // Apply persisted width CSS variable
  let panelWidth = Math.min(getSavedWidth(), Math.max(MIN_WIDTH, Math.floor(window.innerWidth * 0.72)));
  document.documentElement.style.setProperty("--wb-width", `${panelWidth}px`);

  // Build docked drawer DOM
  const drawer = document.createElement("aside");
  drawer.className = "wb-drawer no-print";
  drawer.setAttribute("aria-label", "Interactive Whiteboard");
  drawer.setAttribute("aria-hidden", "true");

  drawer.innerHTML = `
    <div class="wb-resizer" title="Drag to resize whiteboard (double-click to reset)" aria-hidden="true">
      <span class="wb-resizer-grip"></span>
    </div>

    <div class="wb-header">
      <div class="wb-title-group">
        <span class="wb-title">✏️ Whiteboard</span>
        <div class="wb-page-nav" title="Scratchpad pages (saved per course)">
          <button type="button" class="wb-mini-btn wb-prev-page" title="Previous page">‹</button>
          <span class="wb-page-indicator mono">1 / 1</span>
          <button type="button" class="wb-mini-btn wb-next-page" title="Next page">›</button>
          <button type="button" class="wb-mini-btn wb-add-page" title="New blank page">+</button>
          <button type="button" class="wb-mini-btn wb-del-page" title="Delete current page">×</button>
        </div>
      </div>

      <div class="wb-header-actions">
        ${onAskAI ? `<button type="button" class="wb-mini-btn wb-ask-ai-btn" title="Send this whiteboard page to AI Study Tutor">✨ Ask AI</button>` : ""}
        <button type="button" class="wb-mini-btn wb-grid-btn" title="Switch paper background">⁘</button>
        <button type="button" class="wb-mini-btn wb-export-btn" title="Download page as PNG">⬇ PNG</button>
        <button type="button" class="wb-mini-btn wb-close-btn" title="Close Whiteboard (Esc)">✕</button>
      </div>
    </div>

    <div class="wb-toolbar">
      <div class="wb-tool-group wb-tools">
        ${TOOLS.map(
          (t) =>
            `<button type="button" class="wb-tool-btn${t.id === tool ? " active" : ""}" data-tool="${t.id}" title="${t.label}">${t.icon}</button>`
        ).join("")}
      </div>

      <div class="wb-toolbar-row2">
        <div class="wb-colors" role="group" aria-label="Ink colors">
          ${PALETTE.map(
            (c) =>
              `<button type="button" class="wb-swatch${c.id === color ? " active" : ""}${c.id === "auto" ? " is-auto" : ""}" data-color="${c.id}" title="${c.label}" style="--swatch-light:${c.light};--swatch-dark:${c.dark};"></button>`
          ).join("")}
        </div>

        <div class="wb-sizes" role="group" aria-label="Stroke size">
          ${SIZES.map(
            (s) =>
              `<button type="button" class="wb-size-btn${s.id === sizeId ? " active" : ""}" data-size="${s.id}" title="${s.label}"><span style="width:${Math.round(s.px * 1.9 + 2)}px;height:${Math.round(s.px * 1.9 + 2)}px;"></span></button>`
          ).join("")}
        </div>

        <div class="wb-edit-actions">
          <button type="button" class="wb-mini-btn wb-undo-btn" title="Undo (Ctrl+Z)">↩</button>
          <button type="button" class="wb-mini-btn wb-redo-btn" title="Redo (Ctrl+Y)">↪</button>
          <button type="button" class="wb-mini-btn wb-clear-btn" title="Clear page">🧹</button>
          <button type="button" class="wb-mini-btn wb-zoom-btn mono" title="Click to reset zoom & position">100%</button>
        </div>
      </div>
    </div>

    <div class="wb-stage">
      <canvas class="wb-canvas"></canvas>
      <div class="wb-empty-hint">Draw equations, diagrams, or rough work here · Auto-saved per course</div>
    </div>
  `;

  document.body.appendChild(drawer);

  const stage = drawer.querySelector(".wb-stage");
  const canvas = drawer.querySelector(".wb-canvas");
  const ctx = canvas.getContext("2d");
  const emptyHint = drawer.querySelector(".wb-empty-hint");
  const pageIndicator = drawer.querySelector(".wb-page-indicator");
  const delPageBtn = drawer.querySelector(".wb-del-page");
  const gridBtn = drawer.querySelector(".wb-grid-btn");
  const undoBtn = drawer.querySelector(".wb-undo-btn");
  const redoBtn = drawer.querySelector(".wb-redo-btn");
  const zoomBtn = drawer.querySelector(".wb-zoom-btn");
  const resizer = drawer.querySelector(".wb-resizer");

  let saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveBoardState(scopeId, board), 220);
  }

  function pushUndoSnapshot() {
    const p = currentPage();
    const h = getHistory(p.id);
    h.undo.push(JSON.stringify(p.objects));
    if (h.undo.length > 60) h.undo.shift();
    h.redo.length = 0;
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    const h = getHistory(currentPage().id);
    undoBtn.disabled = h.undo.length === 0;
    redoBtn.disabled = h.redo.length === 0;
  }

  function updatePageUi() {
    pageIndicator.textContent = `${board.pageIdx + 1} / ${board.pages.length}`;
    delPageBtn.disabled = board.pages.length <= 1;
    const g = GRIDS.find((x) => x.id === board.grid) || GRIDS[0];
    gridBtn.textContent = g.icon;
    gridBtn.title = `Paper: ${g.label} (click to switch)`;
    zoomBtn.textContent = `${Math.round(view.scale * 100)}%`;
    emptyHint.classList.toggle("hidden", currentPage().objects.length > 0);
    updateHistoryButtons();
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - view.tx) / view.scale,
      y: (sy - view.ty) / view.scale
    };
  }

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    render();
  }

  // Active interaction state
  let activeObj = null;
  let isDrawing = false;
  let isPanning = false;
  let panStart = null;
  let eraserCursor = null;
  let erasedDuringDrag = false;
  let preEraseSnapshot = null;
  let activeTextEditor = null;

  function render() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = canvas.width / dpr;
    const cssH = canvas.height / dpr;
    if (!cssW || !cssH) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    drawGridBackground(ctx, cssW, cssH, view, board.grid, isDark());

    ctx.save();
    ctx.translate(view.tx, view.ty);
    ctx.scale(view.scale, view.scale);

    const objs = currentPage().objects;
    for (let i = 0; i < objs.length; i++) {
      drawObject(ctx, objs[i]);
    }
    if (activeObj) {
      drawObject(ctx, activeObj);
    }
    ctx.restore();

    // Subtle eraser ring cursor while dragging
    if (eraserCursor) {
      ctx.save();
      ctx.strokeStyle = isDark() ? "rgba(248, 113, 113, 0.85)" : "rgba(220, 38, 38, 0.75)";
      ctx.fillStyle = isDark() ? "rgba(248, 113, 113, 0.14)" : "rgba(220, 38, 38, 0.1)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(eraserCursor.x, eraserCursor.y, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function updateCursor() {
    const activeTool = spaceHeld ? "pan" : tool;
    if (activeTool === "pan") canvas.style.cursor = isPanning ? "grabbing" : "grab";
    else if (activeTool === "text") canvas.style.cursor = "text";
    else if (activeTool === "eraser") canvas.style.cursor = "cell";
    else canvas.style.cursor = "crosshair";
  }

  function setTool(nextTool) {
    commitTextEditor();
    tool = nextTool;
    drawer.querySelectorAll(".wb-tool-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tool === tool);
    });
    updateCursor();
  }

  function getStrokeSize() {
    return (SIZES.find((s) => s.id === sizeId) || SIZES[1]).px;
  }

  function commitTextEditor() {
    if (!activeTextEditor) return;
    const { textarea, worldX, worldY, colorId, fontSize } = activeTextEditor;
    const val = textarea.value.trim();
    textarea.remove();
    activeTextEditor = null;
    if (val) {
      pushUndoSnapshot();
      currentPage().objects.push({
        id: uid(),
        type: "text",
        color: colorId,
        fontSize,
        x: worldX,
        y: worldY,
        text: val
      });
      updatePageUi();
      scheduleSave();
      render();
    }
  }

  function spawnTextEditor(sx, sy) {
    commitTextEditor();
    const w = screenToWorld(sx, sy);
    const fontSize = Math.round(14 + getStrokeSize() * 1.4);
    const ta = document.createElement("textarea");
    ta.className = "wb-text-input";
    ta.placeholder = "Type note... (Enter to place)";
    ta.rows = 1;
    ta.style.left = `${Math.max(8, Math.min(stage.clientWidth - 180, sx))}px`;
    ta.style.top = `${Math.max(8, Math.min(stage.clientHeight - 48, sy - 8))}px`;
    ta.style.color = resolveColor(color);
    ta.style.fontSize = `${Math.round(fontSize * view.scale)}px`;
    stage.appendChild(ta);

    activeTextEditor = { textarea: ta, worldX: w.x, worldY: w.y, colorId: color, fontSize };
    setTimeout(() => ta.focus(), 0);

    ta.addEventListener("input", () => {
      ta.style.height = "auto";
      ta.style.height = `${ta.scrollHeight}px`;
    });
    ta.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        commitTextEditor();
      } else if (ev.key === "Escape") {
        ta.value = "";
        commitTextEditor();
      }
    });
    ta.addEventListener("blur", () => {
      setTimeout(() => {
        if (activeTextEditor?.textarea === ta) commitTextEditor();
      }, 60);
    });
  }

  // Pointer Events on Canvas
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button === 2) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const activeTool = spaceHeld || e.button === 1 ? "pan" : tool;

    if (activeTool === "text") {
      spawnTextEditor(sx, sy);
      return;
    }

    commitTextEditor();
    canvas.setPointerCapture(e.pointerId);

    if (activeTool === "pan") {
      isPanning = true;
      panStart = { x: sx, y: sy, tx: view.tx, ty: view.ty };
      updateCursor();
      return;
    }

    const w = screenToWorld(sx, sy);
    isDrawing = true;

    if (activeTool === "eraser") {
      preEraseSnapshot = JSON.stringify(currentPage().objects);
      erasedDuringDrag = false;
      eraserCursor = { x: sx, y: sy };
      eraseAt(w.x, w.y);
      render();
      return;
    }

    const baseSize = getStrokeSize();
    if (activeTool === "pen" || activeTool === "highlighter") {
      const pressureScale = e.pointerType === "pen" && e.pressure > 0 ? 0.65 + e.pressure * 0.7 : 1;
      activeObj = {
        id: uid(),
        type: activeTool,
        color,
        size: Number((baseSize * pressureScale).toFixed(2)),
        points: [{ x: w.x, y: w.y }]
      };
    } else if (activeTool === "line" || activeTool === "arrow") {
      activeObj = { id: uid(), type: activeTool, color, size: baseSize, x1: w.x, y1: w.y, x2: w.x, y2: w.y };
    } else if (activeTool === "rect" || activeTool === "ellipse") {
      activeObj = { id: uid(), type: activeTool, color, size: baseSize, x: w.x, y: w.y, w: 0, h: 0 };
    }

    emptyHint.classList.add("hidden");
    render();
  });

  function eraseAt(wx, wy) {
    const p = currentPage();
    const radius = 14 / view.scale;
    const before = p.objects.length;
    p.objects = p.objects.filter((obj) => !hitTestObject(obj, wx, wy, radius));
    if (p.objects.length !== before) {
      erasedDuringDrag = true;
    }
  }

  canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (isPanning && panStart) {
      view.tx = panStart.tx + (sx - panStart.x);
      view.ty = panStart.ty + (sy - panStart.y);
      render();
      return;
    }

    if (!isDrawing) return;
    const w = screenToWorld(sx, sy);

    if (tool === "eraser") {
      eraserCursor = { x: sx, y: sy };
      eraseAt(w.x, w.y);
      render();
      return;
    }

    if (!activeObj) return;

    if (activeObj.type === "pen" || activeObj.type === "highlighter") {
      const pts = activeObj.points;
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(w.x - prev.x, w.y - prev.y) >= 1.5 / view.scale) {
        pts.push({ x: w.x, y: w.y });
      }
    } else if (activeObj.type === "line" || activeObj.type === "arrow") {
      if (e.shiftKey) {
        const s = snapEndpoint(activeObj.x1, activeObj.y1, w.x, w.y);
        activeObj.x2 = s.x;
        activeObj.y2 = s.y;
      } else {
        activeObj.x2 = w.x;
        activeObj.y2 = w.y;
      }
    } else if (activeObj.type === "rect" || activeObj.type === "ellipse") {
      let dw = w.x - activeObj.x;
      let dh = w.y - activeObj.y;
      if (e.shiftKey) {
        const side = Math.max(Math.abs(dw), Math.abs(dh));
        dw = Math.sign(dw || 1) * side;
        dh = Math.sign(dh || 1) * side;
      }
      activeObj.w = dw;
      activeObj.h = dh;
    }

    render();
  });

  function finishPointer(e) {
    if (isPanning) {
      isPanning = false;
      panStart = null;
      updateCursor();
      return;
    }
    if (!isDrawing) return;
    isDrawing = false;

    if (tool === "eraser") {
      eraserCursor = null;
      if (erasedDuringDrag && preEraseSnapshot) {
        const h = getHistory(currentPage().id);
        h.undo.push(preEraseSnapshot);
        if (h.undo.length > 60) h.undo.shift();
        h.redo.length = 0;
        updatePageUi();
        scheduleSave();
      }
      preEraseSnapshot = null;
      erasedDuringDrag = false;
      render();
      return;
    }

    if (activeObj) {
      const meaningful =
        activeObj.type === "pen" ||
        activeObj.type === "highlighter" ||
        (activeObj.type === "line" || activeObj.type === "arrow"
          ? Math.hypot(activeObj.x2 - activeObj.x1, activeObj.y2 - activeObj.y1) > 3
          : Math.abs(activeObj.w) > 3 || Math.abs(activeObj.h) > 3);

      if (meaningful) {
        pushUndoSnapshot();
        currentPage().objects.push(activeObj);
        scheduleSave();
      }
      activeObj = null;
      updatePageUi();
      render();
    }

    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  canvas.addEventListener("pointerup", finishPointer);
  canvas.addEventListener("pointercancel", finishPointer);

  // Wheel pan & Ctrl+Wheel zoom on canvas
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (e.ctrlKey || e.metaKey) {
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        const nextScale = Math.max(0.4, Math.min(3, view.scale * factor));
        view.tx = sx - ((sx - view.tx) / view.scale) * nextScale;
        view.ty = sy - ((sy - view.ty) / view.scale) * nextScale;
        view.scale = nextScale;
        zoomBtn.textContent = `${Math.round(view.scale * 100)}%`;
      } else {
        view.tx -= e.shiftKey ? e.deltaY : e.deltaX;
        view.ty -= e.shiftKey ? 0 : e.deltaY;
      }
      render();
    },
    { passive: false }
  );

  // Toolbar bindings
  drawer.querySelectorAll(".wb-tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => setTool(btn.dataset.tool));
  });

  drawer.querySelectorAll(".wb-swatch").forEach((btn) => {
    btn.addEventListener("click", () => {
      color = btn.dataset.color;
      drawer.querySelectorAll(".wb-swatch").forEach((b) => b.classList.toggle("active", b === btn));
      if (tool === "eraser" || tool === "pan") setTool("pen");
    });
  });

  drawer.querySelectorAll(".wb-size-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      sizeId = btn.dataset.size;
      drawer.querySelectorAll(".wb-size-btn").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  function undo() {
    commitTextEditor();
    const p = currentPage();
    const h = getHistory(p.id);
    if (!h.undo.length) return;
    h.redo.push(JSON.stringify(p.objects));
    p.objects = JSON.parse(h.undo.pop());
    updatePageUi();
    scheduleSave();
    render();
  }

  function redo() {
    commitTextEditor();
    const p = currentPage();
    const h = getHistory(p.id);
    if (!h.redo.length) return;
    h.undo.push(JSON.stringify(p.objects));
    p.objects = JSON.parse(h.redo.pop());
    updatePageUi();
    scheduleSave();
    render();
  }

  undoBtn.addEventListener("click", undo);
  redoBtn.addEventListener("click", redo);

  drawer.querySelector(".wb-clear-btn").addEventListener("click", () => {
    commitTextEditor();
    const p = currentPage();
    if (!p.objects.length) return;
    pushUndoSnapshot();
    p.objects = [];
    updatePageUi();
    scheduleSave();
    render();
    onToast?.("Page cleared (Undo available).");
  });

  zoomBtn.addEventListener("click", () => {
    view.tx = 0;
    view.ty = 0;
    view.scale = 1;
    zoomBtn.textContent = "100%";
    render();
  });

  gridBtn.addEventListener("click", () => {
    const idx = GRIDS.findIndex((g) => g.id === board.grid);
    board.grid = GRIDS[(idx + 1) % GRIDS.length].id;
    updatePageUi();
    scheduleSave();
    render();
  });

  // Multi-page navigation
  function goToPage(idx) {
    commitTextEditor();
    board.pageIdx = Math.max(0, Math.min(board.pages.length - 1, idx));
    view.tx = 0;
    view.ty = 0;
    view.scale = 1;
    updatePageUi();
    scheduleSave();
    render();
  }

  drawer.querySelector(".wb-prev-page").addEventListener("click", () => goToPage(board.pageIdx - 1));
  drawer.querySelector(".wb-next-page").addEventListener("click", () => goToPage(board.pageIdx + 1));
  drawer.querySelector(".wb-add-page").addEventListener("click", () => {
    commitTextEditor();
    board.pages.push({ id: uid(), objects: [] });
    goToPage(board.pages.length - 1);
    onToast?.(`Added Page ${board.pages.length}`);
  });
  delPageBtn.addEventListener("click", () => {
    if (board.pages.length <= 1) return;
    if (currentPage().objects.length && !confirm("Delete this whiteboard page?")) return;
    board.pages.splice(board.pageIdx, 1);
    goToPage(Math.min(board.pageIdx, board.pages.length - 1));
  });

  function renderSnapshotCanvas({ forceLight = false, dpr = 2 } = {}) {
    commitTextEditor();
    const rect = stage.getBoundingClientRect();
    const outW = Math.max(600, Math.round(rect.width || panelWidth || 640));
    const outH = Math.max(500, Math.round(rect.height || 620));
    const dark = forceLight ? false : isDark();

    const off = document.createElement("canvas");
    off.width = outW * dpr;
    off.height = outH * dpr;
    const octx = off.getContext("2d");
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);

    drawGridBackground(octx, outW, outH, view, board.grid, dark);
    octx.save();
    octx.translate(view.tx, view.ty);
    octx.scale(view.scale, view.scale);
    currentPage().objects.forEach((obj) => drawObject(octx, obj, dark));
    octx.restore();
    return off;
  }

  function captureSnapshot({ forceLight = true, dpr = 1.5 } = {}) {
    const page = currentPage();
    const hasInk = (page.objects || []).length > 0;
    const off = renderSnapshotCanvas({ forceLight, dpr });
    const dataUrl = off.toDataURL("image/png");
    const base64 = dataUrl.split(",")[1] || "";
    return {
      dataUrl,
      base64,
      mimeType: "image/png",
      hasInk,
      pageNum: board.pageIdx + 1,
      totalPages: board.pages.length
    };
  }

  // Export crisp 2x PNG
  drawer.querySelector(".wb-export-btn").addEventListener("click", () => {
    const off = renderSnapshotCanvas({ forceLight: false, dpr: 2 });
    const a = document.createElement("a");
    a.href = off.toDataURL("image/png");
    a.download = `${scopeId}-whiteboard-p${board.pageIdx + 1}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onToast?.("Whiteboard PNG exported.");
  });

  drawer.querySelector(".wb-ask-ai-btn")?.addEventListener("click", () => {
    const snap = captureSnapshot({ forceLight: true, dpr: 1.5 });
    onAskAI?.(snap);
  });

  // Drag left-edge resizer
  let resizing = false;
  resizer.addEventListener("pointerdown", (e) => {
    resizing = true;
    resizer.setPointerCapture(e.pointerId);
    document.body.classList.add("wb-resizing");
  });
  resizer.addEventListener("pointermove", (e) => {
    if (!resizing) return;
    const maxW = Math.max(MIN_WIDTH, Math.floor(window.innerWidth * 0.78));
    panelWidth = Math.max(MIN_WIDTH, Math.min(maxW, Math.round(window.innerWidth - e.clientX)));
    document.documentElement.style.setProperty("--wb-width", `${panelWidth}px`);
    resizeCanvas();
  });
  const endResize = (e) => {
    if (!resizing) return;
    resizing = false;
    document.body.classList.remove("wb-resizing");
    try {
      localStorage.setItem(WB_WIDTH_KEY, String(panelWidth));
      resizer.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    resizeCanvas();
  };
  resizer.addEventListener("pointerup", endResize);
  resizer.addEventListener("pointercancel", endResize);
  resizer.addEventListener("dblclick", () => {
    panelWidth = DEFAULT_WIDTH;
    document.documentElement.style.setProperty("--wb-width", `${panelWidth}px`);
    try {
      localStorage.setItem(WB_WIDTH_KEY, String(panelWidth));
    } catch {
      // ignore
    }
    resizeCanvas();
  });

  // Open / Close toggle
  function setOpen(next) {
    const target = !!next;
    if (target && !isOpen) {
      window.dispatchEvent(new CustomEvent("studyhub:drawer-open", { detail: { id: "whiteboard" } }));
    }
    isOpen = target;
    commitTextEditor();
    document.body.classList.toggle("wb-open", isOpen);
    drawer.setAttribute("aria-hidden", String(!isOpen));
    if (toggleBtn) {
      toggleBtn.classList.toggle("active", isOpen);
      toggleBtn.setAttribute("aria-expanded", String(isOpen));
    }
    if (isOpen) {
      // Resize once immediately and again after transition settles
      requestAnimationFrame(resizeCanvas);
      setTimeout(resizeCanvas, 280);
    }
  }

  window.addEventListener("studyhub:drawer-open", (e) => {
    if (e.detail?.id !== "whiteboard" && isOpen) {
      setOpen(false);
    }
  });

  toggleBtn?.addEventListener("click", () => setOpen(!isOpen));
  drawer.querySelector(".wb-close-btn").addEventListener("click", () => setOpen(false));

  // Keyboard shortcuts when whiteboard is open and not typing in an input
  document.addEventListener("keydown", (e) => {
    if (!isOpen) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    if (e.code === "Space" && !e.repeat) {
      // Only hijack Space for pan when pointer is over the whiteboard
      if (drawer.matches(":hover")) {
        e.preventDefault();
        spaceHeld = true;
        updateCursor();
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
      return;
    }

    if (e.key === "Escape") {
      setOpen(false);
      return;
    }

    // Single-letter tool shortcuts only when hovering the whiteboard
    if (!e.ctrlKey && !e.metaKey && !e.altKey && drawer.matches(":hover")) {
      const map = { p: "pen", h: "highlighter", a: "arrow", l: "line", r: "rect", o: "ellipse", t: "text", e: "eraser", v: "pan" };
      const mapped = map[e.key.toLowerCase()];
      if (mapped) {
        e.preventDefault();
        setTool(mapped);
      }
    }
  });

  document.addEventListener("keyup", (e) => {
    if (e.code === "Space" && spaceHeld) {
      spaceHeld = false;
      updateCursor();
    }
  });

  // React automatically to window resize & theme changes
  const ro = new ResizeObserver(() => {
    if (isOpen) resizeCanvas();
  });
  ro.observe(stage);

  const themeObserver = new MutationObserver(() => {
    if (isOpen) render();
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  updatePageUi();
  updateCursor();

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!isOpen),
    isOpen: () => isOpen,
    captureSnapshot,
    hasInk: () => (currentPage().objects || []).length > 0
  };
}
