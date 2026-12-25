/* ==========================================================================
   Study Hub — Lazy KaTeX & Font Loader
   Only loads KaTeX when a course enables `features.math = true`.
   Only loads Cairo Arabic font when a course enables `features.arabic = true`.
   ========================================================================== */

const KATEX_VERSION = "0.16.11";
const KATEX_BASE = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist`;

let katexLoadPromise = null;
let mathEnabled = false;

function injectStylesheet(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
}

function injectScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === "true") return resolve();
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.crossOrigin = "anonymous";
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve();
    };
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

export function ensureArabicFont() {
  injectStylesheet(
    "https://fonts.googleapis.com/css2?family=Cairo:wght@500;600;700;800&display=swap"
  );
}

export function ensureMathSupport() {
  mathEnabled = true;
  if (window.renderMathInElement) return Promise.resolve();
  if (katexLoadPromise) return katexLoadPromise;

  injectStylesheet(`${KATEX_BASE}/katex.min.css`);
  katexLoadPromise = injectScript(`${KATEX_BASE}/katex.min.js`)
    .then(() => injectScript(`${KATEX_BASE}/contrib/auto-render.min.js`))
    .catch(() => {
      // Fail gracefully offline if CDN isn't reachable
      katexLoadPromise = null;
    });

  return katexLoadPromise;
}

export function renderMath(root = document.body) {
  if (!mathEnabled || !root) return;
  const doRender = () => {
    if (!window.renderMathInElement) return;
    try {
      window.renderMathInElement(root, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false }
        ],
        throwOnError: false
      });
    } catch {
      // ignore math rendering glitches
    }
  };

  if (window.renderMathInElement) {
    doRender();
  } else if (katexLoadPromise) {
    katexLoadPromise.then(doRender);
  }
}
