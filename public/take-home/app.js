import { CHANGELOG, COMMON_SOURCES, DEFAULT_YEAR, SUPPORTED_YEARS, getTaxRule } from "../lib/tax/rules.js";
import { calcTakeHome } from "../lib/tax/engine.js";
import {
  decodeStateFromHash,
  encodeStateToHash,
  escapeHtml,
  fmtInputInt,
  fmtMan,
  fmtManCompact,
  fmtNum,
  fmtPct,
  fmtYen,
  parseNumberInput,
} from "../lib/tax/format.js";
import { renderReferenceTables, renderTraceGroups } from "../lib/tax/trace-ui.js";

const COLORS = {
  net: "#22D3EE",
  incomeTax: "#FBBF24",
  residentTax: "#38BDF8",
  siEE: "#A78BFA",
  siER: "#64748B",
  rateLine: "#F87171",
  grid: "#1E3656",
  tick: "#94A3B8",
  pension: "#22D3EE",
  health: "#38BDF8",
  nursing: "#A78BFA",
  emp: "#34D399",
  child: "#FBBF24",
};

const DEFAULT_RANGES_MAN = {
  100000: { min: 10, max: 1000 },
  1000000: { min: 100, max: 2000 },
  10000000: { min: 1000, max: 10000 },
};
const MAX_TABLE_ROWS = 500;
const MAX_CHART_POINTS = 40;

const state = {
  year: DEFAULT_YEAR,
  salaryInputMode: "annual", // "annual" | "monthly"
  annualIncome: 7000000,
  bonusMonths: 4,
  bonusCount: 2,
  monthlySalary: 437500,
  bonusPerPayment: 875000,
  age40Plus: true,
  hasIncomeAdjustment: false,
  step: 1000000,
  tableMinMan: 100,
  tableMaxMan: 2000,
  colMode: "summary",
  traceOpenAll: true,
};

let breakdownChart = null;
let trendChart = null;
let siRateChart = null;

function getCalcParams(overrideAnnualIncome = null) {
  if (overrideAnnualIncome !== null) {
    return {
      year: state.year,
      salaryInputMode: "annual",
      annualIncome: overrideAnnualIncome,
      bonusMonths: state.bonusMonths,
      bonusCount: state.bonusCount,
      age40Plus: state.age40Plus,
      hasIncomeAdjustment: state.hasIncomeAdjustment,
    };
  }
  if (state.salaryInputMode === "monthly") {
    return {
      year: state.year,
      salaryInputMode: "monthly",
      monthlySalary: state.monthlySalary,
      bonusPerPayment: state.bonusPerPayment,
      bonusCount: state.bonusCount,
      age40Plus: state.age40Plus,
      hasIncomeAdjustment: state.hasIncomeAdjustment,
    };
  }
  return {
    year: state.year,
    salaryInputMode: "annual",
    annualIncome: state.annualIncome,
    bonusMonths: state.bonusMonths,
    bonusCount: state.bonusCount,
    age40Plus: state.age40Plus,
    hasIncomeAdjustment: state.hasIncomeAdjustment,
  };
}

function getEffectiveAnnualIncome() {
  if (state.salaryInputMode === "monthly") {
    const bonusAnnual = state.bonusCount > 0 ? state.bonusPerPayment * state.bonusCount : 0;
    return Math.round(state.monthlySalary * 12 + bonusAnnual);
  }
  return state.annualIncome;
}

function applyHashPreset() {
  const preset = decodeStateFromHash(window.location.hash, "preset");
  if (!preset || typeof preset !== "object") return;
  if (SUPPORTED_YEARS.includes(Number(preset.year))) state.year = Number(preset.year);
  if (Number.isFinite(Number(preset.income)) && Number(preset.income) >= 0) {
    state.annualIncome = Math.round(Number(preset.income));
  }
  if (Number.isFinite(Number(preset.bonusMonths))) state.bonusMonths = Number(preset.bonusMonths);
  if ([0, 1, 2, 3, 4].includes(Number(preset.bonusCount))) state.bonusCount = Number(preset.bonusCount);
  if (typeof preset.age40Plus === "boolean") state.age40Plus = preset.age40Plus;
  if (typeof preset.hasIncomeAdjustment === "boolean") state.hasIncomeAdjustment = preset.hasIncomeAdjustment;
  if (preset.salaryInputMode === "monthly") {
    state.salaryInputMode = "monthly";
    if (Number.isFinite(Number(preset.monthlySalary))) state.monthlySalary = Math.max(0, Math.round(Number(preset.monthlySalary)));
    if (Number.isFinite(Number(preset.bonusPerPayment))) state.bonusPerPayment = Math.max(0, Math.round(Number(preset.bonusPerPayment)));
  } else {
    const hasBonus = state.bonusCount > 0 && state.bonusMonths > 0;
    const m = state.annualIncome / (12 + (hasBonus ? state.bonusMonths : 0));
    state.monthlySalary = Math.round(m);
    state.bonusPerPayment = hasBonus ? Math.round((m * state.bonusMonths) / state.bonusCount) : 0;
  }
}

function getIncomesForStep() {
  const minMan = Math.max(0, Number(state.tableMinMan) || 0);
  const maxMan = Math.max(minMan, Number(state.tableMaxMan) || minMan);
  const start = Math.round(minMan * 10000);
  const end = Math.round(maxMan * 10000);
  const list = [];
  let truncated = false;
  for (let v = start; v <= end; v += state.step) {
    if (list.length >= MAX_TABLE_ROWS) {
      truncated = true;
      break;
    }
    list.push(v);
  }
  if (list.length === 0) list.push(start);
  return { list, truncated };
}

function syncControls(currentResult = null) {
  const isMonthly = state.salaryInputMode === "monthly";
  const hasBonusCount = state.bonusCount > 0;
  document.getElementById("year-select").value = String(state.year);

  document.querySelectorAll("[data-input-mode]").forEach((btn) => {
    btn.classList.toggle("btn--active", btn.dataset.inputMode === state.salaryInputMode);
  });

  const incomeEl = document.getElementById("income-input");
  const bonusMonthsEl = document.getElementById("bonus-months");
  const bonusCountEl = document.getElementById("bonus-count");
  const monthlyEl = document.getElementById("monthly-salary-input");
  const bonusAmtEl = document.getElementById("bonus-amount-input");

  // モードに応じて不要項目を非活性（算出値を表示）
  incomeEl.disabled = isMonthly;
  bonusMonthsEl.disabled = isMonthly || !hasBonusCount;
  bonusCountEl.disabled = false;
  monthlyEl.disabled = !isMonthly;
  bonusAmtEl.disabled = !isMonthly || !hasBonusCount;

  const displayAnnual = currentResult ? currentResult.annualIncome : getEffectiveAnnualIncome();
  const displayMonthly = currentResult ? Math.round(currentResult.socialInsurance.monthlySalary) : state.monthlySalary;
  const displayBonusEach = currentResult ? Math.round(currentResult.socialInsurance.bonusPerPayment) : state.bonusPerPayment;
  const displayBonusMonths = currentResult ? Math.round(currentResult.socialInsurance.bonusMonths * 10) / 10 : state.bonusMonths;

  incomeEl.value = fmtInputInt(isMonthly ? displayAnnual : state.annualIncome);
  bonusMonthsEl.value = String(isMonthly ? displayBonusMonths : hasBonusCount ? state.bonusMonths : 0);
  bonusCountEl.value = String(state.bonusCount);
  monthlyEl.value = fmtInputInt(isMonthly ? state.monthlySalary : displayMonthly);
  bonusAmtEl.value = fmtInputInt(!hasBonusCount ? 0 : isMonthly ? state.bonusPerPayment : displayBonusEach);

  document.getElementById("age-40-plus").checked = state.age40Plus;
  document.getElementById("has-income-adj").checked = state.hasIncomeAdjustment;

  document.querySelectorAll("[data-step]").forEach((btn) => {
    btn.classList.toggle("btn--active", Number(btn.dataset.step) === state.step);
  });
  const minEl = document.getElementById("table-min-man");
  const maxEl = document.getElementById("table-max-man");
  minEl.value = fmtInputInt(state.tableMinMan);
  maxEl.value = fmtInputInt(state.tableMaxMan);

  document.querySelectorAll("[data-colmode]").forEach((btn) => {
    btn.classList.toggle("btn--active", btn.dataset.colmode === state.colMode);
  });

  const effectiveAnnual = currentResult ? currentResult.annualIncome : getEffectiveAnnualIncome();
  const hash = encodeStateToHash(
    {
      year: state.year,
      income: effectiveAnnual,
      bonusMonths: state.bonusMonths,
      bonusCount: state.bonusCount,
      age40Plus: state.age40Plus,
      hasIncomeAdjustment: state.hasIncomeAdjustment,
    },
    "preset"
  );
  document.getElementById("link-to-furusato").href = `/furusato/${hash}`;
}

function renderYearMeta(rule) {
  const badge = document.getElementById("year-status-badge");
  const banner = document.getElementById("projected-banner");
  const summary = document.getElementById("year-summary-text");

  summary.textContent = rule.summary;
  if (rule.status === "projected") {
    badge.textContent = "予定/推計";
    badge.className = "badge badge--projected";
    banner.hidden = false;
    banner.textContent = `【予定/推計値】${rule.year}年（${rule.era}）: ${rule.statusNote}`;
  } else {
    badge.textContent = "確定";
    badge.className = "badge";
    banner.hidden = true;
    banner.textContent = "";
  }
}

function renderKpis(result) {
  const grid = document.getElementById("kpi-grid");
  const items = [
    {
      label: "手取り年収",
      value: fmtMan(result.netIncome, 1),
      sub: `${fmtYen(result.netIncome)}（月額平均 ${fmtYen(result.netIncome / 12)}）`,
      accent: true,
    },
    {
      label: "本人負担 控除率（税+社保）",
      value: fmtPct(result.deductionRate, 2),
      sub: `控除額 ${fmtYen(result.deductionAmount)}`,
    },
    {
      label: "真の年収（会社負担社保込）",
      value: fmtMan(result.trueIncome, 1),
      sub: `事業主社保 +${fmtYen(result.socialInsurance.employer.total)}`,
    },
    {
      label: "真の控除率（労使社保+税）",
      value: fmtPct(result.trueDeductionRate, 2),
      sub: `真の控除額 ${fmtYen(result.trueDeductionAmount)}`,
      accent: true,
    },
    {
      label: "支払終了日（Tax Freedom Day）",
      value: result.taxFreedomDate,
      sub: `控除 ${result.taxFreeMonths.toFixed(1)}ヶ月 / ${result.taxFreeDays.toFixed(0)}日`,
      small: true,
    },
    {
      label: "所得税（復興税含む）",
      value: fmtYen(result.incomeTax.total),
      sub: `限界税率 ${fmtPct(result.incomeTax.bracketRate, 0)} / 課税所得 ${fmtMan(result.incomeTax.taxableIncome, 0)}`,
      small: true,
    },
    {
      label: "住民税（年税額・東京23区標準）",
      value: fmtYen(result.residentTax.total),
      sub: `月額 ${fmtYen(result.residentTax.total / 12)}（均等割+森林税 ${fmtYen(result.residentTax.perCapitaTotal + result.residentTax.forestTax)}）`,
      small: true,
    },
    {
      label: "社会保険料（本人負担）",
      value: fmtYen(result.socialInsurance.employee.total),
      sub: `労使合計 ${fmtYen(result.socialInsurance.total)}`,
      small: true,
    },
  ];

  grid.innerHTML = items
    .map(
      (item) => `
      <div class="kpi-card${item.accent ? " kpi-card--accent" : ""}">
        <p class="kpi-label">${escapeHtml(item.label)}</p>
        <p class="kpi-value${item.small ? " kpi-value--sm" : ""}">${escapeHtml(item.value)}</p>
        <p class="kpi-sub">${escapeHtml(item.sub)}</p>
      </div>`
    )
    .join("");
}

function renderIncomeTable(incomes, activeAnnualIncome, truncated = false) {
  const thead = document.getElementById("income-thead");
  const tbody = document.getElementById("income-tbody");
  const noteEl = document.getElementById("table-range-note");
  const stepLabel = state.step >= 1000000 ? `${state.step / 10000}万Up増` : "10万Up増";

  if (truncated) {
    noteEl.hidden = false;
    noteEl.textContent = `※ 表示行数が上限（${MAX_TABLE_ROWS}行）を超えるため、先頭 ${MAX_TABLE_ROWS} 行までを表示しています。範囲を狭めるか単位を大きくしてください。`;
  } else {
    noteEl.hidden = true;
    noteEl.textContent = "";
  }

  if (state.colMode === "summary") {
    thead.innerHTML = `
      <tr>
        <th class="col-left">額面年収</th>
        <th class="col-right">所得税</th>
        <th class="col-right">住民税</th>
        <th class="col-right">社会保険(本人)</th>
        <th class="col-right">手取り額</th>
        <th class="col-right">控除率</th>
        <th class="col-right">真の年収</th>
        <th class="col-right">真の控除率</th>
        <th class="col-right">${escapeHtml(stepLabel)}</th>
        <th class="col-right">支払終了日</th>
      </tr>`;
  } else {
    thead.innerHTML = `
      <tr>
        <th class="col-left">額面年収</th>
        <th class="col-right">月給</th>
        <th class="col-right">賞与(1回)</th>
        <th class="col-right">健保(本)</th>
        <th class="col-right">厚年(本)</th>
        <th class="col-right">介護(本)</th>
        <th class="col-right">雇用(本)</th>
        <th class="col-right">支援金(本)</th>
        <th class="col-right">事業主社保</th>
        <th class="col-right">課税所得(所)</th>
        <th class="col-right">所得税</th>
        <th class="col-right">復興税</th>
        <th class="col-right">住民税</th>
        <th class="col-right">手取り額</th>
        <th class="col-right">真の手取り率</th>
        <th class="col-right">控除月数</th>
        <th class="col-right">控除日数</th>
      </tr>`;
  }

  let prev = null;
  const rows = incomes.map((income) => {
    const r = calcTakeHome(getCalcParams(income));
    const incDiff = prev && income - prev.annualIncome === state.step ? r.netIncome - prev.netIncome : null;
    prev = r;
    const isSelected = r.annualIncome === activeAnnualIncome;
    const rowCls = isSelected ? ' class="row-clickable row-selected"' : ' class="row-clickable"';

    if (state.colMode === "summary") {
      return `
        <tr data-income="${r.annualIncome}"${rowCls}>
          <td class="col-left">${fmtManCompact(r.annualIncome)}</td>
          <td class="col-right">${fmtNum(r.incomeTax.total)}</td>
          <td class="col-right">${fmtNum(r.residentTax.total)}</td>
          <td class="col-right">${fmtNum(r.socialInsurance.employee.total)}</td>
          <td class="col-right text-accent">${fmtNum(r.netIncome)}</td>
          <td class="col-right">${fmtPct(r.deductionRate, 1)}</td>
          <td class="col-right">${fmtNum(r.trueIncome)}</td>
          <td class="col-right">${fmtPct(r.trueDeductionRate, 1)}</td>
          <td class="col-right">${incDiff !== null ? fmtNum(incDiff) : "—"}</td>
          <td class="col-right">${r.taxFreedomDate}</td>
        </tr>`;
    }

    const ee = r.socialInsurance.employee;
    return `
      <tr data-income="${r.annualIncome}"${rowCls}>
        <td class="col-left">${fmtManCompact(r.annualIncome)}</td>
        <td class="col-right">${fmtNum(Math.round(r.socialInsurance.monthlySalary))}</td>
        <td class="col-right">${fmtNum(Math.round(r.socialInsurance.bonusPerPayment))}</td>
        <td class="col-right">${fmtNum(ee.health)}</td>
        <td class="col-right">${fmtNum(ee.pension)}</td>
        <td class="col-right">${fmtNum(ee.nursing)}</td>
        <td class="col-right">${fmtNum(ee.employment)}</td>
        <td class="col-right">${fmtNum(ee.childSupport)}</td>
        <td class="col-right">${fmtNum(r.socialInsurance.employer.total)}</td>
        <td class="col-right">${fmtNum(r.incomeTax.taxableIncome)}</td>
        <td class="col-right">${fmtNum(r.incomeTax.baseTax)}</td>
        <td class="col-right">${fmtNum(r.incomeTax.reconstructionTax)}</td>
        <td class="col-right">${fmtNum(r.residentTax.total)}</td>
        <td class="col-right text-accent">${fmtNum(r.netIncome)}</td>
        <td class="col-right">${fmtPct(r.trueTakeHomeRate, 2)}</td>
        <td class="col-right">${r.taxFreeMonths.toFixed(1)}</td>
        <td class="col-right">${Math.round(r.taxFreeDays)}</td>
      </tr>`;
  });

  tbody.innerHTML = rows.join("");
}

function sampleIncomesForChart(incomes) {
  if (incomes.length <= MAX_CHART_POINTS) return incomes;
  const sampled = [];
  const stride = (incomes.length - 1) / (MAX_CHART_POINTS - 1);
  for (let i = 0; i < MAX_CHART_POINTS; i += 1) {
    sampled.push(incomes[Math.round(i * stride)]);
  }
  return sampled;
}

function renderCharts(incomes, activeAnnualIncome) {
  if (typeof window.Chart !== "function") return;
  const Chart = window.Chart;
  Chart.defaults.color = COLORS.tick;
  Chart.defaults.font.family = "'JetBrains Mono', 'Inter', 'Noto Sans JP', sans-serif";

  document.getElementById("chart-income-year").textContent = String(state.year);
  document.getElementById("chart-trend-income").textContent = fmtMan(activeAnnualIncome, 0);

  // 1. 年収別内訳グラフ（INCOME TABLE 表示範囲と連動）
  const sampleIncomes = sampleIncomesForChart(incomes);
  const results = sampleIncomes.map((inc) => calcTakeHome(getCalcParams(inc)));

  if (breakdownChart) breakdownChart.destroy();
  breakdownChart = new Chart(document.getElementById("chart-breakdown"), {
    type: "bar",
    data: {
      labels: sampleIncomes.map((v) => fmtManCompact(v)),
      datasets: [
        { label: "手取り", data: results.map((r) => Math.round(r.netIncome / 10000)), backgroundColor: COLORS.net, stack: "s" },
        { label: "所得税", data: results.map((r) => Math.round(r.incomeTax.total / 10000)), backgroundColor: COLORS.incomeTax, stack: "s" },
        { label: "住民税", data: results.map((r) => Math.round(r.residentTax.total / 10000)), backgroundColor: COLORS.residentTax, stack: "s" },
        { label: "社保(本人)", data: results.map((r) => Math.round(r.socialInsurance.employee.total / 10000)), backgroundColor: COLORS.siEE, stack: "s" },
        { label: "社保(事業主)", data: results.map((r) => Math.round(r.socialInsurance.employer.total / 10000)), backgroundColor: COLORS.siER, stack: "s" },
        {
          label: "真の控除率(%)",
          type: "line",
          data: results.map((r) => Number((r.trueDeductionRate * 100).toFixed(2))),
          borderColor: COLORS.rateLine,
          backgroundColor: COLORS.rateLine,
          yAxisID: "yRate",
          tension: 0.25,
          pointRadius: 2,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { grid: { color: COLORS.grid }, ticks: { maxRotation: 45, minRotation: 0 } },
        y: { stacked: true, grid: { color: COLORS.grid }, title: { display: true, text: "万円" } },
        yRate: { position: "right", min: 0, max: 60, grid: { drawOnChartArea: false }, title: { display: true, text: "真の控除率 (%)" } },
      },
    },
  });

  // 2. 同一年収の世代別推移（2015〜2029）
  const trendResults = SUPPORTED_YEARS.map((y) =>
    calcTakeHome({
      ...getCalcParams(activeAnnualIncome),
      year: y,
    })
  );

  if (trendChart) trendChart.destroy();
  trendChart = new Chart(document.getElementById("chart-year-trend"), {
    type: "bar",
    data: {
      labels: SUPPORTED_YEARS.map((y) => (getTaxRule(y).status === "projected" ? `${y}*` : `${y}`)),
      datasets: [
        { label: "手取り額(万円)", data: trendResults.map((r) => Math.round(r.netIncome / 1000) / 10), backgroundColor: COLORS.net, yAxisID: "yAmt" },
        {
          label: "真の控除率(%)",
          type: "line",
          data: trendResults.map((r) => Number((r.trueDeductionRate * 100).toFixed(2))),
          borderColor: COLORS.rateLine,
          backgroundColor: COLORS.rateLine,
          yAxisID: "yPct",
          tension: 0.2,
          pointRadius: 3,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { grid: { color: COLORS.grid } },
        yAmt: { grid: { color: COLORS.grid }, title: { display: true, text: "万円" } },
        yPct: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "真の控除率 (%)" } },
      },
    },
  });

  // 3. 社会保険料率の推移（2015〜2029）
  const rules = SUPPORTED_YEARS.map((y) => getTaxRule(y));
  if (siRateChart) siRateChart.destroy();
  siRateChart = new Chart(document.getElementById("chart-si-rates"), {
    type: "bar",
    data: {
      labels: SUPPORTED_YEARS.map((y) => (getTaxRule(y).status === "projected" ? `${y}*` : `${y}`)),
      datasets: [
        { label: "厚生年金", data: rules.map((r) => +(r.socialInsurance.pensionRate * 100).toFixed(2)), backgroundColor: COLORS.pension, stack: "r" },
        { label: "健康保険", data: rules.map((r) => +(r.socialInsurance.healthRate * 100).toFixed(2)), backgroundColor: COLORS.health, stack: "r" },
        { label: "介護保険", data: rules.map((r) => +(r.socialInsurance.nursingRate * 100).toFixed(2)), backgroundColor: COLORS.nursing, stack: "r" },
        { label: "雇用保険(労使計)", data: rules.map((r) => +((r.socialInsurance.employmentEmployeeRate + r.socialInsurance.employmentEmployerRate) * 100).toFixed(2)), backgroundColor: COLORS.emp, stack: "r" },
        { label: "拠出金+支援金", data: rules.map((r) => +((r.socialInsurance.childContributionRate + r.socialInsurance.childSupportRate) * 100).toFixed(2)), backgroundColor: COLORS.child, stack: "r" },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { grid: { color: COLORS.grid } },
        y: { stacked: true, grid: { color: COLORS.grid }, title: { display: true, text: "料率 (%)" } },
      },
    },
  });
}

function renderStaticHistory() {
  const tbody = document.getElementById("rate-history-tbody");
  tbody.innerHTML = SUPPORTED_YEARS.map((y) => {
    const r = getTaxRule(y);
    const si = r.socialInsurance;
    const totalRate =
      si.pensionRate +
      si.healthRate +
      si.nursingRate +
      si.employmentEmployeeRate +
      si.employmentEmployerRate +
      si.childContributionRate +
      si.childSupportRate;
    const badge =
      r.status === "projected"
        ? '<span class="badge badge--projected">予定</span>'
        : '<span class="badge">確定</span>';
    return `
      <tr${y === state.year ? ' class="row-highlight"' : ""}>
        <td class="col-left">${y}年（${escapeHtml(r.era)}）</td>
        <td class="col-center">${badge}</td>
        <td class="col-right">${fmtNum(si.pensionCapMonth)}</td>
        <td class="col-right">${fmtPct(si.pensionRate, 2)}</td>
        <td class="col-right">${fmtPct(si.healthRate, 2)}</td>
        <td class="col-right">${fmtPct(si.nursingRate, 2)}</td>
        <td class="col-right">${fmtPct(si.employmentEmployeeRate, 2)} / ${fmtPct(si.employmentEmployerRate, 2)}</td>
        <td class="col-right">${fmtPct(si.childContributionRate, 2)}</td>
        <td class="col-right">${si.childSupportRate > 0 ? fmtPct(si.childSupportRate, 2) : "—"}</td>
        <td class="col-right">${fmtPct(totalRate, 2)}</td>
        <td class="col-left cell-text">${escapeHtml(r.summary)}</td>
      </tr>`;
  }).join("");

  const clog = document.getElementById("changelog-tbody");
  clog.innerHTML = CHANGELOG.map(
    (c) => `
      <tr>
        <td class="col-left">${escapeHtml(c.date)}</td>
        <td class="col-left">${escapeHtml(c.item)}</td>
        <td class="col-left">${escapeHtml(c.target)}</td>
        <td class="col-left cell-text">${escapeHtml(c.content)}</td>
        <td class="col-left"><a class="cell-link" href="${escapeHtml(c.sourceUrl)}" target="_blank" rel="noopener noreferrer">出典 ↗</a></td>
      </tr>`
  ).join("");

  document.getElementById("sources-links").innerHTML =
    "主な出典: " +
    COMMON_SOURCES.map(
      (s) => `<a class="cell-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label)}</a>`
    ).join(" / ");
}

function renderAll() {
  const rule = getTaxRule(state.year);
  const current = calcTakeHome(getCalcParams());
  syncControls(current);
  renderYearMeta(rule);
  renderKpis(current);

  const { list: incomes, truncated } = getIncomesForStep();
  renderIncomeTable(incomes, current.annualIncome, truncated);

  document.getElementById("trace-target-label").textContent = `${fmtYen(current.annualIncome)}（${state.year}年）`;
  renderTraceGroups(document.getElementById("trace-container"), current.traceGroups, { openAll: state.traceOpenAll });

  const hi = (idx) => [{ index: idx, label: "適用中", badgeCls: "badge--person-a", rowCls: "" }];
  renderReferenceTables(document.getElementById("reference-container"), rule, {
    salaryDeduction: hi(current.matched.salaryDeduction),
    incomeBasicDeduction: hi(current.matched.incomeBasicDeduction),
    incomeTaxBracket: hi(current.matched.incomeTaxBracket),
    residentBasicDeduction: hi(current.matched.residentBasicDeduction),
    includeLifeTable: false,
  });

  renderCharts(incomes, current.annualIncome);
  renderStaticHistory();
}

function init() {
  const yearSelect = document.getElementById("year-select");
  yearSelect.innerHTML = SUPPORTED_YEARS.slice()
    .reverse()
    .map((y) => {
      const r = getTaxRule(y);
      return `<option value="${y}">${y}年（${r.era}）${r.status === "projected" ? " [予定]" : ""}</option>`;
    })
    .join("");

  applyHashPreset();

  yearSelect.addEventListener("change", (e) => {
    state.year = Number(e.target.value);
    renderAll();
  });

  document.querySelectorAll("[data-input-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = btn.dataset.inputMode;
      if (nextMode === state.salaryInputMode) return;
      if (nextMode === "monthly") {
        const cur = calcTakeHome(getCalcParams());
        state.monthlySalary = Math.round(cur.socialInsurance.monthlySalary);
        state.bonusPerPayment = Math.round(cur.socialInsurance.bonusPerPayment);
      } else {
        const bonusAnnual = state.bonusCount > 0 ? state.bonusPerPayment * state.bonusCount : 0;
        state.annualIncome = Math.round(state.monthlySalary * 12 + bonusAnnual);
        if (state.monthlySalary > 0) {
          state.bonusMonths = Math.round((bonusAnnual / state.monthlySalary) * 10) / 10;
        } else {
          state.bonusMonths = 0;
        }
      }
      state.salaryInputMode = nextMode;
      renderAll();
    });
  });

  document.getElementById("income-input").addEventListener("change", (e) => {
    state.annualIncome = Math.max(0, Math.round(parseNumberInput(e.target.value, 7000000)));
    renderAll();
  });

  document.getElementById("bonus-months").addEventListener("change", (e) => {
    state.bonusMonths = Math.max(0, Math.min(12, parseNumberInput(e.target.value, 4)));
    renderAll();
  });

  document.getElementById("bonus-count").addEventListener("change", (e) => {
    state.bonusCount = Number(e.target.value);
    renderAll();
  });

  document.getElementById("monthly-salary-input").addEventListener("change", (e) => {
    state.monthlySalary = Math.max(0, Math.round(parseNumberInput(e.target.value, 0)));
    renderAll();
  });

  document.getElementById("bonus-amount-input").addEventListener("change", (e) => {
    state.bonusPerPayment = Math.max(0, Math.round(parseNumberInput(e.target.value, 0)));
    renderAll();
  });

  document.getElementById("age-40-plus").addEventListener("change", (e) => {
    state.age40Plus = e.target.checked;
    renderAll();
  });

  document.getElementById("has-income-adj").addEventListener("change", (e) => {
    state.hasIncomeAdjustment = e.target.checked;
    renderAll();
  });

  document.querySelectorAll("[data-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.step = Number(btn.dataset.step);
      const def = DEFAULT_RANGES_MAN[state.step];
      if (def) {
        state.tableMinMan = def.min;
        state.tableMaxMan = def.max;
      }
      renderAll();
    });
  });

  document.getElementById("table-min-man").addEventListener("change", (e) => {
    const val = Math.max(0, Math.round(parseNumberInput(e.target.value, 0)));
    state.tableMinMan = val;
    if (state.tableMaxMan < val) state.tableMaxMan = val;
    renderAll();
  });

  document.getElementById("table-max-man").addEventListener("change", (e) => {
    const val = Math.max(0, Math.round(parseNumberInput(e.target.value, state.tableMinMan)));
    state.tableMaxMan = Math.max(state.tableMinMan, val);
    renderAll();
  });

  document.querySelectorAll("[data-colmode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.colMode = btn.dataset.colmode;
      renderAll();
    });
  });

  document.getElementById("income-tbody").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-income]");
    if (!tr) return;
    const picked = Number(tr.dataset.income);
    state.annualIncome = picked;
    if (state.salaryInputMode === "monthly") {
      const hasBonus = state.bonusCount > 0 && state.bonusMonths > 0;
      const m = picked / (12 + (hasBonus ? state.bonusMonths : 0));
      state.monthlySalary = Math.round(m);
      state.bonusPerPayment = hasBonus ? Math.round((m * state.bonusMonths) / state.bonusCount) : 0;
    }
    renderAll();
  });

  document.getElementById("btn-trace-expand").addEventListener("click", () => {
    state.traceOpenAll = true;
    document.querySelectorAll("#trace-container details").forEach((d) => {
      d.open = true;
    });
  });

  document.getElementById("btn-trace-collapse").addEventListener("click", () => {
    state.traceOpenAll = false;
    document.querySelectorAll("#trace-container details").forEach((d) => {
      d.open = false;
    });
  });

  document.addEventListener("focusin", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.dataset.comma !== "int") return;
    el.value = String(Math.round(parseNumberInput(el.value, 0)));
  });

  document.addEventListener("focusout", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.dataset.comma !== "int") return;
    el.value = fmtInputInt(parseNumberInput(el.value, 0));
  });

  renderAll();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
