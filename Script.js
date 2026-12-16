const API_BASE_URL = "https://credit-risk-ml-system-jv7i.onrender.com";

const STORAGE_KEY = "aegis_credit_prediction_history_v1";

const VALID_CATEGORIES = {
  person_home_ownership: ["MORTGAGE", "OTHER", "OWN", "RENT"],
  loan_intent: [
    "DEBTCONSOLIDATION",
    "EDUCATION",
    "HOMEIMPROVEMENT",
    "MEDICAL",
    "PERSONAL",
    "VENTURE",
  ],
  loan_grade: ["A", "B", "C", "D", "E", "F", "G"],
  cb_person_default_on_file: ["N", "Y"],
};

let historyRecords = [];
let activeHistoryFilter = "ALL";
let distributionChartInstance = null;
let trendChartInstance = null;

const sections = {
  landing: document.getElementById("section-landing"),
  dashboard: document.getElementById("section-dashboard"),
  assess: document.getElementById("section-assess"),
  history: document.getElementById("section-history"),
};

const navLinks = document.querySelectorAll(".nav-link");
const navLinksContainer = document.getElementById("navLinks");
const mobileMenuBtn = document.getElementById("mobileMenuBtn");

function navigateTo(sectionName) {
  if (!sections[sectionName]) return;

  Object.entries(sections).forEach(([key, el]) => {
    el.classList.toggle("active", key === sectionName);
  });

  navLinks.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.section === sectionName);
  });

  navLinksContainer?.classList.remove("open");

  if (sectionName === "dashboard") {
    renderDashboard();
  } else if (sectionName === "history") {
    renderHistoryTable();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

navLinks.forEach((btn) => {
  btn.addEventListener("click", () => navigateTo(btn.dataset.section));
});

document.querySelectorAll("[data-nav]").forEach((el) => {
  el.addEventListener("click", (e) => {
    e.preventDefault();
    navigateTo(el.dataset.nav);
  });
});

document.querySelectorAll("[data-go-assess]").forEach((btn) => {
  btn.addEventListener("click", () => navigateTo("assess"));
});

document.getElementById("navGetStartedBtn")?.addEventListener("click", () => navigateTo("assess"));
document.getElementById("heroGetStartedBtn")?.addEventListener("click", () => navigateTo("assess"));
document
  .getElementById("heroExploreDashboardBtn")
  ?.addEventListener("click", () => navigateTo("dashboard"));
document
  .getElementById("dashboardViewAllHistoryBtn")
  ?.addEventListener("click", () => navigateTo("history"));

mobileMenuBtn?.addEventListener("click", () => {
  navLinksContainer?.classList.toggle("open");
});

function loadHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    historyRecords = Array.isArray(parsed) ? parsed : [];
  } catch {
    historyRecords = [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(historyRecords));
  } catch (err) {
    console.warn("Unable to save history to localStorage:", err);
  }
}

function addHistoryEntry(payload, result) {
  historyRecords.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    input: { ...payload },
    prediction: result.prediction,
    risk_level: result.risk_level,
    default_probability: Number(result.default_probability),
    non_default_probability: Number(result.non_default_probability),
  });
  saveHistory();
}

async function checkBackendHealth() {
  const dot = document.getElementById("apiStatusDot");
  const text = document.getElementById("apiStatusText");
  if (!dot || !text) return;

  try {
    const res = await fetch(`${API_BASE_URL}/api/health`);
    const rawText = await res.text();
    const data = rawText ? JSON.parse(rawText) : {};

    if (res.ok && data.model_loaded) {
      dot.className = "status-dot online";
      text.textContent = "API & Model Ready";
    } else {
      dot.className = "status-dot offline";
      text.textContent = "Model Not Loaded";
    }
  } catch {
    dot.className = "status-dot offline";
    text.textContent = "API Offline";
  }
}

function clearValidationErrors() {
  const banner = document.getElementById("formErrorBanner");
  if (banner) {
    banner.textContent = "";
    banner.classList.add("hidden");
  }
  document.querySelectorAll(".field-error").forEach((el) => {
    el.textContent = "";
  });
  document.querySelectorAll(".invalid").forEach((el) => {
    el.classList.remove("invalid");
  });
}

function setFieldError(name, msg) {
  document.getElementById(name)?.classList.add("invalid");
  const errEl = document.querySelector(`[data-error-for="${name}"]`);
  if (errEl) errEl.textContent = msg;
}

function collectAndValidateForm() {
  clearValidationErrors();
  let isValid = true;
  const payload = {};

  const numFields = [
    { name: "person_age", min: 18, max: 120, positiveOnly: false, label: "Age" },
    { name: "person_income", min: 1, max: 100000000, positiveOnly: true, label: "Annual income" },
    {
      name: "person_emp_length",
      min: 0,
      max: 80,
      positiveOnly: false,
      label: "Employment length",
    },
    { name: "loan_amnt", min: 1, max: 10000000, positiveOnly: true, label: "Loan amount" },
    { name: "loan_int_rate", min: 0, max: 100, positiveOnly: false, label: "Interest rate" },
    {
      name: "loan_percent_income",
      min: 0,
      max: 5,
      positiveOnly: false,
      label: "Loan % of income",
    },
    {
      name: "cb_person_cred_hist_length",
      min: 0,
      max: 100,
      positiveOnly: false,
      label: "Credit history length",
    },
  ];

  for (const cfg of numFields) {
    const raw = document.getElementById(cfg.name)?.value.trim();
    const num = Number(raw);

    if (raw === "" || Number.isNaN(num) || !Number.isFinite(num)) {
      setFieldError(cfg.name, `${cfg.label} is required.`);
      isValid = false;
    } else if (cfg.positiveOnly && num <= 0) {
      setFieldError(cfg.name, `${cfg.label} must be greater than 0.`);
      isValid = false;
    } else if (num < cfg.min || num > cfg.max) {
      setFieldError(cfg.name, `Must be between ${cfg.min} and ${cfg.max}.`);
      isValid = false;
    } else {
      payload[cfg.name] = num;
    }
  }

  for (const [field, allowed] of Object.entries(VALID_CATEGORIES)) {
    const val = document.getElementById(field)?.value || "";
    if (!allowed.includes(val)) {
      setFieldError(field, "Select a valid option.");
      isValid = false;
    } else {
      payload[field] = val;
    }
  }

  return { isValid, payload };
}

document.getElementById("calcLoanPctBtn")?.addEventListener("click", () => {
  const income = Number(document.getElementById("person_income")?.value);
  const loanAmnt = Number(document.getElementById("loan_amnt")?.value);
  const pctInput = document.getElementById("loan_percent_income");

  if (income > 0 && loanAmnt >= 0 && pctInput) {
    pctInput.value = (loanAmnt / income).toFixed(4);
    clearValidationErrors();
  } else {
    setFieldError("loan_percent_income", "Enter valid Annual Income and Loan Amount first.");
  }
});

document.getElementById("fillSampleLowBtn")?.addEventListener("click", () => {
  const sample = {
    person_age: 34,
    person_income: 92000,
    person_emp_length: 8,
    loan_amnt: 10000,
    loan_int_rate: 7.5,
    loan_intent: "EDUCATION",
    loan_grade: "A",
    person_home_ownership: "MORTGAGE",
    cb_person_cred_hist_length: 10,
    cb_person_default_on_file: "N",
    loan_percent_income: 0.11,
  };
  Object.entries(sample).forEach(([k, v]) => {
    const el = document.getElementById(k);
    if (el) el.value = v;
  });
  clearValidationErrors();
});

document.getElementById("fillSampleHighBtn")?.addEventListener("click", () => {
  const sample = {
    person_age: 22,
    person_income: 26000,
    person_emp_length: 1,
    loan_amnt: 18000,
    loan_int_rate: 18.5,
    loan_intent: "DEBTCONSOLIDATION",
    loan_grade: "E",
    person_home_ownership: "RENT",
    cb_person_cred_hist_length: 2,
    cb_person_default_on_file: "Y",
    loan_percent_income: 0.69,
  };
  Object.entries(sample).forEach(([k, v]) => {
    const el = document.getElementById(k);
    if (el) el.value = v;
  });
  clearValidationErrors();
});

function buildExplanation(input, result) {
  const defaultPct = (result.default_probability * 100).toFixed(2);
  const isHigh = result.prediction === 1 || result.risk_level === "High Risk";
  const pctIncomeDisp = (input.loan_percent_income * 100).toFixed(1);

  const drivers = [
    `loan grade ${input.loan_grade}`,
    `interest rate of ${input.loan_int_rate}%`,
    `loan-to-income ratio of ${pctIncomeDisp}% (${input.loan_percent_income})`,
    `previous default on file: ${input.cb_person_default_on_file}`,
  ];

  if (isHigh) {
    return `The calibrated XGBoost model classified this applicant as High Risk (Class 1) with a ${defaultPct}% default probability, driven by factors including ${drivers.join(", ")}.`;
  }
  return `The calibrated XGBoost model classified this applicant as Low Risk (Class 0) with a ${defaultPct}% default probability, evaluated across ${drivers.join(", ")}.`;
}

function renderPredictionResult(input, result) {
  document.getElementById("resultEmptyState")?.classList.add("hidden");
  document.getElementById("resultContent")?.classList.remove("hidden");

  const isHigh = result.prediction === 1 || result.risk_level === "High Risk";
  const defPct = Number((result.default_probability * 100).toFixed(2));
  const nonDefPct = Number((result.non_default_probability * 100).toFixed(2));

  const badge = document.getElementById("resultStatusBadge");
  const heading = document.getElementById("resultRiskLevel");
  const gauge = document.getElementById("circularGauge");

  if (badge) {
    badge.textContent = isHigh ? "High Risk" : "Low Risk";
    badge.className = `badge ${isHigh ? "badge-high" : "badge-low"}`;
  }

  if (heading) {
    heading.textContent = result.risk_level;
    heading.className = `result-risk-heading ${isHigh ? "text-high" : "text-low"}`;
  }

  if (gauge) {
    gauge.style.setProperty("--prob", String(Math.min(100, Math.max(0, defPct))));
    gauge.style.setProperty("--gauge-color", isHigh ? "#f43f5e" : "#10b981");
  }

  document.getElementById("gaugePercentText").textContent = `${defPct.toFixed(1)}%`;
  document.getElementById("defaultProbValue").textContent = `${defPct.toFixed(2)}%`;
  document.getElementById("nonDefaultProbValue").textContent = `${nonDefPct.toFixed(2)}%`;
  document.getElementById("resultExplanationText").textContent = buildExplanation(input, result);

  const rows = [
    ["Age", `${input.person_age} yrs`],
    ["Income", `$${Number(input.person_income).toLocaleString()}`],
    ["Employment", `${input.person_emp_length} yrs`],
    ["Loan", `$${Number(input.loan_amnt).toLocaleString()}`],
    ["Interest Rate", `${input.loan_int_rate}%`],
    ["Intent", input.loan_intent],
    ["Grade", input.loan_grade],
    ["Ownership", input.person_home_ownership],
    ["Credit History", `${input.cb_person_cred_hist_length} yrs`],
    ["Default on File", input.cb_person_default_on_file],
    ["Loan % Income", String(input.loan_percent_income)],
  ];

  const dl = document.getElementById("resultSummaryList");
  if (dl) {
    dl.innerHTML = rows
      .map(([k, v]) => `<div class="summary-row"><dt>${k}</dt><dd>${v}</dd></div>`)
      .join("");
  }
}

document.getElementById("predictionForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const { isValid, payload } = collectAndValidateForm();
  if (!isValid) return;

  const btn = document.getElementById("predictSubmitBtn");
  const spinner = document.getElementById("predictSpinner");
  const btnText = document.getElementById("predictBtnText");
  const banner = document.getElementById("formErrorBanner");

  btn.disabled = true;
  spinner?.classList.remove("hidden");
  btnText.textContent = "Predicting...";
  if (banner) {
    banner.textContent = "";
    banner.classList.add("hidden");
  }

  try {
    const res = await fetch(`${API_BASE_URL}/api/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const rawText = await res.text();
    let data = null;

    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`Invalid JSON (HTTP ${res.status}): ${rawText.slice(0, 200)}`);
      }
    }

    if (!res.ok) {
      const detail = data?.detail || rawText || `HTTP ${res.status} (empty response body)`;
      throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
    }

    if (!data) {
      throw new Error(`Empty response body with HTTP ${res.status}`);
    }

    renderPredictionResult(payload, data);
    addHistoryEntry(payload, data);
    renderDashboard();
    renderHistoryTable();
  } catch (err) {
    if (banner) {
      banner.textContent = `Prediction failed: ${err.message}`;
      banner.classList.remove("hidden");
    }
  } finally {
    btn.disabled = false;
    spinner?.classList.add("hidden");
    btnText.textContent = "Predict Credit Risk";
    if (window.lucide) window.lucide.createIcons();
  }
});

document.getElementById("predictAnotherBtn")?.addEventListener("click", () => {
  document.getElementById("predictionForm")?.reset();
  clearValidationErrors();
  document.getElementById("resultContent")?.classList.add("hidden");
  document.getElementById("resultEmptyState")?.classList.remove("hidden");
  document.getElementById("person_age")?.focus();
});

function renderDashboard() {
  const total = historyRecords.length;
  const low = historyRecords.filter((r) => r.risk_level === "Low Risk").length;
  const high = historyRecords.filter((r) => r.risk_level === "High Risk").length;
  const avg =
    total > 0
      ? historyRecords.reduce((s, r) => s + (Number(r.default_probability) || 0), 0) / total
      : 0;

  document.getElementById("kpiTotalPredictions").textContent = String(total);
  document.getElementById("kpiLowRisk").textContent = String(low);
  document.getElementById("kpiHighRisk").textContent = String(high);
  document.getElementById("kpiAvgDefaultProb").textContent = `${(avg * 100).toFixed(1)}%`;
  document.getElementById("kpiLowRiskPct").textContent = `${
    total > 0 ? ((low / total) * 100).toFixed(1) : "0.0"
  }% of total`;
  document.getElementById("kpiHighRiskPct").textContent = `${
    total > 0 ? ((high / total) * 100).toFixed(1) : "0.0"
  }% of total`;

  updateCharts(low, high);
  const recentContainer = document.getElementById("dashboardRecentContainer");
  if (recentContainer) {
    recentContainer.innerHTML = buildRowsHtml(historyRecords.slice(0, 5));
  }
}

function updateCharts(low, high) {
  const distCtx = document.getElementById("riskDistributionChart");
  const trendCtx = document.getElementById("probabilityTrendChart");
  if (!distCtx || !trendCtx || typeof Chart === "undefined") return;

  distributionChartInstance?.destroy();
  trendChartInstance?.destroy();

  distributionChartInstance = new Chart(distCtx, {
    type: "doughnut",
    data: {
      labels: ["Low Risk", "High Risk"],
      datasets: [
        {
          data: [low, high],
          backgroundColor: ["rgba(16, 185, 129, 0.82)", "rgba(244, 63, 94, 0.82)"],
          borderColor: ["#10b981", "#f43f5e"],
          borderWidth: 1.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { color: "#cbd5e1" } } },
    },
  });

  const recent = [...historyRecords].slice(0, 10).reverse();
  trendChartInstance = new Chart(trendCtx, {
    type: "line",
    data: {
      labels: recent.map((_, i) => `#${i + 1}`),
      datasets: [
        {
          label: "Default Probability (%)",
          data: recent.map((r) => Number((r.default_probability * 100).toFixed(2))),
          borderColor: "#22d3ee",
          backgroundColor: "rgba(34, 211, 238, 0.14)",
          fill: true,
          tension: 0.35,
          pointBackgroundColor: "#3b82f6",
          pointRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { ticks: { color: "#94a3b8" }, grid: { color: "rgba(148, 163, 184, 0.1)" } },
        y: {
          min: 0,
          max: 100,
          ticks: { color: "#94a3b8", callback: (v) => `${v}%` },
          grid: { color: "rgba(148, 163, 184, 0.1)" },
        },
      },
      plugins: { legend: { labels: { color: "#cbd5e1" } } },
    },
  });
}

function buildRowsHtml(records) {
  if (!records.length) {
    return `<div class="empty-table-msg">No prediction records match the current view.</div>`;
  }

  const rows = records
    .map((item) => {
      const inp = item.input || {};
      const isHigh = item.risk_level === "High Risk";
      return `
        <tr>
          <td>${new Date(item.timestamp).toLocaleString()}</td>
          <td>Age ${inp.person_age ?? "-"} · $${Number(inp.person_income || 0).toLocaleString()}</td>
          <td>$${Number(inp.loan_amnt || 0).toLocaleString()} · Grade ${inp.loan_grade ?? "-"} · ${
        inp.loan_intent ?? "-"
      }</td>
          <td><strong>${(Number(item.default_probability) * 100).toFixed(2)}%</strong></td>
          <td><span class="badge ${isHigh ? "badge-high" : "badge-low"}">${item.risk_level}</span></td>
        </tr>`;
    })
    .join("");

  return `<table><thead><tr><th>Time</th><th>Applicant</th><th>Loan</th><th>Default Prob.</th><th>Risk</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderHistoryTable() {
  const container = document.getElementById("historyTableContainer");
  if (!container) return;

  const q = (document.getElementById("historySearchInput")?.value || "").trim().toLowerCase();
  const filtered = historyRecords.filter((rec) => {
    const okRisk = activeHistoryFilter === "ALL" || rec.risk_level === activeHistoryFilter;
    if (!okRisk) return false;
    if (!q) return true;
    return JSON.stringify(rec).toLowerCase().includes(q);
  });

  container.innerHTML = buildRowsHtml(filtered);
}

document.getElementById("historySearchInput")?.addEventListener("input", renderHistoryTable);

document.querySelectorAll(".filter-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    activeHistoryFilter = pill.dataset.filter;
    renderHistoryTable();
  });
});

document.getElementById("clearHistoryBtn")?.addEventListener("click", () => {
  if (!historyRecords.length) return;
  historyRecords = [];
  saveHistory();
  renderDashboard();
  renderHistoryTable();
});

document.addEventListener("DOMContentLoaded", () => {
  if (window.lucide) window.lucide.createIcons();
  loadHistory();
  renderDashboard();
  renderHistoryTable();
  checkBackendHealth();
});