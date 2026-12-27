import { COMMON_SOURCES, DEFAULT_YEAR, SUPPORTED_YEARS, getTaxRule } from "../lib/tax/rules.js";
import { calcFurusatoPerson } from "../lib/tax/engine.js";
import {
  decodeStateFromHash,
  encodeStateToHash,
  escapeHtml,
  fmtInputInt,
  fmtMan,
  fmtNum,
  fmtPct,
  fmtYen,
  parseNumberInput,
} from "../lib/tax/format.js";
import { renderReferenceTables, renderTraceGroups } from "../lib/tax/trace-ui.js";

const STORAGE_PREFIX = "sibw_furusato_v1_";
const MONTH_LABELS = [
  "1月", "2月", "3月", "4月", "5月", "6月",
  "7月", "8月", "9月", "10月", "11月", "12月",
  "業績ボーナス", "夏ボーナス", "冬ボーナス",
];

function createEmptyMonthlyRows() {
  return MONTH_LABELS.map((label) => ({ label, salary: 0, si: 0 }));
}

function createPersonState(grossSalary = 7000000) {
  return {
    salaryMode: "annual", // "annual" | "monthly"
    siMode: "auto", // "auto" | "manual"
    lifeMode: "paid", // "paid" | "direct"
    housingLoanMode: "amount", // "amount" | "balance"
    bonusMonths: 4,
    bonusCount: 2,
    age40Plus: true,
    hasIncomeAdjustment: false,
    grossSalary,
    socialInsuranceManual: 0,
    monthlyRows: createEmptyMonthlyRows(),
    realEstateIncome: 0,
    miscBusinessIncome: 0,
    miscOtherIncome: 0,
    otherGeneralIncome: 0,
    ideco: 0,
    lifeGeneralPaid: 0,
    lifeNursingPaid: 0,
    lifePensionPaid: 0,
    lifeItDirect: 0,
    lifeRtDirect: 0,
    earthquake: 0,
    otherDeduction: 0,
    otherRtDeduction: 0,
    casualtyLoss: 0,
    medical: 0,
    donationManual: 0,
    housingLoanDeduction: 0,
    housingLoanBalance: 0,
    housingLoanRate: 0.007,
    partyDonation: 0,
    publicInterestDonation: 0,
    flatTaxCut: 0,
    otherRtTaxCredit: 0,
    sepDividend: 0,
    sepCapitalGain: 0,
    sepCarryLoss: 0,
    foreignAdjustedIncome: 0,
    foreignTaxPaid: 0,
    withheldYearEnd: 0,
    withheldOther: 0,
    estimatedTaxPaid: 0,
  };
}

function createDefaultYearState() {
  return {
    personA: createPersonState(7000000),
    personB: createPersonState(7000000),
  };
}

function createZeroYearState() {
  return {
    personA: createPersonState(0),
    personB: createPersonState(0),
  };
}

function normalizePerson(raw, fallbackGross = 7000000) {
  const base = createPersonState(fallbackGross);
  if (!raw || typeof raw !== "object") return base;
  const merged = { ...base, ...raw };
  if (!Array.isArray(merged.monthlyRows) || merged.monthlyRows.length !== MONTH_LABELS.length) {
    merged.monthlyRows = createEmptyMonthlyRows();
  } else {
    merged.monthlyRows = MONTH_LABELS.map((label, idx) => ({
      label,
      salary: Number(merged.monthlyRows[idx]?.salary) || 0,
      si: Number(merged.monthlyRows[idx]?.si) || 0,
    }));
  }
  return merged;
}

function loadYearState(year) {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${year}`);
    if (!raw) return createDefaultYearState();
    const parsed = JSON.parse(raw);
    return {
      personA: normalizePerson(parsed.personA, 7000000),
      personB: normalizePerson(parsed.personB, 7000000),
    };
  } catch {
    return createDefaultYearState();
  }
}

function saveYearState() {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${currentYear}`, JSON.stringify(yearData));
  } catch {
    // ストレージ容量超過や無効環境では静かに無視
  }
}

let currentYear = DEFAULT_YEAR;
let yearData = createDefaultYearState();
let tracePersonMode = "a";
let toastTimer = null;

function showToast(msg) {
  const el = document.getElementById("status-toast");
  if (!el) return;
  el.textContent = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.textContent = "";
  }, 3500);
}

function buildEngineInput(personKey) {
  const p = personKey === "a" ? yearData.personA : yearData.personB;
  return {
    ...p,
    year: currentYear,
    donation: p.donationManual,
  };
}

function computeBoth() {
  const resA = calcFurusatoPerson(buildEngineInput("a"));
  const resB = calcFurusatoPerson(buildEngineInput("b"));
  return { resA, resB };
}

function renderYearMeta(rule) {
  const badge = document.getElementById("year-status-badge");
  const banner = document.getElementById("projected-banner");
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

  const hash = encodeStateToHash(
    {
      year: currentYear,
      income: yearData.personA.grossSalary,
      bonusMonths: yearData.personA.bonusMonths,
      bonusCount: yearData.personA.bonusCount,
      age40Plus: yearData.personA.age40Plus,
      hasIncomeAdjustment: yearData.personA.hasIncomeAdjustment,
    },
    "preset"
  );
  document.getElementById("link-to-take-home").href = `/take-home/${hash}`;
}

function renderSummaryCards(resA, resB) {
  const totalDonation = resA.donation + resB.donation;
  const totalLimit = resA.furusatoLimit + resB.furusatoLimit;
  const totalRemain = totalLimit - totalDonation;
  const totalEffect = resA.totalTaxEffect + resB.totalTaxEffect;
  const totalBurden = resA.actualSelfBurden + resB.actualSelfBurden;
  const totalOk = resA.isOk && resB.isOk;

  const cardHtml = (title, cls, r, isTotal = false) => {
    const okBadge = r.isOk
      ? '<span class="badge badge--ok">OK</span>'
      : '<span class="badge badge--ng">超過注意</span>';
    return `
      <div class="person-summary ${cls}">
        <div class="person-summary-head">
          <h3 class="person-summary-title">${escapeHtml(title)}</h3>
          ${okBadge}
        </div>
        <div class="summary-kv"><span class="summary-kv-label">ふるさと納税額</span><span class="summary-kv-val">${fmtYen(r.donation)}</span></div>
        <div class="summary-kv"><span class="summary-kv-label">上限額 &lt;目安&gt;</span><span class="summary-kv-val summary-kv-val--accent">${fmtYen(r.furusatoLimit)}</span></div>
        <div class="summary-kv"><span class="summary-kv-label">残り枠 &lt;目安&gt;</span><span class="summary-kv-val ${r.remainingLimit < 0 ? "summary-kv-val--ng" : ""}">${fmtYen(r.remainingLimit)}</span></div>
        <div class="summary-kv"><span class="summary-kv-label">減税効果額</span><span class="summary-kv-val">${fmtYen(r.totalTaxEffect)}</span></div>
        <div class="summary-kv"><span class="summary-kv-label">実質負担額</span><span class="summary-kv-val ${r.isOk ? "summary-kv-val--ok" : "summary-kv-val--ng"}">${fmtYen(r.actualSelfBurden)}</span></div>
        ${
          isTotal
            ? ""
            : `<div class="summary-kv"><span class="summary-kv-label">限界税率 / 特例係数</span><span class="summary-kv-val">${fmtPct(r.itBracketPre.rate, 0)} / ${fmtPct(r.coeff, 2)}</span></div>`
        }
      </div>`;
  };

  document.getElementById("summary-cards").innerHTML =
    cardHtml("本人（A）", "person-summary--a", resA) +
    cardHtml("配偶者（B）", "person-summary--b", resB) +
    cardHtml(
      "世帯合計",
      "person-summary--total",
      {
        donation: totalDonation,
        furusatoLimit: totalLimit,
        remainingLimit: totalRemain,
        totalTaxEffect: totalEffect,
        actualSelfBurden: totalBurden,
        isOk: totalOk,
      },
      true
    );
}

function renderModeControls() {
  const mk = (key, label, p) => `
    <div class="sheet-sub-box">
      <div class="mode-row">
        <strong>${escapeHtml(label)}</strong>
        <label class="field-inline">
          <span>給与・社保</span>
          <select class="select" data-p="${key}" data-f="salaryMode">
            <option value="annual"${p.salaryMode === "annual" ? " selected" : ""}>年間一括</option>
            <option value="monthly"${p.salaryMode === "monthly" ? " selected" : ""}>月別・賞与明細から合算</option>
          </select>
        </label>
        <label class="field-inline">
          <span>社保算出</span>
          <select class="select" data-p="${key}" data-f="siMode"${p.salaryMode === "monthly" ? " disabled" : ""}>
            <option value="auto"${p.siMode === "auto" ? " selected" : ""}>共通エンジン自動推計</option>
            <option value="manual"${p.siMode === "manual" ? " selected" : ""}>手入力</option>
          </select>
        </label>
        <label class="field-inline">
          <span>生命保険料</span>
          <select class="select" data-p="${key}" data-f="lifeMode">
            <option value="paid"${p.lifeMode === "paid" ? " selected" : ""}>支払額から自動換算</option>
            <option value="direct"${p.lifeMode === "direct" ? " selected" : ""}>控除額を直接入力</option>
          </select>
        </label>
        <label class="field-inline">
          <span>住宅ローン控除</span>
          <select class="select" data-p="${key}" data-f="housingLoanMode">
            <option value="amount"${p.housingLoanMode === "amount" ? " selected" : ""}>控除額を直接入力</option>
            <option value="balance"${p.housingLoanMode === "balance" ? " selected" : ""}>年末残高×控除率</option>
          </select>
        </label>
        <label class="check-label">
          <input type="checkbox" data-p="${key}" data-f="age40Plus"${p.age40Plus ? " checked" : ""}>
          <span>40歳以上</span>
        </label>
        <label class="check-label">
          <input type="checkbox" data-p="${key}" data-f="hasIncomeAdjustment"${p.hasIncomeAdjustment ? " checked" : ""}>
          <span>所得金額調整控除対象</span>
        </label>
      </div>
    </div>`;

  document.getElementById("mode-controls").innerHTML =
    mk("a", "本人（A）", yearData.personA) + mk("b", "配偶者（B）", yearData.personB);
}

const SIGNED_FIELDS = new Set([
  "realEstateIncome",
  "miscBusinessIncome",
  "miscOtherIncome",
  "otherGeneralIncome",
  "sepCapitalGain",
  "sepCarryLoss",
]);

function inputCell(personKey, field, value, disabled = false) {
  const inputMode = SIGNED_FIELDS.has(field) ? "text" : "numeric";
  return `<td class="sheet-input"><input class="num-input" type="text" inputmode="${inputMode}" data-comma="int" data-p="${personKey}" data-f="${field}" value="${fmtInputInt(value)}"${disabled ? " disabled" : ""}></td>`;
}

function calcCell(value, extraCls = "") {
  return `<td class="sheet-calc${extraCls ? " " + extraCls : ""}">${fmtNum(Math.round(Number(value) || 0))}</td>`;
}

function sectionRow(title) {
  return `<tr class="row-section"><td colspan="5">${escapeHtml(title)}</td></tr>`;
}

function renderMainSheet(resA, resB) {
  const pA = yearData.personA;
  const pB = yearData.personB;

  const rowInput = (label, field, guide = "", opt = {}) => {
    const valA = opt.getVal ? opt.getVal("a", pA, resA) : pA[field];
    const valB = opt.getVal ? opt.getVal("b", pB, resB) : pB[field];
    const disA = opt.disabledA ? opt.disabledA(pA) : false;
    const disB = opt.disabledB ? opt.disabledB(pB) : false;
    const total = opt.noSum ? "—" : fmtNum(Math.round((Number(valA) || 0) + (Number(valB) || 0)));
    return `<tr>
      <td class="sheet-label">${escapeHtml(label)}</td>
      ${disA ? calcCell(valA) : inputCell("a", field, valA)}
      ${disB ? calcCell(valB) : inputCell("b", field, valB)}
      <td class="sheet-calc">${total}</td>
      <td class="sheet-guide">${escapeHtml(guide)}</td>
    </tr>`;
  };

  const rowCalc = (label, a, b, guide = "", cls = "", noSum = false) => `
    <tr${cls ? ` class="${cls}"` : ""}>
      <td class="sheet-label">${escapeHtml(label)}</td>
      ${calcCell(a, cls === "row-subtotal" ? "text-accent" : "")}
      ${calcCell(b, cls === "row-subtotal" ? "text-accent" : "")}
      <td class="sheet-calc">${noSum ? "—" : fmtNum(Math.round((Number(a) || 0) + (Number(b) || 0)))}</td>
      <td class="sheet-guide">${escapeHtml(guide)}</td>
    </tr>`;

  const lifeRows = (pKeyA, pKeyB) => {
    const rows = [];
    if (pA.lifeMode === "paid" || pB.lifeMode === "paid") {
      rows.push(
        rowInput("新生命保険料（年間支払額）", "lifeGeneralPaid", "自動換算（上限: 所得税4万/住民税2.8万）", {
          disabledA: (p) => p.lifeMode !== "paid",
          disabledB: (p) => p.lifeMode !== "paid",
        }),
        rowInput("介護医療保険料（年間支払額）", "lifeNursingPaid", "自動換算（上限: 所得税4万/住民税2.8万）", {
          disabledA: (p) => p.lifeMode !== "paid",
          disabledB: (p) => p.lifeMode !== "paid",
        }),
        rowInput("新個人年金保険料（年間支払額）", "lifePensionPaid", "自動換算（上限: 所得税4万/住民税2.8万）", {
          disabledA: (p) => p.lifeMode !== "paid",
          disabledB: (p) => p.lifeMode !== "paid",
        })
      );
    }
    if (pA.lifeMode === "direct" || pB.lifeMode === "direct") {
      rows.push(
        rowInput("生命保険料控除（所得税・直接入力）", "lifeItDirect", "直接入力モード時（合計上限12万）", {
          disabledA: (p) => p.lifeMode !== "direct",
          disabledB: (p) => p.lifeMode !== "direct",
        }),
        rowInput("生命保険料控除（住民税・直接入力）", "lifeRtDirect", "直接入力モード時（合計上限7万）", {
          disabledA: (p) => p.lifeMode !== "direct",
          disabledB: (p) => p.lifeMode !== "direct",
        })
      );
    }
    rows.push(rowCalc("生命保険料控除 合計（所得税）", resA.lifeIt, resB.lifeIt, "自動計算結果"));
    return rows.join("");
  };

  const housingRow = () => {
    const out = [];
    if (pA.housingLoanMode === "balance" || pB.housingLoanMode === "balance") {
      out.push(
        rowInput("住宅ローン 年末残高", "housingLoanBalance", "控除率0.7%（既定）で自動計算", {
          disabledA: (p) => p.housingLoanMode !== "balance",
          disabledB: (p) => p.housingLoanMode !== "balance",
        })
      );
    }
    out.push(
      rowInput("住宅ローン控除額（所得税）", "housingLoanDeduction", "百円未満切捨。残高モード時は自動算出", {
        getVal: (k, p, r) => (p.housingLoanMode === "balance" ? r.housingLoanDeduction : p.housingLoanDeduction),
        disabledA: (p) => p.housingLoanMode === "balance",
        disabledB: (p) => p.housingLoanMode === "balance",
      })
    );
    return out.join("");
  };

  const html = [
    sectionRow("ふるさと納税 結果"),
    rowInput("ふるさと納税額", "donationManual", "今年のふるさと納税 予定額・合計額を入力"),
    rowCalc("上限額 <目安>", resA.furusatoLimit, resB.furusatoLimit, "ROUNDDOWN(特例限度額 ÷ 特例控除係数 + 2,000, -3)", "row-subtotal"),
    rowCalc("残り枠 <目安>", resA.remainingLimit, resB.remainingLimit, "上限額目安 - ふるさと納税額"),
    rowCalc("減税効果額（合計）", resA.totalTaxEffect, resB.totalTaxEffect, "所得税 + 住民税基本分 + 住民税特例分"),
    rowCalc("実質負担額", resA.actualSelfBurden, resB.actualSelfBurden, "2,000円以内なら OK"),

    sectionRow("所得税の部 — 収入・所得"),
    rowInput("給与収入（年間）", "grossSalary", "月別モード時は月別明細の合算値", {
      getVal: (k, p, r) => (p.salaryMode === "monthly" ? r.grossSalary : p.grossSalary),
      disabledA: (p) => p.salaryMode === "monthly",
      disabledB: (p) => p.salaryMode === "monthly",
    }),
    rowInput("不動産所得", "realEstateIncome", "青色申告特別控除後の金額"),
    rowCalc("給与所得", resA.salary.salaryIncome, resB.salary.salaryIncome, "給与収入 - 給与所得控除 - 所得金額調整控除"),
    rowInput("雑所得 — 業務", "miscBusinessIncome", "副業等（業務）"),
    rowInput("雑所得 — その他", "miscOtherIncome", "暗号資産・公的年金以外等"),
    rowCalc("雑所得 — 合計", resA.miscTotal, resB.miscTotal, "通算マイナスは 0円"),
    rowInput("その他所得（総合課税）", "otherGeneralIncome", "上記以外の総合課税所得"),
    rowCalc("総所得金額", resA.generalTotalIncome, resB.generalTotalIncome, "総合課税対象の所得計", "row-subtotal"),
    rowCalc("分離課税所得", resA.sepTaxableIncome, resB.sepTaxableIncome, "下部「分離課税の部」から算出"),
    rowCalc("合計所得金額", resA.totalIncome, resB.totalIncome, "基礎控除等の判定基準", "row-subtotal"),

    sectionRow("所得税の部 — 所得控除"),
    rowInput("社会保険料控除", "socialInsuranceManual", "自動推計・月別合算・手入力を上部で切替", {
      getVal: (k, p, r) => (p.salaryMode === "annual" && p.siMode === "manual" ? p.socialInsuranceManual : r.socialInsurancePaid),
      disabledA: (p) => !(p.salaryMode === "annual" && p.siMode === "manual"),
      disabledB: (p) => !(p.salaryMode === "annual" && p.siMode === "manual"),
    }),
    rowInput("小規模企業共済等掛金（iDeCo）", "ideco", "iDeCo・小規模企業共済の年間掛金"),
    lifeRows(),
    rowInput("地震保険料控除", "earthquake", "所得税控除額（住民税は1/2・上限2.5万で自動計算）"),
    rowCalc("基礎控除（所得税）", resA.itBasicDeduction, resB.itBasicDeduction, `${currentYear}年 基礎控除テーブルから自動算出`),
    rowInput("その他所得控除（所得税）", "otherDeduction", "配偶者特別控除・扶養控除など"),
    rowInput("雑損控除", "casualtyLoss", ""),
    rowInput("医療費控除", "medical", "10万円超等の控除額"),
    rowCalc("寄附金控除（ふるさと納税）", resA.donationDeduction, resB.donationDeduction, "max(0, 寄付額 - 2,000円)"),
    rowCalc("所得控除 合計", resA.itDeductionTotal, resB.itDeductionTotal, "", "row-subtotal"),

    sectionRow("所得税の部 — 課税所得・税額・税額控除"),
    rowCalc("課税所得金額（総合課税）", resA.itTaxable, resB.itTaxable, "千円未満切り捨て"),
    rowCalc("課税所得金額（分離課税）", resA.sepTaxableIncome, resB.sepTaxableIncome, ""),
    rowCalc("算出所得税額（総合課税）", resA.itBracket.tax, resB.itBracket.tax, "超過累進速算表より算出"),
    rowCalc("所得税額（分離課税・15%）", resA.sepItTax, resB.sepItTax, ""),
    rowCalc("所得税額 合計", resA.itBaseTax, resB.itBaseTax, "百円未満切り捨て"),
    housingRow(),
    rowCalc("政党等・公益社団法人寄附金特別控除", resA.donationSpecialCredit, resB.donationSpecialCredit, "下部「寄附金特別控除」の入力値より算出"),
    rowInput("定額減税", "flatTaxCut", "該当年のみ入力"),
    rowCalc("復興特別所得税（2.1%）", resA.reconstructionTax, resB.reconstructionTax, "差引所得税 × 2.1%"),
    rowCalc("外国税額控除", resA.foreignTaxCredit, resB.foreignTaxCredit, "下部「外国税額控除」から限度額自動算出"),
    rowCalc("所得税 納税額", resA.finalIncomeTax, resB.finalIncomeTax, "百円未満切り捨て", "row-subtotal"),

    sectionRow("住民税の部（東京23区標準前提）"),
    rowCalc("生命保険料控除（住民税）", resA.lifeRt, resB.lifeRt, ""),
    rowCalc("地震保険料控除（住民税）", resA.earthquakeRt, resB.earthquakeRt, "支払控除額 × 1/2（上限25,000円）"),
    rowCalc("基礎控除（住民税）", resA.rtBasicDeduction, resB.rtBasicDeduction, `${currentYear}年 住民税基礎控除`),
    rowInput("その他所得控除（住民税）", "otherRtDeduction", "配偶者・扶養控除など（住民税用）"),
    rowCalc("住民税 所得控除合計", resA.rtDeductionTotal, resB.rtDeductionTotal, ""),
    rowCalc("課税標準額", resA.rtTaxable, resB.rtTaxable, "千円未満切り捨て"),
    rowCalc("住宅ローン控除（住民税繰越分）", resA.housingLoanRtCredit, resB.housingLoanRtCredit, "所得税から引ききれない残額（原則上限97,500円）"),
    rowCalc("調整控除", -resA.adjustmentDeduction, -resB.adjustmentDeduction, "人的控除差5万円ベース（2,500万超は0円）"),
    rowCalc("ふるさと納税（基本分 10%）", -resA.furuBasicCredit, -resB.furuBasicCredit, ""),
    rowCalc("ふるさと納税（特例分）", -resA.furuSpecialCredit, -resB.furuSpecialCredit, "上限＝調整控除後所得割 × 20%"),
    rowInput("その他住民税 税額控除", "otherRtTaxCredit", "配当控除・外国税額控除等（正の値で入力）"),
    rowCalc("区民税 所得割額（6%）", resA.muniIncomeLevy, resB.muniIncomeLevy, "100円未満切り捨て"),
    rowCalc("都民税 所得割額（4%）", resA.prefIncomeLevy, resB.prefIncomeLevy, "100円未満切り捨て"),
    rowCalc("均等割＋森林環境税", resA.perCapita + resA.forestTax, resB.perCapita + resB.forestTax, "2024年〜 均等割4,000円＋森林環境税1,000円"),
    rowCalc("住民税 年税額", resA.residentTaxTotal, resB.residentTaxTotal, "", "row-subtotal"),
    rowCalc("住民税 月額換算", resA.residentTaxMonthly, resB.residentTaxMonthly, "年税額 ÷ 12"),
    rowCalc("住民税 軽減額（年間 / ふるさと納税効果）", resA.residentSavingAnnual, resB.residentSavingAnnual, "寄付前後の住民税年税額差"),

    sectionRow("分離課税・外国税額控除・その他寄附"),
    rowInput("上場株式等の配当（申告分）", "sepDividend", "分離課税を選択した配当"),
    rowInput("株式等の譲渡損益", "sepCapitalGain", "損失はマイナスで入力"),
    rowInput("前年以前からの譲渡損失繰越", "sepCarryLoss", "マイナス（または正の控除額）で入力"),
    rowInput("調整国外所得（外国税額控除用）", "foreignAdjustedIncome", "外国税額控除の分子"),
    rowInput("支払外国税額（0の場合は限度額を適用）", "foreignTaxPaid", "実際の外国所得税額"),
    rowInput("政党等寄附金等（30%税額控除）", "partyDonation", "ふるさと納税以外"),
    rowInput("公益社団法人等寄附金（40%税額控除）", "publicInterestDonation", "ふるさと納税以外"),

    sectionRow("還付金額計算"),
    rowInput("源泉徴収額（年末調整）", "withheldYearEnd", "源泉徴収票の源泉徴収税額"),
    rowInput("源泉徴収額（その他・特定口座等）", "withheldOther", "証券口座等の所得税源泉徴収額"),
    rowInput("予定納税額", "estimatedTaxPaid", ""),
    rowCalc("追加納税額（マイナスは還付）", resA.additionalPayment, resB.additionalPayment, "確定所得税額 - 源泉徴収額 - 予定納税額", "row-subtotal"),
  ];

  document.getElementById("main-sheet-tbody").innerHTML = html.join("");
}

function renderMonthlyTables() {
  const build = (key, title, p) => `
    <div class="spacer-top">
      <strong>${escapeHtml(title)}</strong>
      <span class="inline-note">（現在のモード: ${p.salaryMode === "monthly" ? "月別合算 ON" : "年間一括"}）</span>
      <div class="table-wrap spacer-top">
        <table class="monthly-table">
          <thead>
            <tr>
              <th class="col-left">支給月 / 賞与</th>
              <th class="col-right">額面収入(円)</th>
              <th class="col-right">社会保険料(円)</th>
            </tr>
          </thead>
          <tbody>
            ${p.monthlyRows
              .map(
                (r, idx) => `
              <tr>
                <td class="col-left">${escapeHtml(r.label)}</td>
                <td class="col-right"><input class="num-input" type="text" inputmode="numeric" data-comma="int" data-m-p="${key}" data-m-i="${idx}" data-m-k="salary" value="${fmtInputInt(r.salary)}"></td>
                <td class="col-right"><input class="num-input" type="text" inputmode="numeric" data-comma="int" data-m-p="${key}" data-m-i="${idx}" data-m-k="si" value="${fmtInputInt(r.si)}"></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>`;

  document.getElementById("monthly-container").innerHTML =
    `<div class="split-grid">${build("a", "本人（A）明細", yearData.personA)}${build("b", "配偶者（B）明細", yearData.personB)}</div>`;
}

function renderTraceAndRef(rule, resA, resB) {
  document.querySelectorAll("[data-trace-person]").forEach((btn) => {
    btn.classList.toggle("btn--active", btn.dataset.tracePerson === tracePersonMode);
  });

  const traceEl = document.getElementById("trace-container");
  if (tracePersonMode === "a") {
    renderTraceGroups(traceEl, resA.traceGroups, { openAll: true });
  } else if (tracePersonMode === "b") {
    renderTraceGroups(traceEl, resB.traceGroups, { openAll: true });
  } else {
    traceEl.innerHTML = `
      <div class="split-grid">
        <div><h4 class="ref-title">本人（A）</h4><div id="trace-both-a"></div></div>
        <div><h4 class="ref-title">配偶者（B）</h4><div id="trace-both-b"></div></div>
      </div>`;
    renderTraceGroups(document.getElementById("trace-both-a"), resA.traceGroups, { openAll: false });
    renderTraceGroups(document.getElementById("trace-both-b"), resB.traceGroups, { openAll: false });
  }

  const hiBoth = (field) => [
    { index: resA.matched[field], label: "本人", badgeCls: "badge--person-a", rowCls: "" },
    { index: resB.matched[field], label: "配偶者", badgeCls: "badge--person-b", rowCls: "row-highlight--b" },
  ];

  renderReferenceTables(document.getElementById("reference-container"), rule, {
    salaryDeduction: hiBoth("salaryDeduction"),
    incomeBasicDeduction: hiBoth("incomeBasicDeduction"),
    incomeTaxBracket: [
      { index: resA.matched.incomeTaxBracketPre, label: "本人(上限算定)", badgeCls: "badge--person-a", rowCls: "" },
      { index: resB.matched.incomeTaxBracketPre, label: "配偶者(上限算定)", badgeCls: "badge--person-b", rowCls: "row-highlight--b" },
    ],
    residentBasicDeduction: hiBoth("residentBasicDeduction"),
    includeLifeTable: true,
  });
}

function renderAll({ rebuildMonthly = false } = {}) {
  const rule = getTaxRule(currentYear);
  renderYearMeta(rule);
  const { resA, resB } = computeBoth();
  renderSummaryCards(resA, resB);
  renderModeControls();
  renderMainSheet(resA, resB);
  if (rebuildMonthly) renderMonthlyTables();
  renderTraceAndRef(rule, resA, resB);
  saveYearState();
}

function applyInitialHash() {
  const fullState = decodeStateFromHash(window.location.hash, "state");
  if (fullState && typeof fullState === "object") {
    if (SUPPORTED_YEARS.includes(Number(fullState.year))) {
      currentYear = Number(fullState.year);
    }
    yearData = {
      personA: normalizePerson(fullState.personA, 7000000),
      personB: normalizePerson(fullState.personB, 7000000),
    };
    showToast("共有URLからデータを復元しました。");
    return;
  }

  yearData = loadYearState(currentYear);

  const preset = decodeStateFromHash(window.location.hash, "preset");
  if (preset && typeof preset === "object") {
    if (SUPPORTED_YEARS.includes(Number(preset.year))) {
      currentYear = Number(preset.year);
      yearData = loadYearState(currentYear);
    }
    if (Number.isFinite(Number(preset.income)) && Number(preset.income) >= 0) {
      yearData.personA.salaryMode = "annual";
      yearData.personA.grossSalary = Math.round(Number(preset.income));
    }
    if (Number.isFinite(Number(preset.bonusMonths))) yearData.personA.bonusMonths = Number(preset.bonusMonths);
    if ([0, 1, 2, 3, 4].includes(Number(preset.bonusCount))) yearData.personA.bonusCount = Number(preset.bonusCount);
    if (typeof preset.age40Plus === "boolean") yearData.personA.age40Plus = preset.age40Plus;
    if (typeof preset.hasIncomeAdjustment === "boolean") {
      yearData.personA.hasIncomeAdjustment = preset.hasIncomeAdjustment;
    }
    showToast(`手取り年収計算から本人条件（${fmtMan(yearData.personA.grossSalary, 0)}）を引き継ぎました。`);
  }
}

function bindEvents() {
  const yearSelect = document.getElementById("year-select");
  yearSelect.addEventListener("change", (e) => {
    currentYear = Number(e.target.value);
    yearData = loadYearState(currentYear);
    renderAll({ rebuildMonthly: true });
    showToast(`${currentYear}年のデータを読み込みました。`);
  });

  // モード切替
  document.getElementById("mode-controls").addEventListener("change", (e) => {
    const el = e.target;
    const pKey = el.dataset.p;
    const field = el.dataset.f;
    if (!pKey || !field) return;
    const target = pKey === "a" ? yearData.personA : yearData.personB;
    target[field] = el.type === "checkbox" ? el.checked : el.value;
    if (field === "salaryMode" && el.value === "monthly") {
      document.getElementById("monthly-details").open = true;
    }
    renderAll({ rebuildMonthly: field === "salaryMode" });
  });

  // メインシート入力
  document.getElementById("main-sheet-tbody").addEventListener("change", (e) => {
    const el = e.target;
    const pKey = el.dataset.p;
    const field = el.dataset.f;
    if (!pKey || !field) return;
    const target = pKey === "a" ? yearData.personA : yearData.personB;
    target[field] = parseNumberInput(el.value, 0);
    renderAll();
  });

  // 月別明細入力
  document.getElementById("monthly-container").addEventListener("change", (e) => {
    const el = e.target;
    const pKey = el.dataset.mP;
    const idx = Number(el.dataset.mI);
    const key = el.dataset.mK;
    if (!pKey || !key || Number.isNaN(idx)) return;
    const target = pKey === "a" ? yearData.personA : yearData.personB;
    if (!target.monthlyRows[idx]) return;
    target.monthlyRows[idx][key] = Math.max(0, Math.round(parseNumberInput(el.value, 0)));
    renderAll();
  });

  // トレース対象切替
  document.querySelectorAll("[data-trace-person]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tracePersonMode = btn.dataset.tracePerson;
      const rule = getTaxRule(currentYear);
      const { resA, resB } = computeBoth();
      renderTraceAndRef(rule, resA, resB);
    });
  });

  // 共有URLコピー
  document.getElementById("btn-copy-url").addEventListener("click", async () => {
    const payload = { year: currentYear, ...yearData };
    const hash = encodeStateToHash(payload, "state");
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, "", hash);
    try {
      await navigator.clipboard.writeText(url);
      showToast("共有URL（#state=...）をクリップボードにコピーしました。");
    } catch {
      showToast("アドレスバーのURLを更新しました（コピーして共有してください）。");
    }
  });

  // JSON エクスポート
  document.getElementById("btn-export-json").addEventListener("click", () => {
    const payload = { version: 1, exportedAt: new Date().toISOString(), year: currentYear, ...yearData };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `furusato-${currentYear}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`furusato-${currentYear}.json を書き出しました。`);
  });

  // JSON インポート
  const fileInput = document.getElementById("import-file-input");
  document.getElementById("btn-import-json").addEventListener("click", () => {
    fileInput.value = "";
    fileInput.click();
  });
  fileInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (SUPPORTED_YEARS.includes(Number(parsed.year))) {
        currentYear = Number(parsed.year);
        document.getElementById("year-select").value = String(currentYear);
      }
      yearData = {
        personA: normalizePerson(parsed.personA, 0),
        personB: normalizePerson(parsed.personB, 0),
      };
      renderAll({ rebuildMonthly: true });
      showToast("JSONデータを読み込みました。");
    } catch {
      showToast("JSONファイルの読み込みに失敗しました。形式をご確認ください。");
    }
  });

  // 初期値 / 0リセット
  document.getElementById("btn-reset-sample").addEventListener("click", () => {
    yearData = createDefaultYearState();
    renderAll({ rebuildMonthly: true });
    showToast("初期値（本人・配偶者とも700万円）に戻しました。");
  });

  document.getElementById("btn-reset-zero").addEventListener("click", () => {
    yearData = createZeroYearState();
    renderAll({ rebuildMonthly: true });
    showToast("すべての入力値を 0 にリセットしました。");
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

  applyInitialHash();
  yearSelect.value = String(currentYear);

  document.getElementById("sources-links").innerHTML =
    "主な出典: " +
    COMMON_SOURCES.map(
      (s) => `<a class="cell-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label)}</a>`
    ).join(" / ");

  bindEvents();
  renderAll({ rebuildMonthly: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
