/* ==========================================================================
   Study Hub — Mode: Active-Recall Flashcards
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

export function initFlashcardsMode(panel, ctx) {
  const cards = ctx.course.flashcards || [];
  if (!cards.length) return null;

  const chapters = ctx.course.chapters || [];
  const parts = ctx.course.parts || [];
  let deck = [...cards];
  let index = 0;

  const chapterMap = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const partOptions = parts
    .map((p) => `<option value="part:${p.id}">${p.label}</option>`)
    .join("");
  const chapterOptions = chapters
    .map((c) => `<option value="ch:${c.id}">${c.number !== undefined ? `Ch.${c.number}: ` : ""}${c.shortTitle || c.title}</option>`)
    .join("");

  panel.innerHTML = `
    <div class="section-banner">
      <div>
        <h2>Active-Recall Flashcards</h2>
        <p>Tap a card (or press <kbd>Space</kbd>) to flip. Use <kbd>←</kbd> / <kbd>→</kbd> to navigate and mark tough cards for review.</p>
      </div>
      <div class="fc-controls-top">
        <select class="select-input sh-fc-filter" aria-label="Filter flashcards">
          <option value="all">All Cards (${cards.length})</option>
          <option value="review">Needs Review Only</option>
          ${partOptions}
          ${chapterOptions}
        </select>
        <button type="button" class="btn btn-secondary sh-fc-shuffle">🔀 Shuffle</button>
      </div>
    </div>

    <div class="fc-stage">
      <div class="fc-progress-row">
        <span class="sh-fc-counter">Card 1 of ${cards.length}</span>
        <span class="muted-text sh-fc-stat">0 Known · 0 Reviewing</span>
      </div>

      <div class="flashcard-scene sh-fc-scene" tabindex="0" role="button" aria-label="Flip flashcard">
        <div class="flashcard sh-fc-el">
          <div class="fc-face fc-front">
            <div class="fc-meta">
              <span class="badge sh-fc-ch-badge">Chapter</span>
              <span class="fc-tag sh-fc-tag">Key Term</span>
            </div>
            <div class="fc-question sh-fc-front"></div>
            <div class="fc-hint">Click or press Space to reveal answer</div>
          </div>
          <div class="fc-face fc-back">
            <div class="fc-meta">
              <span class="badge badge-success">Answer</span>
              <span class="fc-tag sh-fc-ch-back">Chapter</span>
            </div>
            <div class="fc-answer sh-fc-back"></div>
            <div class="fc-tip hidden sh-fc-tip"></div>
          </div>
        </div>
      </div>

      <div class="fc-actions">
        <button type="button" class="btn btn-ghost sh-fc-prev">← Prev</button>
        <button type="button" class="btn btn-warn sh-fc-review">🔁 Need Review</button>
        <button type="button" class="btn btn-success sh-fc-known">✓ Got It!</button>
        <button type="button" class="btn btn-primary sh-fc-next">Next →</button>
      </div>
    </div>
  `;

  const filterEl = panel.querySelector(".sh-fc-filter");
  const cardEl = panel.querySelector(".sh-fc-el");
  const counterEl = panel.querySelector(".sh-fc-counter");
  const statEl = panel.querySelector(".sh-fc-stat");
  const chBadgeEl = panel.querySelector(".sh-fc-ch-badge");
  const chBackEl = panel.querySelector(".sh-fc-ch-back");
  const tagEl = panel.querySelector(".sh-fc-tag");
  const frontEl = panel.querySelector(".sh-fc-front");
  const backEl = panel.querySelector(".sh-fc-back");
  const tipEl = panel.querySelector(".sh-fc-tip");

  function renderCard() {
    const card = deck[index];
    if (!card) return;
    cardEl.classList.remove("is-flipped");

    const ch = chapterMap[card.ch];
    const chLabel = ch
      ? ch.number !== undefined
        ? `Chapter ${ch.number}`
        : ch.shortTitle || ch.title
      : card.ch || "General";
    const acc = ch?.accent || (card.part === "B" || card.part === "partB" ? "b" : "a");

    chBadgeEl.textContent = chLabel;
    chBadgeEl.className = `${badgeClass(acc)} sh-fc-ch-badge`;
    chBackEl.textContent = chLabel;
    tagEl.textContent = card.tag || "Concept";
    frontEl.innerHTML = card.front;
    backEl.innerHTML = card.back;

    if (card.tip) {
      tipEl.innerHTML = `💡 <strong>Exam Tip:</strong> ${card.tip}`;
      tipEl.classList.remove("hidden");
    } else {
      tipEl.classList.add("hidden");
    }

    const known = ctx.progress.fcKnown || [];
    const review = ctx.progress.fcReview || [];
    const status = known.includes(card.id)
      ? " · ✅ Known"
      : review.includes(card.id)
      ? " · 🔁 Reviewing"
      : "";
    counterEl.textContent = `Card ${index + 1} of ${deck.length}${status}`;
    statEl.textContent = `${known.length} Known · ${review.length} Reviewing`;

    renderMath(panel);
  }

  function applyFilter() {
    const val = filterEl.value;
    if (val === "all") {
      deck = [...cards];
    } else if (val === "review") {
      const reviewIds = ctx.progress.fcReview || [];
      deck = cards.filter((c) => reviewIds.includes(c.id));
      if (!deck.length) {
        ctx.toast?.("No cards marked for review yet — showing all cards.");
        filterEl.value = "all";
        deck = [...cards];
      }
    } else if (val.startsWith("part:")) {
      const pid = val.slice(5);
      deck = cards.filter((c) => {
        const ch = chapterMap[c.ch];
        return c.part === pid || ch?.part === pid;
      });
    } else if (val.startsWith("ch:")) {
      const cid = val.slice(3);
      deck = cards.filter((c) => c.ch === cid);
    }
    if (!deck.length) deck = [...cards];
    index = 0;
    renderCard();
  }

  function flip() {
    cardEl.classList.toggle("is-flipped");
  }
  function next() {
    index = (index + 1) % deck.length;
    renderCard();
  }
  function prev() {
    index = (index - 1 + deck.length) % deck.length;
    renderCard();
  }
  function mark(type) {
    const card = deck[index];
    if (!card) return;
    const known = new Set(ctx.progress.fcKnown || []);
    const review = new Set(ctx.progress.fcReview || []);
    if (type === "known") {
      known.add(card.id);
      review.delete(card.id);
    } else {
      review.add(card.id);
      known.delete(card.id);
    }
    ctx.progress.fcKnown = [...known];
    ctx.progress.fcReview = [...review];
    ctx.saveProgress();
    next();
  }

  filterEl.addEventListener("change", applyFilter);
  panel.querySelector(".sh-fc-shuffle").addEventListener("click", () => {
    deck = shuffle(deck);
    index = 0;
    renderCard();
  });
  panel.querySelector(".sh-fc-scene").addEventListener("click", flip);
  panel.querySelector(".sh-fc-prev").addEventListener("click", prev);
  panel.querySelector(".sh-fc-next").addEventListener("click", next);
  panel.querySelector(".sh-fc-known").addEventListener("click", () => mark("known"));
  panel.querySelector(".sh-fc-review").addEventListener("click", () => mark("review"));

  document.addEventListener("keydown", (e) => {
    if (ctx.getCurrentMode() !== "flashcards") return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    if (document.querySelector(".wb-drawer:hover")) return;
    if (e.code === "Space") {
      e.preventDefault();
      flip();
    } else if (e.code === "ArrowRight") {
      next();
    } else if (e.code === "ArrowLeft") {
      prev();
    }
  });

  renderCard();

  return {
    openCardById(cardId) {
      filterEl.value = "all";
      deck = [...cards];
      const idx = deck.findIndex((c) => c.id === cardId);
      index = idx >= 0 ? idx : 0;
      renderCard();
    },
    refresh: renderCard
  };
}
