/* ==========================================================================
   Study Hub — Docked AI Study Tutor (Gemini Helium + Local API Key)
   100% static, zero-build, BYOK (Bring Your Own Key saved locally in browser).
   Features:
     - Default model: gemini-helium (with 3.5 Flash-Lite, 3.8 Flash & 4 Carbon)
     - Per-model validated Thinking Levels (minimal / low / medium / high / xhigh)
     - Streaming SSE responses with thoughtSignature preservation across turns
     - Full course syllabus grounding + live chapter/tab/missed-MCQ awareness
     - 4 study modes: Tutor, Socratic (Hint Only), Quiz Me, Exam Grader
     - Multimodal support: 1-click Whiteboard snapshot, image/PDF upload & paste
     - XSS-safe Markdown + lazy KaTeX math + automatic Arabic RTL support
     - Local-only API key storage (never committed to repo or exported in backups)
   ========================================================================== */

import { extractBlocksText } from "./blocks.js";
import { ensureMathSupport, renderMath } from "./math.js";

const AI_KEY_STORAGE = "studyhub:v1:ai:key";
const AI_SETTINGS_STORAGE = "studyhub:v1:ai:settings";
const AI_WIDTH_STORAGE = "studyhub:v1:ai:width";
const AI_CHAT_PREFIX = "studyhub:v1:ai:chat:";

const DEFAULT_WIDTH = 440;
const MIN_WIDTH = 340;
const MAX_STORED_MESSAGES = 30;
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024; // 8 MB inline limit
const MAX_COURSE_DIGEST_CHARS = 90000;

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

const MODELS = [
  {
    id: "gemini-helium",
    label: "Gemini Helium",
    badge: "Recommended · Free Tier",
    note: "Best balance of reasoning & speed · 1M context · Free in AI Studio",
    thinkingLevels: ["minimal", "low", "medium", "high", "xhigh"],
    defaultThinking: "medium"
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    badge: "Fastest · Backup",
    note: "Ultra-fast replies & handy fallback if Helium hits free-tier limits",
    thinkingLevels: ["minimal", "low", "medium", "high"],
    defaultThinking: "low"
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    badge: "Balanced · Free Tier",
    note: "Strong multimodal & step-by-step math backup with free tier",
    thinkingLevels: ["low", "medium", "high"],
    defaultThinking: "medium"
  },
  {
    id: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    badge: "Deepest · Paid Key",
    note: "Maximum reasoning depth for toughest proofs (requires paid billing)",
    thinkingLevels: ["low", "medium", "high"],
    defaultThinking: "medium"
  }
];

const THINKING_LABELS = {
  minimal: "Minimal (Fastest)",
  low: "Low (Quick)",
  medium: "Medium (Balanced)",
  high: "High (Deep)",
  xhigh: "X-High (Max)"
};

const STUDY_MODES = [
  {
    id: "tutor",
    icon: "🎓",
    label: "Tutor",
    shortDesc: "Clear step-by-step explanations grounded in your course",
    instruction:
      "Teach clearly and concisely. Break complex ideas into digestible steps, cite exact formulas or concepts from the course notes, highlight common exam traps, and end with a quick check-in question when helpful."
  },
  {
    id: "socratic",
    icon: "🧭",
    label: "Hints",
    shortDesc: "Guides you with hints without spoiling the final answer",
    instruction:
      "Use Socratic tutoring: DO NOT give the full final answer immediately unless the student explicitly asks for the complete solution. Give one targeted hint or ask one guiding question at a time to help the student solve it themselves."
  },
  {
    id: "quiz",
    icon: "⚡",
    label: "Quiz Me",
    shortDesc: "Exam-style practice one question at a time",
    instruction:
      "Act as an interactive exam coach. Ask ONE exam-style question at a time (MCQ or short calculation/scenario) strictly from the course syllabus and non-excluded topics. Wait for the student's answer before revealing the solution, then grade it, explain why, and offer the next question."
  },
  {
    id: "grader",
    icon: "📝",
    label: "Grade Me",
    shortDesc: "Checks your solution, essay, or whiteboard work for marks",
    instruction:
      "Act as a fair, strict exam grader. Evaluate the student's written answer, essay draft, or attached whiteboard work step-by-step against the course formulas/rubric. Show what is correct, pinpoint exact mistakes or missing mark-earning points, and provide a clean model solution."
  }
];

const DEFAULT_SETTINGS = {
  model: "gemini-helium",
  thinkingLevel: "medium",
  studyMode: "tutor",
  includeContext: true
};

/* ---------- Storage Helpers ---------- */

function getApiKey() {
  try {
    return (localStorage.getItem(AI_KEY_STORAGE) || "").trim();
  } catch {
    return "";
  }
}

function setApiKey(key) {
  const cleaned = String(key || "").trim();
  try {
    if (cleaned) localStorage.setItem(AI_KEY_STORAGE, cleaned);
    else localStorage.removeItem(AI_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
  return cleaned;
}

function getModelDef(modelId) {
  return MODELS.find((m) => m.id === modelId) || MODELS[0];
}

function resolveThinkingLevel(modelId, requested) {
  const def = getModelDef(modelId);
  if (def.thinkingLevels.includes(requested)) return requested;
  return def.defaultThinking;
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw);
      const model = getModelDef(parsed.model).id;
      const thinkingLevel = resolveThinkingLevel(model, parsed.thinkingLevel);
      const studyMode = STUDY_MODES.some((s) => s.id === parsed.studyMode) ? parsed.studyMode : DEFAULT_SETTINGS.studyMode;
      const includeContext = parsed.includeContext !== false;
      return { model, thinkingLevel, studyMode, includeContext };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_SETTINGS };
}

function saveSettings(settings) {
  try {
    localStorage.setItem(AI_SETTINGS_STORAGE, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

function getSavedWidth() {
  try {
    const v = parseInt(localStorage.getItem(AI_WIDTH_STORAGE), 10);
    if (v >= MIN_WIDTH && v <= 1000) return v;
  } catch {
    // ignore
  }
  return DEFAULT_WIDTH;
}

function loadChatHistory(scopeId) {
  try {
    const raw = localStorage.getItem(`${AI_CHAT_PREFIX}${scopeId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && (m.role === "user" || m.role === "model") && typeof m.text === "string")
      .slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

function saveChatHistory(scopeId, messages) {
  try {
    // Strip heavy base64 payloads from persisted history so localStorage stays lean
    const slim = messages.slice(-MAX_STORED_MESSAGES).map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
      attachments: (m.attachments || []).map((a) => ({
        name: a.name,
        mimeType: a.mimeType,
        isWhiteboard: !!a.isWhiteboard
      })),
      rawParts: Array.isArray(m.rawParts) ? m.rawParts : undefined,
      meta: m.meta || undefined
    }));
    localStorage.setItem(`${AI_CHAT_PREFIX}${scopeId}`, JSON.stringify(slim));
  } catch {
    // If quota is tight, fall back to storing the last 10 messages without rawParts
    try {
      const tiny = messages.slice(-10).map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text
      }));
      localStorage.setItem(`${AI_CHAT_PREFIX}${scopeId}`, JSON.stringify(tiny));
    } catch {
      // ignore
    }
  }
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripHtml(str) {
  return String(str || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function hasMathSyntax(text) {
  return /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\s)(?:[^$\n]|\\\$)+?(?<!\s)\$/.test(
    String(text || "")
  );
}

/* ---------- XSS-Safe Markdown + Math Renderer ---------- */

function renderInlineMarkdown(escapedText) {
  let s = escapedText;
  // Inline code spans (protect contents from bold/italic)
  const codeSpans = [];
  s = s.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${code}</code>`);
    return `@@INLINECODE_${idx}@@`;
  });

  // Bold & italic
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__([^_\n]+?)__/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^\w*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");

  // Restore inline code
  s = s.replace(/@@INLINECODE_(\d+)@@/g, (_, i) => codeSpans[Number(i)] || "");
  return s;
}

function renderMarkdownSafe(markdown) {
  if (!markdown) return "";

  const codeBlocks = [];
  const mathTokens = [];

  // 1. Extract fenced code blocks before escaping
  let text = String(markdown).replace(/\r\n/g, "\n");
  text = text.replace(/```([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    const safeLang = escapeHtml(lang || "code");
    const safeCode = escapeHtml(code.replace(/\n$/, ""));
    codeBlocks.push(
      `<div class="ai-code-block"><div class="ai-code-head"><span>${safeLang}</span><button type="button" class="ai-code-copy" data-copy-code="${idx}">Copy</button></div><pre><code>${safeCode}</code></pre></div>`
    );
    return `\n@@CODEBLOCK_${idx}@@\n`;
  });

  // 2. Extract LaTeX math tokens so markdown formatting never corrupts _ or * inside math
  const stashMath = (match) => {
    const idx = mathTokens.length;
    mathTokens.push(escapeHtml(match));
    return `@@MATH_${idx}@@`;
  };
  text = text.replace(/\$\$[\s\S]+?\$\$/g, stashMath);
  text = text.replace(/\\\[[\s\S]+?\\\]/g, stashMath);
  text = text.replace(/\\\([\s\S]+?\\\)/g, stashMath);
  text = text.replace(/(?<!\\)\$(?!\s)((?:[^$\n\\]|\\.)+?)(?<!\s)\$/g, (m, inner) => {
    // Avoid catching currency ranges like "$5 to $10" when inner begins with digits + space + word
    if (/^\d[\d,.]*\s+[a-zA-Z]/.test(inner)) return m;
    return stashMath(m);
  });

  // 3. Escape all remaining raw HTML
  text = escapeHtml(text);

  // 4. Parse line-by-line into semantic blocks
  const lines = text.split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Restored code block line
    const cbMatch = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
    if (cbMatch) {
      out.push(codeBlocks[Number(cbMatch[1])] || "");
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      out.push("<hr />");
      i++;
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = Math.min(4, hMatch[1].length + 1); // map # -> h2..h4 inside bubble
      out.push(`<h${level} dir="auto">${renderInlineMarkdown(hMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("&gt;")) {
      const qLines = [];
      while (i < lines.length && lines[i].trim().startsWith("&gt;")) {
        qLines.push(lines[i].trim().replace(/^&gt;\s?/, ""));
        i++;
      }
      out.push(`<blockquote dir="auto">${qLines.map(renderInlineMarkdown).join("<br />")}</blockquote>`);
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (r) =>
        r
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((cell) => renderInlineMarkdown(cell.trim()));
      const headers = parseRow(trimmed);
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      out.push(
        `<div class="ai-table-wrap"><table class="ai-table"><thead><tr>${headers
          .map((h) => `<th dir="auto">${h}</th>`)
          .join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td dir="auto">${c}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`
      );
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(renderInlineMarkdown(lines[i].trim().replace(/^[-*•]\s+/, "")));
        i++;
      }
      out.push(`<ul>${items.map((it) => `<li dir="auto">${it}</li>`).join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(renderInlineMarkdown(lines[i].trim().replace(/^\d+[.)]\s+/, "")));
        i++;
      }
      out.push(`<ol>${items.map((it) => `<li dir="auto">${it}</li>`).join("")}</ol>`);
      continue;
    }

    // Paragraph (collect contiguous plain lines)
    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^@@CODEBLOCK_\d+@@$/.test(lines[i].trim()) &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("&gt;") &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      pLines.push(renderInlineMarkdown(lines[i].trim()));
      i++;
    }
    out.push(`<p dir="auto">${pLines.join("<br />")}</p>`);
  }

  let html = out.join("\n");
  // 5. Restore math tokens & any inline codeblock markers
  html = html.replace(/@@MATH_(\d+)@@/g, (_, idx) => mathTokens[Number(idx)] || "");
  html = html.replace(/@@CODEBLOCK_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] || "");
  return html;
}

/* ---------- Course & Hub Context Extraction ---------- */

function buildCourseKnowledgeDigest(course) {
  if (!course) return "";
  const lines = [];
  lines.push(`# COURSE: ${course.title}${course.code ? ` (${course.code})` : ""}`);
  if (course.term || course.year) lines.push(`Term: ${[course.term, course.year].filter(Boolean).join(" ")}`);
  if (course.subtitle) lines.push(`Summary: ${stripHtml(course.subtitle)}`);

  // Exam structure & exclusions (critical for accurate exam prep)
  const hero = course.overview?.hero;
  if (hero) {
    if (hero.subtitle) lines.push(`Overview: ${stripHtml(hero.subtitle)}`);
    if (Array.isArray(hero.stats) && hero.stats.length) {
      lines.push(`Exam Format: ${hero.stats.map((s) => `${s.num} (${s.label})`).join(" | ")}`);
    }
    if (Array.isArray(hero.excluded) && hero.excluded.length) {
      lines.push(`EXCLUDED TOPICS (DO NOT quiz or waste time on these unless student explicitly asks):\n- ${hero.excluded.map(stripHtml).join("\n- ")}`);
    }
    if (hero.noteBox?.body) {
      lines.push(`Professor Instructions (${stripHtml(hero.noteBox.title)}):\n${stripHtml(hero.noteBox.body)}`);
    }
  }

  // Overview blocks (e.g. Big Picture / formula tables)
  if (Array.isArray(course.overview?.sections)) {
    course.overview.sections.forEach((sec) => {
      const body = sec.blocks ? extractBlocksText(sec.blocks) : "";
      if (body) lines.push(`## Overview — ${stripHtml(sec.title)}\n${body}`);
    });
  }

  // Chapters & Study Notes
  if (Array.isArray(course.chapters) && course.chapters.length) {
    lines.push("\n## CHAPTER STUDY NOTES");
    course.chapters.forEach((ch) => {
      const chHeader = `${ch.number !== undefined ? `Chapter ${ch.number}: ` : ""}${stripHtml(ch.title)}`;
      lines.push(`\n### ${chHeader}`);
      if (ch.subtitle) lines.push(`Focus: ${stripHtml(ch.subtitle)}`);
      if (ch.excluded) lines.push(`Excluded in this chapter: ${stripHtml(ch.excluded)}`);
      (ch.sections || []).forEach((sec) => {
        const secText = sec.blocks ? extractBlocksText(sec.blocks) : stripHtml(sec.html);
        if (secText) {
          lines.push(`- **${stripHtml(sec.title)}**${sec.badge ? ` [${stripHtml(sec.badge)}]` : ""}: ${secText}`);
        }
      });
      if (ch.blocks?.length) {
        lines.push(extractBlocksText(ch.blocks));
      }
    });
  }

  // Cram sheet highlights
  if (Array.isArray(course.cram?.cards) && course.cram.cards.length) {
    lines.push("\n## CRAM SHEET HIGHLIGHTS");
    course.cram.cards.forEach((c) => {
      const txt = c.blocks ? extractBlocksText(c.blocks) : stripHtml(c.body);
      if (txt) lines.push(`- ${stripHtml(c.title)}: ${txt}`);
    });
  }

  // Flashcards (concise Q -> A reference)
  if (Array.isArray(course.flashcards) && course.flashcards.length) {
    lines.push("\n## KEY FLASHCARDS");
    course.flashcards.forEach((fc) => {
      const front = stripHtml(fc.front);
      const back = stripHtml(fc.back);
      const tip = fc.tip ? ` (Tip: ${stripHtml(fc.tip)})` : "";
      lines.push(`- [${fc.ch || "General"}] Q: ${front} -> A: ${back}${tip}`);
    });
  }

  // Essays / Scenarios topics
  if (Array.isArray(course.essays) && course.essays.length) {
    lines.push("\n## ESSAY / SCENARIO RUBRICS");
    course.essays.forEach((es) => {
      const pts = (es.points || []).map(stripHtml).join("; ");
      lines.push(`- [${es.ch || "Essay"}] ${stripHtml(es.prompt)} | Key rubric points: ${pts}`);
    });
  }

  let digest = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (digest.length > MAX_COURSE_DIGEST_CHARS) {
    digest = `${digest.slice(0, MAX_COURSE_DIGEST_CHARS)}\n\n[Course reference truncated to fit budget]`;
  }
  return digest;
}

function buildSystemInstruction({ courseDigest, course, studyMode, includeContext, liveState, hubSummary }) {
  const modeDef = STUDY_MODES.find((m) => m.id === studyMode) || STUDY_MODES[0];
  const parts = [];

  // Put static course digest first so Gemini's implicit context cache hits across turns!
  if (includeContext && courseDigest) {
    parts.push(
      `You are an expert, encouraging AI Study Tutor embedded inside Study Hub for the course "${course.title}".\n` +
        `Below is the student's authoritative course syllabus, study notes, formulas, professor instructions, and exclusions. Ground your answers strictly in this course material:\n\n` +
        `<course_material>\n${courseDigest}\n</course_material>`
    );
  } else if (includeContext && hubSummary) {
    parts.push(
      `You are an expert, encouraging AI Study Tutor embedded inside Study Hub (the student's personal exam prep library).\n` +
        `Current courses and live readiness in the student's Study Hub:\n\n` +
        `<study_hub_library>\n${hubSummary}\n</study_hub_library>`
    );
  } else {
    parts.push(
      `You are an expert, encouraging AI Study Tutor embedded inside Study Hub. Help the student understand concepts deeply, solve practice problems step-by-step, and prepare effectively for exams.`
    );
  }

  parts.push(
    `\nTUTORING RULES:\n` +
      `1. Active Study Mode — ${modeDef.label}: ${modeDef.instruction}\n` +
      `2. Accuracy & Grounding: Follow the exact formulas, notation, definitions, and textbook conventions in the course material. Never teach or test on topics listed under EXCLUDED TOPICS unless the student specifically asks. If a detail is not covered in the course material, state that clearly instead of guessing.\n` +
      `3. Formatting: Use clean Markdown (headings, bold key terms, concise bullet points, tables when comparing concepts). For math, always use LaTeX with $...$ for inline formulas and $$...$$ on its own lines for display equations.\n` +
      `4. Language: Respond in the same language the student uses (English or Arabic; if asked to explain in Arabic, keep official English course terms & formulas visible alongside clear Arabic explanations).\n` +
      `5. Multimodal / Whiteboard: If the student attaches a whiteboard drawing, screenshot, or PDF, read their steps carefully, point out the exact line where any mistake happens (if any), and guide them to fix it.`
  );

  if (includeContext && liveState) {
    const statusLines = [];
    if (liveState.activeModeLabel) statusLines.push(`- Currently viewing tab: ${liveState.activeModeLabel}`);
    if (liveState.activeChapterTitle) statusLines.push(`- Currently open chapter in Notes: ${liveState.activeChapterTitle}`);
    if (liveState.readinessText) statusLines.push(`- Course readiness progress: ${liveState.readinessText}`);
    if (liveState.missedMcqsSummary) statusLines.push(`- Student's currently missed MCQs:\n${liveState.missedMcqsSummary}`);
    if (statusLines.length) {
      parts.push(`\nLIVE STUDY SESSION CONTEXT:\n${statusLines.join("\n")}`);
    }
  }

  return parts.join("\n");
}

/* ---------- Gemini REST API (Streaming SSE + Key Verification) ---------- */

function formatApiError(status, payloadMessage, modelId) {
  const detail = payloadMessage ? ` (${payloadMessage})` : "";
  if (status === 400) {
    if (/api key/i.test(payloadMessage || "")) {
      return `Invalid API key format. Double-check the key you pasted from Google AI Studio.${detail}`;
    }
    return `Request rejected by Gemini API (400).${detail}`;
  }
  if (status === 401 || status === 403) {
    return `API key unauthorized or restricted (HTTP ${status}). Check your key in Google AI Studio — if you set HTTP referrer restrictions, make sure this site's URL is allowed.${detail}`;
  }
  if (status === 404) {
    return `Model "${modelId}" was not found for this API key (HTTP 404). Try switching models in Settings.${detail}`;
  }
  if (status === 429) {
    return `Rate limit or free-tier quota reached (HTTP 429). Wait ~30 seconds or switch to Gemini 3.5 Flash-Lite in Settings.${detail}`;
  }
  if (status >= 500) {
    return `Gemini API temporary server error (HTTP ${status}). Please try again in a moment.${detail}`;
  }
  return `Gemini API error (HTTP ${status}).${detail}`;
}

async function verifyGeminiKey(apiKey, modelId = "gemini-helium") {
  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}`;
  const res = await fetch(url, {
    method: "GET",
    headers: { "x-goog-api-key": apiKey }
  });
  if (!res.ok) {
    let msg = "";
    try {
      const errJson = await res.json();
      msg = errJson?.error?.message || "";
    } catch {
      // ignore
    }
    throw new Error(formatApiError(res.status, msg, modelId));
  }
  return res.json();
}

function buildApiContents(historyMessages) {
  const contents = [];
  for (const msg of historyMessages) {
    if (msg.role === "user") {
      const parts = [];
      if (msg.text) parts.push({ text: msg.text });
      // Include live inlineData attachments (present on current session messages)
      (msg.attachments || []).forEach((att) => {
        if (att.base64 && att.mimeType) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.base64
            }
          });
        } else if (att.name) {
          parts.push({ text: `[Previously attached file: ${att.name}]` });
        }
      });
      if (parts.length) contents.push({ role: "user", parts });
    } else if (msg.role === "model") {
      // Replay preserved rawParts (including thoughtSignature) when available for Gemini 4 compliance
      if (Array.isArray(msg.rawParts) && msg.rawParts.length) {
        contents.push({ role: "model", parts: msg.rawParts });
      } else if (msg.text) {
        contents.push({ role: "model", parts: [{ text: msg.text }] });
      }
    }
  }
  return contents;
}

/**
 * Compact streamed model parts so consecutive text chunks merge cleanly
 * while preserving every `thought` flag and `thoughtSignature` field required
 * by Gemini Helium / Gemini 4 multi-turn conversations.
 */
function appendStreamedPart(rawParts, incomingPart) {
  const clean = {};
  if (typeof incomingPart.text === "string") clean.text = incomingPart.text;
  if (incomingPart.thought === true) clean.thought = true;
  if (incomingPart.thoughtSignature) clean.thoughtSignature = incomingPart.thoughtSignature;
  if (!Object.keys(clean).length) return;

  const prev = rawParts[rawParts.length - 1];
  const sameThoughtFlag = prev && Boolean(prev.thought) === Boolean(clean.thought);
  if (sameThoughtFlag && !prev.thoughtSignature) {
    if (typeof prev.text === "string" && typeof clean.text === "string") {
      prev.text += clean.text;
      if (clean.thoughtSignature) prev.thoughtSignature = clean.thoughtSignature;
      return;
    }
    if (clean.text === undefined && clean.thoughtSignature) {
      prev.thoughtSignature = clean.thoughtSignature;
      return;
    }
  }
  rawParts.push(clean);
}

async function streamGeminiReply({
  apiKey,
  modelId,
  thinkingLevel,
  systemInstruction,
  contents,
  signal,
  onStatus,
  onTextDelta
}) {
  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`;
  const level = resolveThinkingLevel(modelId, thinkingLevel);

  const body = {
    contents,
    generationConfig: {
      thinkingConfig: {
        thinkingLevel: level
      }
    }
  };
  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: systemInstruction }] };
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify(body),
    signal
  });

  if (!res.ok) {
    let errMsg = "";
    try {
      const errJson = await res.json();
      errMsg = errJson?.error?.message || "";
    } catch {
      try {
        errMsg = (await res.text()).slice(0, 200);
      } catch {
        // ignore
      }
    }
    const err = new Error(formatApiError(res.status, errMsg, modelId));
    err.status = res.status;
    throw err;
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error("Streaming is not supported in this browser.");

  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let answerText = "";
  const rawParts = [];
  let usageMetadata = null;
  let finishReason = null;

  const processEventData = (jsonStr) => {
    const trimmed = jsonStr.trim();
    if (!trimmed || trimmed === "[DONE]") return;
    let payload;
    try {
      payload = JSON.parse(trimmed);
    } catch {
      return;
    }

    if (payload.usageMetadata) usageMetadata = payload.usageMetadata;

    const cand = payload.candidates?.[0];
    if (!cand) {
      if (payload.promptFeedback?.blockReason) {
        finishReason = `BLOCKED: ${payload.promptFeedback.blockReason}`;
      }
      return;
    }
    if (cand.finishReason) finishReason = cand.finishReason;

    const parts = cand.content?.parts || [];
    for (const part of parts) {
      appendStreamedPart(rawParts, part);
      if (part.thought === true) {
        onStatus?.("Thinking...");
      } else if (typeof part.text === "string" && part.text.length > 0) {
        answerText += part.text;
        onTextDelta?.(answerText);
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // Parse SSE frames separated by blank lines (\n\n or \r\n\r\n)
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() || "";

    for (const frame of frames) {
      const dataLines = frame
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart());
      if (dataLines.length) {
        processEventData(dataLines.join("\n"));
      }
    }
  }

  // Flush any trailing buffered SSE data
  if (buffer.trim()) {
    const dataLines = buffer
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart());
    if (dataLines.length) processEventData(dataLines.join("\n"));
  }

  if (!answerText.trim() && finishReason && finishReason !== "STOP") {
    throw new Error(`No reply returned (reason: ${finishReason}).`);
  }

  return {
    text: answerText,
    rawParts,
    usageMetadata,
    finishReason
  };
}

/* ---------- Main Initializer ---------- */

/**
 * Mount the docked AI Study Tutor drawer on any Study Hub page.
 * @param {object} options
 *   - scopeId: string ("hub" or course.id)
 *   - toggleBtn: HTMLElement | null
 *   - course: object | null (full course JSON when on a course page)
 *   - getLiveState: () => ({ activeModeLabel, activeChapterTitle, readinessText, missedMcqsSummary })
 *   - getHubSummary: () => string (optional, used on index.html hub page)
 *   - getWhiteboard: () => whiteboardController | null
 *   - onToast: (msg) => void
 */
export function initTutor({
  scopeId = "hub",
  toggleBtn = null,
  course = null,
  getLiveState = null,
  getHubSummary = null,
  getWhiteboard = null,
  onToast = null
} = {}) {
  // Remove any previously mounted drawer / selection pill if re-initialized
  document.querySelector(".ai-drawer")?.remove();
  document.querySelector(".ai-select-pill")?.remove();

  let settings = loadSettings();
  let messages = loadChatHistory(scopeId);
  let pendingAttachments = [];
  let isOpen = false;
  let isSettingsOpen = false;
  let isStreaming = false;
  let abortController = null;

  // Pre-build static course knowledge digest once (keeps system prefix cache-stable)
  const courseDigest = course ? buildCourseKnowledgeDigest(course) : "";

  // Apply persisted drawer width
  let panelWidth = Math.min(getSavedWidth(), Math.max(MIN_WIDTH, Math.floor(window.innerWidth * 0.72)));
  document.documentElement.style.setProperty("--ai-width", `${panelWidth}px`);

  // Build Drawer DOM
  const drawer = document.createElement("aside");
  drawer.className = "ai-drawer no-print";
  drawer.setAttribute("aria-label", "AI Study Tutor");
  drawer.setAttribute("aria-hidden", "true");

  drawer.innerHTML = `
    <div class="ai-resizer" title="Drag to resize AI Tutor (double-click to reset)" aria-hidden="true">
      <span class="ai-resizer-grip"></span>
    </div>

    <header class="ai-header">
      <div class="ai-title-group">
        <span class="ai-title">✨ AI Study Tutor</span>
        <span class="ai-model-chip mono" title="Active Gemini model"></span>
      </div>
      <div class="ai-header-actions">
        <button type="button" class="wb-mini-btn ai-new-btn" title="Start a fresh chat">＋ New</button>
        <button type="button" class="wb-mini-btn ai-settings-btn" title="API Key, Model & Thinking Settings" aria-expanded="false">⚙️</button>
        <button type="button" class="wb-mini-btn wb-close-btn ai-close-btn" title="Close AI Tutor (Esc)">✕</button>
      </div>
    </header>

    <div class="ai-mode-bar">
      <div class="ai-mode-pills" role="group" aria-label="Study mode">
        ${STUDY_MODES.map(
          (m) =>
            `<button type="button" class="ai-mode-pill${m.id === settings.studyMode ? " active" : ""}" data-study-mode="${m.id}" title="${escapeHtml(m.shortDesc)}">${m.icon} ${m.label}</button>`
        ).join("")}
      </div>
      <button type="button" class="ai-ctx-toggle${settings.includeContext ? " active" : ""}" title="Ground answers in ${course ? "this course's notes, formulas & exclusions" : "your Study Hub course library"}">
        ${course ? "📘 Course Notes" : "📚 Hub Context"}
      </button>
    </div>

    <section class="ai-settings-panel hidden" aria-label="AI Tutor Settings">
      <div class="ai-settings-card">
        <div class="ai-settings-head">
          <h4>🔑 Gemini API Key (Local to This Device)</h4>
          <span class="ai-key-status"></span>
        </div>
        <p class="ai-settings-note">
          Saved once in this browser's <code>localStorage</code> so you never have to re-enter it here.
          Never committed to GitHub, never exported in backups, and invisible to other visitors.
        </p>
        <form class="ai-key-form" autocomplete="off">
          <div class="ai-key-row">
            <input
              type="password"
              name="geminiApiKey"
              class="ai-key-input mono"
              placeholder="Paste your AIza... key from Google AI Studio"
              autocomplete="off"
              spellcheck="false"
              aria-label="Gemini API Key"
            />
            <button type="button" class="wb-mini-btn ai-key-reveal" title="Show / hide key">👁️</button>
          </div>
          <div class="ai-key-actions">
            <button type="submit" class="btn btn-primary btn-sm ai-key-save">Save &amp; Test Key</button>
            <button type="button" class="btn btn-ghost btn-sm ai-key-clear">Remove Key</button>
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" class="ai-studio-link">Get Free Key ↗</a>
          </div>
        </form>
        <div class="ai-key-feedback hidden" role="status"></div>
      </div>

      <div class="ai-settings-card">
        <div class="ai-settings-grid">
          <label class="ai-field">
            <span>Model</span>
            <select name="geminiModel" class="select-input ai-model-select" aria-label="Gemini model">
              ${MODELS.map(
                (m) => `<option value="${m.id}">${m.label} — ${m.badge}</option>`
              ).join("")}
            </select>
          </label>
          <label class="ai-field">
            <span>Thinking Effort</span>
            <select name="thinkingLevel" class="select-input ai-thinking-select" aria-label="Thinking level"></select>
          </label>
        </div>
        <p class="ai-model-note muted-text"></p>
      </div>

      <div class="ai-settings-footer">
        <span class="muted-text" style="font-size:0.76rem;">
          Tip: You can also restrict your key to this site's URL in Google Cloud Console for extra safety.
        </span>
        <button type="button" class="btn btn-secondary btn-sm ai-settings-done">Done</button>
      </div>
    </section>

    <div class="ai-messages" role="log" aria-live="polite"></div>

    <div class="ai-quick-bar"></div>

    <div class="ai-composer-wrap">
      <div class="ai-attach-preview hidden"></div>
      <div class="ai-composer">
        <div class="ai-composer-tools">
          <button type="button" class="ai-tool-icon ai-attach-file-btn" title="Attach image or PDF (or paste screenshot with Ctrl+V)">📎</button>
          <input type="file" name="tutorAttachments" class="ai-file-input hidden" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" multiple />
          ${getWhiteboard ? `<button type="button" class="ai-tool-icon ai-attach-wb-btn" title="Attach current Whiteboard page snapshot">✏️</button>` : ""}
        </div>
        <textarea
          name="tutorMessage"
          class="ai-input"
          rows="1"
          placeholder="Ask anything about ${escapeHtml(course ? course.code || course.title : "your courses")}..."
          aria-label="Message AI Study Tutor"
        ></textarea>
        <button type="button" class="ai-send-btn" title="Send message (Enter)" aria-label="Send">➤</button>
      </div>
      <div class="ai-composer-hint">
        <span><kbd>Enter</kbd> send · <kbd>Shift+Enter</kbd> newline · Paste images</span>
        <span class="ai-thinking-badge mono"></span>
      </div>
    </div>
  `;

  document.body.appendChild(drawer);

  // Elements
  const resizer = drawer.querySelector(".ai-resizer");
  const modelChip = drawer.querySelector(".ai-model-chip");
  const settingsBtn = drawer.querySelector(".ai-settings-btn");
  const settingsPanel = drawer.querySelector(".ai-settings-panel");
  const keyStatusEl = drawer.querySelector(".ai-key-status");
  const keyInput = drawer.querySelector(".ai-key-input");
  const keyRevealBtn = drawer.querySelector(".ai-key-reveal");
  const keySaveBtn = drawer.querySelector(".ai-key-save");
  const keyClearBtn = drawer.querySelector(".ai-key-clear");
  const keyFeedback = drawer.querySelector(".ai-key-feedback");
  const modelSelect = drawer.querySelector(".ai-model-select");
  const thinkingSelect = drawer.querySelector(".ai-thinking-select");
  const modelNoteEl = drawer.querySelector(".ai-model-note");
  const ctxToggleBtn = drawer.querySelector(".ai-ctx-toggle");
  const messagesEl = drawer.querySelector(".ai-messages");
  const quickBar = drawer.querySelector(".ai-quick-bar");
  const attachPreviewEl = drawer.querySelector(".ai-attach-preview");
  const fileInput = drawer.querySelector(".ai-file-input");
  const textarea = drawer.querySelector(".ai-input");
  const sendBtn = drawer.querySelector(".ai-send-btn");
  const thinkingBadge = drawer.querySelector(".ai-thinking-badge");

  /* ---------- UI Sync Helpers ---------- */

  function syncSettingsUI() {
    const modelDef = getModelDef(settings.model);
    settings.thinkingLevel = resolveThinkingLevel(modelDef.id, settings.thinkingLevel);

    modelChip.textContent = modelDef.id;
    thinkingBadge.textContent = `think: ${settings.thinkingLevel}`;
    modelSelect.value = modelDef.id;
    modelNoteEl.textContent = modelDef.note;

    thinkingSelect.innerHTML = modelDef.thinkingLevels
      .map((lvl) => `<option value="${lvl}">${THINKING_LABELS[lvl] || lvl}</option>`)
      .join("");
    thinkingSelect.value = settings.thinkingLevel;

    drawer.querySelectorAll(".ai-mode-pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.studyMode === settings.studyMode);
    });
    ctxToggleBtn.classList.toggle("active", settings.includeContext);

    const hasKey = Boolean(getApiKey());
    keyStatusEl.className = `ai-key-status ${hasKey ? "saved" : "missing"}`;
    keyStatusEl.textContent = hasKey ? "● Saved on this device" : "○ Not set";
    keyClearBtn.disabled = !hasKey;
  }

  function setSettingsOpen(next) {
    isSettingsOpen = !!next;
    settingsPanel.classList.toggle("hidden", !isSettingsOpen);
    settingsBtn.classList.toggle("active", isSettingsOpen);
    settingsBtn.setAttribute("aria-expanded", String(isSettingsOpen));
    if (isSettingsOpen) {
      keyInput.value = getApiKey();
      keyInput.type = "password";
      keyFeedback.classList.add("hidden");
      syncSettingsUI();
    }
  }

  function showKeyFeedback(msg, variant = "info") {
    keyFeedback.className = `ai-key-feedback ${variant}`;
    keyFeedback.textContent = msg;
    keyFeedback.classList.remove("hidden");
  }

  function renderQuickPrompts() {
    const prompts = [];
    if (course) {
      const live = getLiveState?.() || {};
      const chShort = live.activeChapterTitle ? live.activeChapterTitle.replace(/^Chapter\s+\d+:\s*/i, "").slice(0, 26) : null;
      prompts.push({
        label: chShort ? `Explain ${chShort}` : "Explain key concepts",
        text: live.activeChapterTitle
          ? `Explain "${live.activeChapterTitle}" simply with key formulas/points and any exam traps.`
          : `Give me a clear, high-yield overview of the most important concepts for ${course.title}.`
      });
      prompts.push({
        label: "⚡ Quiz me (1 Q)",
        text: live.activeChapterTitle
          ? `Quiz me with 1 exam-style question from "${live.activeChapterTitle}". Wait for my answer before revealing the solution.`
          : `Quiz me with 1 exam-style question from this course. Wait for my answer before revealing the solution.`
      });
      if (live.missedMcqsSummary) {
        prompts.push({
          label: "🎯 Drill missed MCQs",
          text: "Walk me through my missed MCQs one by one and help me fix the exact concepts I mixed up."
        });
      } else {
        prompts.push({
          label: "⚠️ Top exam traps",
          text: "List the top exam traps and easy-to-lose marks in this course, and how to avoid each one."
        });
      }
      prompts.push({
        label: "🇸🇦 اشرح بالعربي",
        text: live.activeChapterTitle
          ? `اشرح لي "${live.activeChapterTitle}" بالعربي بأسلوب مبسط مع الحفاظ على المصطلحات الإنجليزية المهمة والقوانين.`
          : `اشرح لي أهم أفكار هذا المقرر بالعربي بأسلوب مبسط مع الحفاظ على المصطلحات الإنجليزية المهمة.`
      });
    } else {
      prompts.push({
        label: "📅 Study plan",
        text: "Look at my courses and readiness progress in Study Hub and build me a realistic study plan prioritizing what needs the most work."
      });
      prompts.push({
        label: "💡 Explain a topic",
        text: "I want to review a concept — ask me which course and topic I'm stuck on."
      });
      prompts.push({
        label: "⚡ Quick study tips",
        text: "Give me 5 active-recall study techniques tailored to my current courses in Study Hub."
      });
    }

    quickBar.innerHTML = "";
    prompts.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ai-quick-chip";
      btn.textContent = p.label;
      btn.addEventListener("click", () => {
        if (isStreaming) return;
        if (!getApiKey()) {
          setSettingsOpen(true);
          keyInput.focus();
          showKeyFeedback("Paste your free Gemini API key from Google AI Studio first, then ask away!", "warn");
          return;
        }
        sendMessage(p.text);
      });
      quickBar.appendChild(btn);
    });
  }

  function renderAttachmentsPreview() {
    if (!pendingAttachments.length) {
      attachPreviewEl.classList.add("hidden");
      attachPreviewEl.innerHTML = "";
      return;
    }
    attachPreviewEl.classList.remove("hidden");
    attachPreviewEl.innerHTML = "";

    pendingAttachments.forEach((att, idx) => {
      const chip = document.createElement("div");
      chip.className = "ai-attach-chip";
      const isImg = att.mimeType?.startsWith("image/");
      chip.innerHTML = `
        ${isImg && att.dataUrl ? `<img src="${att.dataUrl}" alt="" class="ai-attach-thumb" />` : `<span class="ai-attach-icon">📄</span>`}
        <span class="ai-attach-name">${escapeHtml(att.name)}</span>
        <button type="button" class="ai-attach-remove" title="Remove attachment" aria-label="Remove">×</button>
      `;
      chip.querySelector(".ai-attach-remove").addEventListener("click", () => {
        pendingAttachments.splice(idx, 1);
        renderAttachmentsPreview();
      });
      attachPreviewEl.appendChild(chip);
    });
  }

  function attachMathAndCopyHandlers(container, rawText) {
    // Wire code copy buttons
    container.querySelectorAll(".ai-code-copy").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const codeEl = btn.closest(".ai-code-block")?.querySelector("code");
        if (!codeEl) return;
        try {
          await navigator.clipboard.writeText(codeEl.textContent || "");
          btn.textContent = "Copied!";
          setTimeout(() => (btn.textContent = "Copy"), 1400);
        } catch {
          onToast?.("Could not copy to clipboard.");
        }
      });
    });

    // Lazily load KaTeX if math is present in response
    if (hasMathSyntax(rawText)) {
      ensureMathSupport().then(() => renderMath(container));
    }
  }

  function scrollToBottom(force = false) {
    const nearBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 120;
    if (force || nearBottom) {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  }

  function renderWelcomeCard() {
    const hasKey = Boolean(getApiKey());
    const wrap = document.createElement("div");
    wrap.className = "ai-welcome";

    if (!hasKey) {
      wrap.innerHTML = `
        <div class="ai-welcome-badge">✨ Powered by Gemini Helium</div>
        <h3>Connect Your Free Gemini API Key</h3>
        <p>Your personal AI Study Tutor runs directly from your browser — <strong>zero server needed</strong> and <strong>nobody else can use your tokens</strong>.</p>
        <ol class="ai-setup-steps">
          <li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio API Keys ↗</a> and click <strong>Create API key</strong> (free tier included).</li>
          <li>Paste it below once — it stays saved in this browser so you won't need to enter it again.</li>
          <li>Start asking questions, quizzing yourself, or checking your ✏️ Whiteboard math!</li>
        </ol>
        <form class="ai-inline-setup" autocomplete="off">
          <input type="password" name="inlineGeminiApiKey" class="ai-inline-key mono" placeholder="Paste your AIza... Gemini API key" autocomplete="off" spellcheck="false" aria-label="Gemini API Key" />
          <button type="submit" class="btn btn-primary btn-sm ai-inline-save">Save &amp; Start</button>
        </form>
        <div class="ai-inline-feedback hidden"></div>
      `;

      const inlineForm = wrap.querySelector(".ai-inline-setup");
      const inlineInput = wrap.querySelector(".ai-inline-key");
      const inlineBtn = wrap.querySelector(".ai-inline-save");
      const inlineFb = wrap.querySelector(".ai-inline-feedback");

      const handleInlineSave = async (e) => {
        e?.preventDefault();
        const val = inlineInput.value.trim();
        if (!val) {
          inlineFb.className = "ai-inline-feedback error";
          inlineFb.textContent = "Please paste a Gemini API key first.";
          inlineFb.classList.remove("hidden");
          return;
        }
        inlineBtn.disabled = true;
        inlineBtn.textContent = "Testing...";
        inlineFb.className = "ai-inline-feedback info";
        inlineFb.textContent = `Verifying key with ${settings.model}...`;
        inlineFb.classList.remove("hidden");
        try {
          await verifyGeminiKey(val, settings.model);
          setApiKey(val);
          syncSettingsUI();
          renderMessages();
          onToast?.("Gemini API key saved locally!");
          textarea.focus();
        } catch (err) {
          inlineFb.className = "ai-inline-feedback error";
          inlineFb.textContent = err.message;
        } finally {
          inlineBtn.disabled = false;
          inlineBtn.textContent = "Save & Start";
        }
      };

      inlineForm.addEventListener("submit", handleInlineSave);
    } else {
      const courseLine = course
        ? `Grounded in <strong>${escapeHtml(course.title)}</strong> (${(course.chapters || []).length} chapters, formulas, flashcards &amp; exam exclusions).`
        : `Connected to your <strong>Study Hub library</strong>. Open any course page for deep chapter-level tutoring!`;
      wrap.innerHTML = `
        <div class="ai-welcome-badge">✨ Ready · ${escapeHtml(getModelDef(settings.model).label)}</div>
        <h3>How can I help you study?</h3>
        <p>${courseLine}</p>
        <div class="ai-welcome-tips">
          <span>💡 Highlight any note text → click <strong>✨ Ask AI</strong></span>
          <span>✏️ Draw math on the Whiteboard → click <strong>✨ Ask AI</strong> to check your steps</span>
          <span>🧭 Switch to <strong>Hints</strong>, <strong>Quiz Me</strong>, or <strong>Grade Me</strong> above</span>
        </div>
      `;
    }

    messagesEl.appendChild(wrap);
  }

  function createMessageElement(msg, index) {
    const row = document.createElement("div");
    row.className = `ai-msg ai-msg-${msg.role}`;
    row.dataset.msgId = msg.id;

    const bubble = document.createElement("div");
    bubble.className = "ai-bubble";

    if (msg.role === "user") {
      if (msg.attachments?.length) {
        const attRow = document.createElement("div");
        attRow.className = "ai-msg-attachments";
        msg.attachments.forEach((a) => {
          if (a.dataUrl && a.mimeType?.startsWith("image/")) {
            const img = document.createElement("img");
            img.src = a.dataUrl;
            img.alt = a.name || "Attached image";
            img.className = "ai-msg-img";
            attRow.appendChild(img);
          } else {
            const pill = document.createElement("span");
            pill.className = "ai-msg-file-pill";
            pill.textContent = `${a.isWhiteboard ? "✏️" : "📎"} ${a.name || "Attachment"}`;
            attRow.appendChild(pill);
          }
        });
        bubble.appendChild(attRow);
      }

      if (msg.text) {
        const txt = document.createElement("div");
        txt.className = "ai-user-text";
        txt.setAttribute("dir", "auto");
        txt.textContent = msg.text;
        bubble.appendChild(txt);
      }
    } else {
      const content = document.createElement("div");
      content.className = "ai-md";
      if (msg.error) {
        content.innerHTML = `<div class="ai-error-box">${escapeHtml(msg.error)}</div>`;
        if (msg.errorStatus === 429 && settings.model !== "gemini-3.5-flash-lite") {
          const switchBtn = document.createElement("button");
          switchBtn.type = "button";
          switchBtn.className = "btn btn-secondary btn-sm";
          switchBtn.style.marginTop = "8px";
          switchBtn.textContent = "Switch to Gemini 3.5 Flash-Lite & Retry";
          switchBtn.addEventListener("click", () => {
            settings.model = "gemini-3.5-flash-lite";
            settings.thinkingLevel = resolveThinkingLevel(settings.model, settings.thinkingLevel);
            saveSettings(settings);
            syncSettingsUI();
            regenerateLast();
          });
          content.appendChild(switchBtn);
        }
      } else {
        content.innerHTML = renderMarkdownSafe(msg.text);
        attachMathAndCopyHandlers(content, msg.text);
      }
      bubble.appendChild(content);

      // Footer actions for completed model messages
      if (!msg.streaming) {
        const foot = document.createElement("div");
        foot.className = "ai-msg-footer";

        const metaText = [];
        if (msg.meta?.model) metaText.push(msg.meta.model);
        if (msg.meta?.totalTokens) metaText.push(`${msg.meta.totalTokens} tok`);
        const metaSpan = document.createElement("span");
        metaSpan.className = "ai-msg-meta mono";
        metaSpan.textContent = metaText.join(" · ");
        foot.appendChild(metaSpan);

        const actions = document.createElement("div");
        actions.className = "ai-msg-actions";

        if (msg.text) {
          const copyBtn = document.createElement("button");
          copyBtn.type = "button";
          copyBtn.className = "ai-msg-act";
          copyBtn.title = "Copy response";
          copyBtn.textContent = "Copy";
          copyBtn.addEventListener("click", async () => {
            try {
              await navigator.clipboard.writeText(msg.text);
              copyBtn.textContent = "Copied!";
              setTimeout(() => (copyBtn.textContent = "Copy"), 1400);
            } catch {
              onToast?.("Could not copy to clipboard.");
            }
          });
          actions.appendChild(copyBtn);
        }

        if (index === messages.length - 1 && !isStreaming) {
          const retryBtn = document.createElement("button");
          retryBtn.type = "button";
          retryBtn.className = "ai-msg-act";
          retryBtn.title = "Regenerate reply";
          retryBtn.textContent = "↻ Retry";
          retryBtn.addEventListener("click", () => regenerateLast());
          actions.appendChild(retryBtn);
        }

        foot.appendChild(actions);
        bubble.appendChild(foot);
      }
    }

    row.appendChild(bubble);
    return row;
  }

  function renderMessages() {
    messagesEl.innerHTML = "";
    if (!messages.length) {
      renderWelcomeCard();
      return;
    }
    messages.forEach((m, idx) => {
      messagesEl.appendChild(createMessageElement(m, idx));
    });
    scrollToBottom(true);
  }

  function updateComposerButton() {
    if (isStreaming) {
      sendBtn.textContent = "■";
      sendBtn.title = "Stop generating";
      sendBtn.classList.add("is-stop");
    } else {
      sendBtn.textContent = "➤";
      sendBtn.title = "Send message (Enter)";
      sendBtn.classList.remove("is-stop");
    }
  }

  /* ---------- Core Send / Stream Loop ---------- */

  async function runModelTurn() {
    const apiKey = getApiKey();
    if (!apiKey) {
      setSettingsOpen(true);
      showKeyFeedback("Add your Gemini API key to chat.", "warn");
      return;
    }

    isStreaming = true;
    updateComposerButton();
    abortController = new AbortController();

    const modelMsg = {
      id: uid(),
      role: "model",
      text: "",
      streaming: true
    };
    messages.push(modelMsg);

    const row = createMessageElement(modelMsg, messages.length - 1);
    const mdEl = row.querySelector(".ai-md");
    mdEl.innerHTML = `<div class="ai-typing"><span></span><span></span><span></span><em class="ai-typing-label">Thinking...</em></div>`;
    messagesEl.appendChild(row);
    scrollToBottom(true);

    const liveState = getLiveState?.() || null;
    const hubSummary = !course && getHubSummary ? getHubSummary() : "";
    const systemInstruction = buildSystemInstruction({
      courseDigest,
      course,
      studyMode: settings.studyMode,
      includeContext: settings.includeContext,
      liveState,
      hubSummary
    });

    // Exclude the streaming placeholder message when building request history
    const historyForApi = messages.slice(0, -1).filter((m) => !m.error);
    const apiContents = buildApiContents(historyForApi);

    let rafPending = false;
    let latestText = "";

    const paintStream = () => {
      rafPending = false;
      mdEl.innerHTML = renderMarkdownSafe(latestText) + `<span class="ai-cursor" aria-hidden="true"></span>`;
      scrollToBottom(false);
    };

    try {
      const result = await streamGeminiReply({
        apiKey,
        modelId: settings.model,
        thinkingLevel: settings.thinkingLevel,
        systemInstruction,
        contents: apiContents,
        signal: abortController.signal,
        onStatus: (label) => {
          const lbl = mdEl.querySelector(".ai-typing-label");
          if (lbl) lbl.textContent = label;
        },
        onTextDelta: (fullText) => {
          latestText = fullText;
          if (!rafPending) {
            rafPending = true;
            requestAnimationFrame(paintStream);
          }
        }
      });

      modelMsg.text = result.text;
      modelMsg.rawParts = result.rawParts;
      modelMsg.streaming = false;
      modelMsg.meta = {
        model: settings.model,
        thinkingLevel: settings.thinkingLevel,
        totalTokens: result.usageMetadata?.candidatesTokenCount || result.usageMetadata?.totalTokenCount || 0
      };
      saveChatHistory(scopeId, messages);
    } catch (err) {
      modelMsg.streaming = false;
      if (err.name === "AbortError") {
        if (latestText.trim()) {
          modelMsg.text = `${latestText}\n\n*(Stopped)*`;
          saveChatHistory(scopeId, messages);
        } else {
          messages.pop();
        }
      } else {
        modelMsg.error = err.message || "Could not reach Gemini API. Check your internet connection and API key.";
        modelMsg.errorStatus = err.status || 0;
      }
    } finally {
      isStreaming = false;
      abortController = null;
      updateComposerButton();
      renderMessages();
      renderQuickPrompts();
    }
  }

  async function sendMessage(overrideText = null, extraAttachments = null) {
    if (isStreaming) return;
    const text = (overrideText !== null ? overrideText : textarea.value).trim();
    const attachments = extraAttachments ? [...pendingAttachments, ...extraAttachments] : [...pendingAttachments];

    if (!text && !attachments.length) return;

    if (!getApiKey()) {
      setSettingsOpen(true);
      keyInput.focus();
      showKeyFeedback("Paste and save your Gemini API key first.", "warn");
      return;
    }

    const userMsg = {
      id: uid(),
      role: "user",
      text: text || "Please examine this attachment and help me study it.",
      attachments
    };

    messages.push(userMsg);
    pendingAttachments = [];
    if (overrideText === null) {
      textarea.value = "";
      autoResizeTextarea();
    }
    renderAttachmentsPreview();
    saveChatHistory(scopeId, messages);
    renderMessages();

    await runModelTurn();
  }

  function regenerateLast() {
    if (isStreaming || !messages.length) return;
    if (messages[messages.length - 1].role === "model") {
      messages.pop();
    }
    if (!messages.length || messages[messages.length - 1].role !== "user") {
      renderMessages();
      return;
    }
    renderMessages();
    runModelTurn();
  }

  /* ---------- Attachment Handling ---------- */

  function readFileAsAttachment(file) {
    return new Promise((resolve, reject) => {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        reject(new Error(`"${file.name}" is larger than 8 MB.`));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const base64 = dataUrl.split(",")[1] || "";
        resolve({
          name: file.name || "pasted-image.png",
          mimeType: file.type || "image/png",
          dataUrl,
          base64,
          isWhiteboard: false
        });
      };
      reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
      reader.readAsDataURL(file);
    });
  }

  async function addFiles(fileList) {
    for (const file of Array.from(fileList || [])) {
      if (!file.type.startsWith("image/") && file.type !== "application/pdf") {
        onToast?.("Supported attachments: PNG, JPG, WebP, GIF, or PDF.");
        continue;
      }
      if (pendingAttachments.length >= 4) {
        onToast?.("Up to 4 attachments per message.");
        break;
      }
      try {
        const att = await readFileAsAttachment(file);
        pendingAttachments.push(att);
      } catch (err) {
        onToast?.(err.message);
      }
    }
    renderAttachmentsPreview();
  }

  function attachWhiteboardSnapshot(snap = null, promptPrefill = "") {
    const wb = getWhiteboard?.();
    const captured = snap || wb?.captureSnapshot?.({ forceLight: true, dpr: 1.5 });
    if (!captured) {
      onToast?.("Whiteboard is not available on this page.");
      return false;
    }
    if (!captured.hasInk) {
      onToast?.("Your whiteboard page is blank — draw or write something first!");
      return false;
    }
    // Replace any previous whiteboard snap in pending attachments so we don't duplicate
    pendingAttachments = pendingAttachments.filter((a) => !a.isWhiteboard);
    pendingAttachments.push({
      name: `Whiteboard p.${captured.pageNum}`,
      mimeType: captured.mimeType,
      dataUrl: captured.dataUrl,
      base64: captured.base64,
      isWhiteboard: true
    });
    renderAttachmentsPreview();
    if (promptPrefill && !textarea.value.trim()) {
      textarea.value = promptPrefill;
      autoResizeTextarea();
    }
    return true;
  }

  /* ---------- Event Listeners ---------- */

  function autoResizeTextarea() {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(140, Math.max(38, textarea.scrollHeight))}px`;
  }

  textarea.addEventListener("input", autoResizeTextarea);
  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming) sendMessage();
    }
  });
  textarea.addEventListener("paste", (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const files = items
      .filter((it) => it.kind === "file" && (it.type.startsWith("image/") || it.type === "application/pdf"))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (files.length) {
      e.preventDefault();
      addFiles(files);
      onToast?.(`Attached ${files.length} pasted file(s).`);
    }
  });

  sendBtn.addEventListener("click", () => {
    if (isStreaming) {
      abortController?.abort();
    } else {
      sendMessage();
    }
  });

  drawer.querySelector(".ai-attach-file-btn").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", (e) => {
    addFiles(e.target.files);
    fileInput.value = "";
  });

  drawer.querySelector(".ai-attach-wb-btn")?.addEventListener("click", () => {
    if (attachWhiteboardSnapshot(null, "Check my whiteboard work step-by-step and tell me if I made any mistakes.")) {
      textarea.focus();
      onToast?.("Whiteboard snapshot attached.");
    }
  });

  // Study mode pills
  drawer.querySelectorAll(".ai-mode-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      settings.studyMode = btn.dataset.studyMode;
      saveSettings(settings);
      syncSettingsUI();
      const def = STUDY_MODES.find((m) => m.id === settings.studyMode);
      if (def) onToast?.(`AI Mode: ${def.label} — ${def.shortDesc}`);
    });
  });

  // Context toggle
  ctxToggleBtn.addEventListener("click", () => {
    settings.includeContext = !settings.includeContext;
    saveSettings(settings);
    syncSettingsUI();
    onToast?.(settings.includeContext ? "Course grounding enabled." : "General chat mode (course notes excluded).");
  });

  // New chat
  drawer.querySelector(".ai-new-btn").addEventListener("click", () => {
    if (isStreaming) abortController?.abort();
    if (messages.length && !confirm("Start a fresh AI chat for this page?")) return;
    messages = [];
    pendingAttachments = [];
    saveChatHistory(scopeId, messages);
    renderAttachmentsPreview();
    renderMessages();
    renderQuickPrompts();
    textarea.focus();
  });

  // Settings panel
  settingsBtn.addEventListener("click", () => setSettingsOpen(!isSettingsOpen));
  drawer.querySelector(".ai-settings-done").addEventListener("click", () => setSettingsOpen(false));

  keyRevealBtn.addEventListener("click", () => {
    keyInput.type = keyInput.type === "password" ? "text" : "password";
  });

  drawer.querySelector(".ai-key-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = keyInput.value.trim();
    if (!val) {
      showKeyFeedback("Please paste your Gemini API key first.", "error");
      return;
    }
    keySaveBtn.disabled = true;
    keySaveBtn.textContent = "Testing...";
    showKeyFeedback(`Testing key with ${settings.model}...`, "info");
    try {
      await verifyGeminiKey(val, settings.model);
      setApiKey(val);
      syncSettingsUI();
      showKeyFeedback(`Key verified and saved locally for ${settings.model}!`, "success");
      renderMessages();
      setTimeout(() => setSettingsOpen(false), 750);
    } catch (err) {
      showKeyFeedback(err.message, "error");
    } finally {
      keySaveBtn.disabled = false;
      keySaveBtn.textContent = "Save & Test Key";
    }
  });

  keyClearBtn.addEventListener("click", () => {
    if (!confirm("Remove your saved Gemini API key from this browser?")) return;
    setApiKey("");
    keyInput.value = "";
    syncSettingsUI();
    showKeyFeedback("API key removed from this browser.", "info");
    renderMessages();
  });

  modelSelect.addEventListener("change", () => {
    settings.model = modelSelect.value;
    settings.thinkingLevel = resolveThinkingLevel(settings.model, settings.thinkingLevel);
    saveSettings(settings);
    syncSettingsUI();
  });

  thinkingSelect.addEventListener("change", () => {
    settings.thinkingLevel = resolveThinkingLevel(settings.model, thinkingSelect.value);
    saveSettings(settings);
    syncSettingsUI();
  });

  // Drag left-edge resizer
  let resizing = false;
  resizer.addEventListener("pointerdown", (e) => {
    resizing = true;
    resizer.setPointerCapture(e.pointerId);
    document.body.classList.add("ai-resizing");
  });
  resizer.addEventListener("pointermove", (e) => {
    if (!resizing) return;
    const maxW = Math.max(MIN_WIDTH, Math.floor(window.innerWidth * 0.72));
    panelWidth = Math.max(MIN_WIDTH, Math.min(maxW, Math.round(window.innerWidth - e.clientX)));
    document.documentElement.style.setProperty("--ai-width", `${panelWidth}px`);
  });
  const endResize = (e) => {
    if (!resizing) return;
    resizing = false;
    document.body.classList.remove("ai-resizing");
    try {
      localStorage.setItem(AI_WIDTH_STORAGE, String(panelWidth));
      resizer.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };
  resizer.addEventListener("pointerup", endResize);
  resizer.addEventListener("pointercancel", endResize);
  resizer.addEventListener("dblclick", () => {
    panelWidth = DEFAULT_WIDTH;
    document.documentElement.style.setProperty("--ai-width", `${panelWidth}px`);
    try {
      localStorage.setItem(AI_WIDTH_STORAGE, String(panelWidth));
    } catch {
      // ignore
    }
  });

  // Open / Close drawer with right-dock mutual exclusion
  function setOpen(next) {
    const target = !!next;
    if (target && !isOpen) {
      window.dispatchEvent(new CustomEvent("studyhub:drawer-open", { detail: { id: "tutor" } }));
    }
    isOpen = target;
    document.body.classList.toggle("ai-open", isOpen);
    drawer.setAttribute("aria-hidden", String(!isOpen));
    if (toggleBtn) {
      toggleBtn.classList.toggle("active", isOpen);
      toggleBtn.setAttribute("aria-expanded", String(isOpen));
    }
    if (isOpen) {
      renderQuickPrompts();
      scrollToBottom(true);
      setTimeout(() => {
        if (getApiKey()) textarea.focus();
      }, 140);
    }
  }

  window.addEventListener("studyhub:drawer-open", (e) => {
    if (e.detail?.id !== "tutor" && isOpen) {
      setOpen(false);
    }
  });

  toggleBtn?.addEventListener("click", () => setOpen(!isOpen));
  drawer.querySelector(".ai-close-btn").addEventListener("click", () => setOpen(false));

  // Keyboard shortcuts: Ctrl/Cmd+Shift+A toggles AI Tutor, Esc closes settings or drawer
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setOpen(!isOpen);
      return;
    }
    if (e.key === "Escape" && isOpen) {
      if (isSettingsOpen) {
        setSettingsOpen(false);
      } else if (!isStreaming) {
        setOpen(false);
      }
    }
  });

  /* ---------- Floating "Ask AI" Selection Pill (Course Pages) ---------- */

  if (course) {
    const selectPill = document.createElement("button");
    selectPill.type = "button";
    selectPill.className = "ai-select-pill hidden no-print";
    selectPill.textContent = "✨ Ask AI";
    document.body.appendChild(selectPill);

    let selectedSnippet = "";

    const hidePill = () => selectPill.classList.add("hidden");

    document.addEventListener("mouseup", (e) => {
      if (e.target.closest(".ai-drawer, .wb-drawer, .ai-select-pill, input, textarea, button")) return;
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) {
          hidePill();
          return;
        }
        const raw = sel.toString().trim().replace(/\s+/g, " ");
        if (raw.length < 6 || raw.length > 600) {
          hidePill();
          return;
        }
        const range = sel.getRangeAt(0);
        const container = range.commonAncestorContainer;
        const hostEl = container.nodeType === 1 ? container : container.parentElement;
        if (!hostEl?.closest(".main-container")) {
          hidePill();
          return;
        }
        const rect = range.getBoundingClientRect();
        if (!rect.width && !rect.height) {
          hidePill();
          return;
        }
        selectedSnippet = raw;
        const left = Math.max(12, Math.min(window.innerWidth - 110, rect.left + rect.width / 2 - 44));
        const top = Math.max(12, rect.top - 40);
        selectPill.style.left = `${left}px`;
        selectPill.style.top = `${top}px`;
        selectPill.classList.remove("hidden");
      }, 10);
    });

    document.addEventListener("mousedown", (e) => {
      if (!e.target.closest(".ai-select-pill")) hidePill();
    });
    window.addEventListener("scroll", hidePill, { passive: true });

    selectPill.addEventListener("click", () => {
      hidePill();
      window.getSelection()?.removeAllRanges();
      setOpen(true);
      textarea.value = `Explain this clearly from my notes:\n"${selectedSnippet}"`;
      autoResizeTextarea();
      textarea.focus();
    });
  }

  // Initial paint
  syncSettingsUI();
  renderMessages();
  renderQuickPrompts();

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!isOpen),
    isOpen: () => isOpen,
    askWithWhiteboard(snap) {
      setOpen(true);
      if (attachWhiteboardSnapshot(snap, "Check my whiteboard work step-by-step and tell me if I made any mistakes.")) {
        textarea.focus();
        onToast?.("Whiteboard snapshot attached to AI Tutor.");
      }
    },
    ask(promptText) {
      setOpen(true);
      if (promptText) {
        textarea.value = promptText;
        autoResizeTextarea();
      }
      textarea.focus();
    },
    refreshContext: () => renderQuickPrompts()
  };
}
