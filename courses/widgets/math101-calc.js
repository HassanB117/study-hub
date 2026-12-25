/* ==========================================================================
   Math 101 Custom Widget — Book-Accurate Financial Math Checker (Chapter 6)
   Plugged into courses/math101-final.html via Study Hub's `widget` block.
   ========================================================================== */

function fmt3(x) {
  return Number(x).toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3
  });
}

export function mountMath101FinancialCalc(host, { renderMath }) {
  host.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
      <div>
        <h3 style="margin-bottom:2px;">🧮 Interactive Book-Accurate Financial Math Checker</h3>
        <p class="muted-text" style="margin:0;font-size:0.86rem;">Check ANY Chapter 6 exercise (Q 6/1–6/35) using your exact textbook conventions (3 decimal places).</p>
      </div>
      <div class="filter-bar sh-calc-tabs" style="margin:0;">
        <button class="pill-btn active" data-calcmode="simple" type="button">Simple Interest</button>
        <button class="pill-btn" data-calcmode="dates" type="button">Date Counter (Days)</button>
        <button class="pill-btn" data-calcmode="compound" type="button">Compound Interest</button>
      </div>
    </div>

    <div class="sh-calc-pane" data-pane="simple">
      <div class="calc-grid">
        <div class="field"><label>Principal $P$ (SAR)</label><input class="si-P" type="number" value="6000" step="any"></div>
        <div class="field"><label>Stated Rate (%)</label><input class="si-r" type="number" value="1.5" step="any"></div>
        <div class="field"><label>Rate Period</label>
          <select class="si-rper">
            <option value="1">Annually (× 1)</option>
            <option value="2">Semi-annually (× 2)</option>
            <option value="3">Every 4 months (× 3)</option>
            <option value="4">Quarterly (× 4)</option>
            <option value="6" selected>Every 2 months (× 6)</option>
            <option value="12">Monthly (× 12)</option>
          </select>
        </div>
        <div class="field"><label>Time Value</label><input class="si-t" type="number" value="250" step="any"></div>
        <div class="field"><label>Time Basis</label>
          <select class="si-tbasis">
            <option value="years">Years</option>
            <option value="months">Months (÷ 12)</option>
            <option value="comm" selected>Days — Commercial (÷ 360)</option>
            <option value="ord365">Days — Ordinary Simple Yr (÷ 365)</option>
            <option value="ord366">Days — Ordinary Leap Yr (÷ 366)</option>
          </select>
        </div>
      </div>
      <button class="btn btn-primary btn-sm sh-run-simple" type="button">Calculate Step-by-Step</button>
      <div class="calc-output si-out"></div>
    </div>

    <div class="sh-calc-pane hidden" data-pane="dates">
      <div class="calc-grid">
        <div class="field"><label>Principal $P$ (SAR)</label><input class="dt-P" type="number" value="15000" step="any"></div>
        <div class="field"><label>Annual Rate (%)</label><input class="dt-r" type="number" value="12" step="any"></div>
        <div class="field"><label>Deposit Date</label><input class="dt-start" type="date" value="2023-01-16"></div>
        <div class="field"><label>Withdrawal Date</label><input class="dt-end" type="date" value="2023-09-12"></div>
      </div>
      <button class="btn btn-primary btn-sm sh-run-dates" type="button">Count Days &amp; Compute Both $I_o$ and $I_c$</button>
      <div class="calc-output dt-out"></div>
    </div>

    <div class="sh-calc-pane hidden" data-pane="compound">
      <div class="calc-grid">
        <div class="field"><label>Principal $P$ (SAR)</label><input class="ci-P" type="number" value="5500" step="any"></div>
        <div class="field"><label>Stated Rate (%)</label><input class="ci-r" type="number" value="10" step="any"></div>
        <div class="field"><label>Stated Rate Period</label>
          <select class="ci-rper">
            <option value="1" selected>Annually</option>
            <option value="2">Semi-annually (mismatch if added yearly)</option>
            <option value="4">Quarterly (mismatch if added yearly)</option>
          </select>
        </div>
        <div class="field"><label>Interest Added Every ($m$)</label>
          <select class="ci-m">
            <option value="1">Every year (m = 1)</option>
            <option value="2">Every 6 months (m = 2)</option>
            <option value="3">Every 4 months (m = 3)</option>
            <option value="4" selected>Every 3 months (m = 4)</option>
            <option value="12">Every month (m = 12)</option>
          </select>
        </div>
        <div class="field"><label>Duration $t$ (Years)</label><input class="ci-t" type="number" value="5" step="any"></div>
      </div>
      <button class="btn btn-primary btn-sm sh-run-compound" type="button">Calculate Compound $S$ &amp; $I$</button>
      <div class="calc-output ci-out"></div>
    </div>
  `;

  host.querySelectorAll(".sh-calc-tabs .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      host.querySelectorAll(".sh-calc-tabs .pill-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      host.querySelectorAll(".sh-calc-pane").forEach((p) => {
        p.classList.toggle("hidden", p.dataset.pane !== btn.dataset.calcmode);
      });
      renderMath(host);
    });
  });

  function runSimple() {
    const P = parseFloat(host.querySelector(".si-P").value) || 0;
    const rStated = parseFloat(host.querySelector(".si-r").value) || 0;
    const mult = parseFloat(host.querySelector(".si-rper").value) || 1;
    const tVal = parseFloat(host.querySelector(".si-t").value) || 0;
    const basis = host.querySelector(".si-tbasis").value;

    const rAnn = rStated * mult;
    let tFrac = tVal;
    let tFormula = `${tVal}`;
    if (basis === "months") { tFrac = tVal / 12; tFormula = `\\frac{${tVal}}{12}`; }
    else if (basis === "comm") { tFrac = tVal / 360; tFormula = `\\frac{${tVal}}{360}`; }
    else if (basis === "ord365") { tFrac = tVal / 365; tFormula = `\\frac{${tVal}}{365}`; }
    else if (basis === "ord366") { tFrac = tVal / 366; tFormula = `\\frac{${tVal}}{366}`; }

    const I = P * (rAnn / 100) * tFrac;
    const S = P + I;
    const out = host.querySelector(".si-out");
    out.innerHTML = `
      <div><strong>Step 1 — Annual Rate:</strong> ${mult > 1 ? `$r = ${rStated}\\% \\times ${mult} = ${rAnn}\\%$ annually` : `$r = ${rAnn}\\%$ annually`}</div>
      <div style="margin-top:6px;"><strong>Step 2 — Simple Interest:</strong> $I = ${P} \\times \\frac{${rAnn}}{100} \\times ${tFormula} =$ <strong class="mono" style="color:var(--success);">${fmt3(I)} SAR</strong></div>
      <div style="margin-top:6px;"><strong>Step 3 — Total Amount:</strong> $S = P + I = ${P} + ${fmt3(I)} =$ <strong class="mono" style="color:var(--primary);">${fmt3(S)} SAR</strong></div>
    `;
    renderMath(out);
  }

  function runDates() {
    const P = parseFloat(host.querySelector(".dt-P").value) || 0;
    const r = parseFloat(host.querySelector(".dt-r").value) || 0;
    const sStr = host.querySelector(".dt-start").value;
    const eStr = host.querySelector(".dt-end").value;
    const out = host.querySelector(".dt-out");
    if (!sStr || !eStr) { out.innerHTML = "Please choose both dates."; return; }

    const [sy, sm, sd] = sStr.split("-").map(Number);
    const [ey, em, ed] = eStr.split("-").map(Number);
    const d1 = new Date(Date.UTC(sy, sm - 1, sd));
    const d2 = new Date(Date.UTC(ey, em - 1, ed));
    if (d2 <= d1) { out.innerHTML = "Withdrawal date must be after deposit date."; return; }

    const isLeap = sy % 4 === 0;
    const monthDays = (y, m) => [31, y % 4 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
    const sameDay = sd === ed;
    const exactMonths = (ey - sy) * 12 + (em - sm);
    const exactDays = Math.round((d2 - d1) / 86400000);

    const parts = [];
    if (sy === ey && sm === em) {
      parts.push(`${ed - sd}`);
    } else {
      parts.push(`(${monthDays(sy, sm)} - ${sd}) = ${monthDays(sy, sm) - sd}`);
      let cy = sy;
      let cm = sm + 1;
      while (cy < ey || (cy === ey && cm < em)) {
        if (cm > 12) { cm = 1; cy++; }
        if (cy === ey && cm === em) break;
        parts.push(`${monthDays(cy, cm)}`);
        cm++;
      }
      parts.push(`${ed}`);
    }

    const ordDiv = isLeap ? 366 : 365;
    const Io = P * (r / 100) * (exactDays / ordDiv);
    const Ic = P * (r / 100) * (exactDays / 360);
    const Im = P * (r / 100) * (exactMonths / 12);

    out.innerHTML = `
      ${sameDay ? `<div class="sh-callout variant-warn" style="margin-bottom:10px;"><strong>⚠️ Same Day of Month Detected (${sd}th to ${ed}th)!</strong><br>Per Book p. 183, treat as <strong>${exactMonths} exact months</strong>: $I = ${P} \\times \\frac{${r}}{100} \\times \\frac{${exactMonths}}{12} =$ <strong class="mono">${fmt3(Im)} SAR</strong>, $S =$ <strong class="mono">${fmt3(P + Im)} SAR</strong>.</div>` : ""}
      <div><strong>Year Check:</strong> ${sy} is a <strong>${isLeap ? "Leap Year (Feb = 29, Ordinary ÷ 366)" : "Simple Year (Feb = 28, Ordinary ÷ 365)"}</strong>.</div>
      <div style="margin-top:5px;"><strong>Day Breakdown:</strong> $n =$ ${parts.join(" + ")} $=$ <strong class="mono">${exactDays} days</strong></div>
      <div style="margin-top:8px;">• <strong>Ordinary Interest ($\\div ${ordDiv}$):</strong> $I_o =$ <strong class="mono" style="color:var(--success);">${fmt3(Io)} SAR</strong> &rarr; $S_o =$ <strong class="mono">${fmt3(P + Io)} SAR</strong></div>
      <div style="margin-top:5px;">• <strong>Commercial Interest ($\\div 360$):</strong> $I_c =$ <strong class="mono" style="color:var(--part-c);">${fmt3(Ic)} SAR</strong> &rarr; $S_c =$ <strong class="mono">${fmt3(P + Ic)} SAR</strong></div>
    `;
    renderMath(out);
  }

  function runCompound() {
    const P = parseFloat(host.querySelector(".ci-P").value) || 0;
    const rStated = parseFloat(host.querySelector(".ci-r").value) || 0;
    const rPer = parseFloat(host.querySelector(".ci-rper").value) || 1;
    const m = parseFloat(host.querySelector(".ci-m").value) || 1;
    const t = parseFloat(host.querySelector(".ci-t").value) || 0;

    const rAnn = rStated * rPer;
    const periodRate = (rAnn / 100) / m;
    const totalPeriods = t * m;
    const S = P * Math.pow(1 + periodRate, totalPeriods);
    const I = S - P;

    const out = host.querySelector(".ci-out");
    out.innerHTML = `
      <div><strong>Step 1 — Annual Rate:</strong> ${rPer > 1 ? `Rate-period mismatch (Book pp. 194–195): $r = ${rStated}\\% \\times ${rPer} = ${rAnn}\\%$ annually.` : `$r = ${rAnn}\\%$ annually.`}</div>
      <div style="margin-top:6px;"><strong>Step 2 — Formula:</strong> ${
        m === 1
          ? `$S = ${P}\\left(1 + \\frac{${rAnn}}{100}\\right)^{${t}}$`
          : `$m = ${m}$, $\\frac{r}{m} = ${(rAnn / m).toFixed(4).replace(/\.?0+$/, "")}\\%$, $t \\times m = ${totalPeriods}$ &rarr; $S = ${P}\\left(1 + \\frac{${rAnn / 100}}{${m}}\\right)^{${totalPeriods}}$`
      }</div>
      <div style="margin-top:6px;"><strong>Step 3 — Results (3 d.p.):</strong> Total $S =$ <strong class="mono" style="color:var(--primary);">${fmt3(S)} SAR</strong> &nbsp;|&nbsp; Compound Interest $I = S - P =$ <strong class="mono" style="color:var(--success);">${fmt3(I)} SAR</strong></div>
    `;
    renderMath(out);
  }

  host.querySelector(".sh-run-simple").addEventListener("click", runSimple);
  host.querySelector(".sh-run-dates").addEventListener("click", runDates);
  host.querySelector(".sh-run-compound").addEventListener("click", runCompound);

  runSimple();
  runDates();
  runCompound();
  renderMath(host);
}
