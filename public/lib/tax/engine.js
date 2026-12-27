/**
 * 税制・社会保険料 共通計算エンジン（検証用トレース出力付き）
 *
 * ビルド不要のネイティブ ES Module。ブラウザ・Node.js 両対応（DOM 非依存）。
 * すべての主要計算関数は result とともに、計算式・実数値代入式・該当区分インデックスを含む
 * trace 配列と matched オブジェクトを返します。
 */

import { getTaxRule } from "./rules.js";
import { fmtDateYmd, fmtNum, fmtPct, fmtYen } from "./format.js";

export function floorTo(value, unit = 1) {
  const u = unit || 1;
  return Math.floor(Number(value) / u) * u;
}

export function ceilTo(value, unit = 1) {
  const u = unit || 1;
  return Math.ceil(Number(value) / u) * u;
}

export function roundTo(value, unit = 1) {
  const u = unit || 1;
  return Math.round(Number(value) / u) * u;
}

function makeStep(label, formula, detail, result, note = "") {
  return { label, formula, detail, result, note };
}

function findBracketIndex(value, brackets) {
  const idx = brackets.findIndex((b) => value >= b.min && value <= b.max);
  return idx >= 0 ? idx : brackets.length - 1;
}

/**
 * 給与所得控除・所得金額調整控除・給与所得を計算
 */
export function calcSalaryDeduction(grossSalary, rule, options = {}) {
  const gross = Math.max(0, Math.round(Number(grossSalary) || 0));
  const hasIncomeAdjustment = Boolean(options.hasIncomeAdjustment);
  const { roundingStep, roundingThreshold, brackets } = rule.salaryDeduction;

  const shouldRound = gross < roundingThreshold;
  const roundedSalary = shouldRound ? floorTo(gross, roundingStep) : gross;
  const bracketIndex = findBracketIndex(roundedSalary, brackets);
  const bracket = brackets[bracketIndex];

  const rawDeduction = Math.ceil(roundedSalary * bracket.rate + bracket.fixed);
  const salaryDeduction = Math.min(gross, Math.max(0, rawDeduction));

  const adjRule = rule.incomeAdjustmentDeduction;
  let adjustmentDeduction = 0;
  let adjDetail = "対象外";
  let adjNote = "";

  if (!adjRule.enabled) {
    adjDetail = `${rule.year}年は制度導入前（2020年以降適用）`;
  } else if (!hasIncomeAdjustment) {
    adjDetail = "対象条件（子ども・特別障害者等）OFF のため 0円";
  } else if (gross <= adjRule.threshold) {
    adjDetail = `給与収入 ${fmtYen(gross)} ≤ ${fmtYen(adjRule.threshold)} のため 0円`;
  } else {
    const capped = Math.min(gross, adjRule.capIncome);
    adjustmentDeduction = Math.min(
      adjRule.maxDeduction,
      Math.ceil((capped - adjRule.threshold) * adjRule.rate)
    );
    adjDetail = `(min(${fmtYen(gross)}, ${fmtYen(adjRule.capIncome)}) - ${fmtYen(adjRule.threshold)}) × ${fmtPct(adjRule.rate, 0)}`;
    adjNote = gross > adjRule.capIncome ? "上限150,000円適用" : "";
  }

  const salaryIncome = Math.max(0, gross - salaryDeduction - adjustmentDeduction);

  const trace = [
    makeStep(
      "給与収入（端数処理後）",
      `660万円未満は ${fmtNum(roundingStep)}円未満切捨`,
      shouldRound
        ? `ROUNDDOWN(${fmtNum(gross)} ÷ ${fmtNum(roundingStep)}) × ${fmtNum(roundingStep)}`
        : `${fmtYen(gross)}（660万円以上のため端数処理なし）`,
      fmtYen(roundedSalary)
    ),
    makeStep(
      "給与所得控除",
      bracket.formulaLabel,
      bracket.rate > 0
        ? `CEIL(${fmtNum(roundedSalary)} × ${fmtPct(bracket.rate, 0)} ${bracket.fixed >= 0 ? "+" : "-"} ${fmtNum(Math.abs(bracket.fixed))})`
        : `一律 ${fmtYen(bracket.fixed)}${rawDeduction > gross ? `（収入上限 ${fmtYen(gross)}）` : ""}`,
      fmtYen(salaryDeduction),
      `該当区分: ${bracket.label}`
    ),
    makeStep(
      "所得金額調整控除",
      adjRule.enabled
        ? "(min(給与収入, 1,000万円) - 850万円) × 10%"
        : "制度なし（2020年〜）",
      adjDetail,
      fmtYen(adjustmentDeduction),
      adjNote
    ),
    makeStep(
      "給与所得",
      "max(0, 給与収入 - 給与所得控除 - 所得金額調整控除)",
      `${fmtNum(gross)} - ${fmtNum(salaryDeduction)} - ${fmtNum(adjustmentDeduction)}`,
      fmtYen(salaryIncome)
    ),
  ];

  return {
    grossSalary: gross,
    roundedSalary,
    salaryDeduction,
    adjustmentDeduction,
    salaryIncome,
    bracketIndex,
    bracket,
    trace,
  };
}

/**
 * 社会保険料（本人負担・事業主負担）を上限キャップ付き比例計算で算出
 */
export function calcSocialInsurance(params, rule) {
  const bonusCount = Math.max(0, Math.round(Number(params.bonusCount ?? 2)));
  const age40Plus = params.age40Plus !== false;
  const si = rule.socialInsurance;
  const isMonthlyInput = params.salaryInputMode === "monthly";

  let annualIncome;
  let monthlySalary;
  let bonusPerPayment;
  let bonusAnnual;
  let hasBonus;
  let bonusMonths;

  if (isMonthlyInput) {
    monthlySalary = Math.max(0, Number(params.monthlySalary) || 0);
    const rawBonusEach = Math.max(0, Number(params.bonusPerPayment) || 0);
    hasBonus = bonusCount > 0 && rawBonusEach > 0;
    bonusPerPayment = hasBonus ? rawBonusEach : 0;
    bonusAnnual = bonusPerPayment * (hasBonus ? bonusCount : 0);
    annualIncome = Math.round(monthlySalary * 12 + bonusAnnual);
    bonusMonths = monthlySalary > 0 ? bonusAnnual / monthlySalary : 0;
  } else {
    annualIncome = Math.max(0, Math.round(Number(params.annualIncome) || 0));
    bonusMonths = Math.max(0, Number(params.bonusMonths ?? 4));
    hasBonus = bonusCount > 0 && bonusMonths > 0;
    monthlySalary = annualIncome / (12 + (hasBonus ? bonusMonths : 0));
    bonusPerPayment = hasBonus ? (monthlySalary * bonusMonths) / bonusCount : 0;
    bonusAnnual = bonusPerPayment * (hasBonus ? bonusCount : 0);
  }

  // 健康保険・介護保険・子ども子育て支援金の算定基礎
  const healthMonthBase = Math.min(monthlySalary, si.healthCapMonth);
  const healthBonusAnnualBase = Math.min(bonusAnnual, si.healthCapBonusAnnual);
  const healthBaseAnnual = healthMonthBase * 12 + healthBonusAnnualBase;
  const healthMonthCapped = monthlySalary > si.healthCapMonth;
  const healthBonusCapped = bonusAnnual > si.healthCapBonusAnnual;

  // 厚生年金の算定基礎
  const pensionMonthBase = Math.min(monthlySalary, si.pensionCapMonth);
  const pensionBonusEachBase = hasBonus ? Math.min(bonusPerPayment, si.pensionCapBonusPerPayment) : 0;
  const pensionBonusAnnualBase = pensionBonusEachBase * (hasBonus ? bonusCount : 0);
  const pensionBaseAnnual = pensionMonthBase * 12 + pensionBonusAnnualBase;
  const pensionMonthCapped = monthlySalary > si.pensionCapMonth;
  const pensionBonusCapped = hasBonus && bonusPerPayment > si.pensionCapBonusPerPayment;

  // 労使折半の計算（本人＝事業主）
  const healthEE = Math.round((healthBaseAnnual * si.healthRate) / 2);
  const healthER = healthEE;

  const pensionEE = Math.round((pensionBaseAnnual * si.pensionRate) / 2);
  const pensionER = pensionEE;

  const nursingEE = age40Plus ? Math.round((healthBaseAnnual * si.nursingRate) / 2) : 0;
  const nursingER = nursingEE;

  const childSupportEE = Math.round((healthBaseAnnual * si.childSupportRate) / 2);
  const childSupportER = childSupportEE;

  // 雇用保険（上限なし・労使別料率）
  const employmentEE = Math.round(annualIncome * si.employmentEmployeeRate);
  const employmentER = Math.round(annualIncome * si.employmentEmployerRate);

  // 子ども・子育て拠出金（事業主のみ・厚生年金算定基礎）
  const childContributionER = Math.round(pensionBaseAnnual * si.childContributionRate);

  const employeeTotal = healthEE + pensionEE + nursingEE + childSupportEE + employmentEE;
  const employerTotal = healthER + pensionER + nursingER + childSupportER + employmentER + childContributionER;
  const grandTotal = employeeTotal + employerTotal;

  const trace = [
    makeStep(
      isMonthlyInput ? "月給・賞与の合算（直接入力）" : "月給・賞与の按分",
      isMonthlyInput
        ? hasBonus
          ? `年収 = 月給 × 12 + 賞与(1回) × ${bonusCount}回`
          : "年収 = 月給 × 12（賞与なし）"
        : hasBonus
          ? `月給 = 年収 ÷ (12 + 賞与${bonusMonths}ヶ月)`
          : "月給 = 年収 ÷ 12（賞与なし）",
      hasBonus
        ? `月給 ${fmtYen(monthlySalary)} × 12 + 賞与 ${fmtYen(bonusPerPayment)} × ${bonusCount}回`
        : `月給 ${fmtYen(monthlySalary)} × 12`,
      fmtYen(annualIncome)
    ),
    makeStep(
      "健康保険料（本人負担）",
      `算定基礎年額 × ${fmtPct(si.healthRate, 2)} ÷ 2`,
      `(${fmtNum(Math.round(healthMonthBase))}×12 + ${fmtNum(Math.round(healthBonusAnnualBase))}) × ${fmtPct(si.healthRate, 2)} ÷ 2`,
      fmtYen(healthEE),
      healthMonthCapped || healthBonusCapped
        ? `上限適用（月${fmtYen(si.healthCapMonth)}/賞与年${fmtYen(si.healthCapBonusAnnual)}）`
        : "上限内"
    ),
    makeStep(
      "厚生年金保険料（本人負担）",
      `算定基礎年額 × ${fmtPct(si.pensionRate, 2)} ÷ 2`,
      `(${fmtNum(Math.round(pensionMonthBase))}×12 + ${fmtNum(Math.round(pensionBonusEachBase))}×${hasBonus ? bonusCount : 0}) × ${fmtPct(si.pensionRate, 2)} ÷ 2`,
      fmtYen(pensionEE),
      pensionMonthCapped || pensionBonusCapped
        ? `上限適用（月${fmtYen(si.pensionCapMonth)}/賞与1回${fmtYen(si.pensionCapBonusPerPayment)}）`
        : "上限内"
    ),
    makeStep(
      "介護保険料（本人負担）",
      age40Plus ? `健保算定基礎 × ${fmtPct(si.nursingRate, 2)} ÷ 2（40歳以上）` : "40歳未満のため対象外",
      age40Plus ? `${fmtNum(Math.round(healthBaseAnnual))} × ${fmtPct(si.nursingRate, 2)} ÷ 2` : "0円",
      fmtYen(nursingEE)
    ),
    makeStep(
      "雇用保険料（本人負担）",
      `額面年収 × ${fmtPct(si.employmentEmployeeRate, 2)}`,
      `${fmtNum(annualIncome)} × ${fmtPct(si.employmentEmployeeRate, 2)}`,
      fmtYen(employmentEE)
    ),
    makeStep(
      "子ども・子育て支援金（本人負担）",
      si.childSupportRate > 0 ? `健保算定基礎 × ${fmtPct(si.childSupportRate, 2)} ÷ 2（2026年新設）` : "制度導入前（2026年〜）",
      si.childSupportRate > 0 ? `${fmtNum(Math.round(healthBaseAnnual))} × ${fmtPct(si.childSupportRate, 2)} ÷ 2` : "0円",
      fmtYen(childSupportEE)
    ),
    makeStep(
      "社会保険料 合計（本人負担）",
      "健保 + 厚生年金 + 介護 + 雇用 + 子育て支援金",
      `${fmtNum(healthEE)} + ${fmtNum(pensionEE)} + ${fmtNum(nursingEE)} + ${fmtNum(employmentEE)} + ${fmtNum(childSupportEE)}`,
      fmtYen(employeeTotal)
    ),
    makeStep(
      "事業主負担（参考：真の年収用）",
      `労使折半4項目 + 雇用(${fmtPct(si.employmentEmployerRate, 2)}) + 子育て拠出金(${fmtPct(si.childContributionRate, 2)})`,
      `折半計 ${fmtNum(healthER + pensionER + nursingER + childSupportER)} + 雇用 ${fmtNum(employmentER)} + 拠出金 ${fmtNum(childContributionER)}`,
      fmtYen(employerTotal)
    ),
  ];

  return {
    monthlySalary,
    bonusPerPayment,
    bonusAnnual,
    bonusMonths: hasBonus ? bonusMonths : 0,
    bonusCount: hasBonus ? bonusCount : 0,
    healthBaseAnnual,
    pensionBaseAnnual,
    employee: {
      health: healthEE,
      pension: pensionEE,
      nursing: nursingEE,
      childSupport: childSupportEE,
      employment: employmentEE,
      total: employeeTotal,
    },
    employer: {
      health: healthER,
      pension: pensionER,
      nursing: nursingER,
      childSupport: childSupportER,
      employment: employmentER,
      childContribution: childContributionER,
      total: employerTotal,
    },
    total: grandTotal,
    trace,
  };
}

/**
 * 基礎控除テーブルから該当区分・控除額を取得
 */
export function calcBasicDeduction(totalIncome, brackets) {
  const income = Math.max(0, Math.round(Number(totalIncome) || 0));
  const index = findBracketIndex(income, brackets);
  const bracket = brackets[index];
  return {
    index,
    amount: bracket.amount,
    base: bracket.base ?? bracket.amount,
    special: bracket.special ?? 0,
    bracket,
  };
}

/**
 * 所得税（総合課税分）を超過累進速算表から算出
 */
export function calcIncomeTaxBracket(taxableIncome, rule) {
  const taxable = Math.max(0, floorTo(Number(taxableIncome) || 0, 1000));
  const brackets = rule.incomeTax.brackets;
  const index = findBracketIndex(taxable, brackets);
  const bracket = brackets[index];
  const tax = Math.max(0, Math.floor(taxable * bracket.rate - bracket.deduction));
  return {
    index,
    taxableIncome: taxable,
    rate: bracket.rate,
    deduction: bracket.deduction,
    tax,
    bracket,
    detail:
      taxable > 0
        ? `${fmtNum(taxable)} × ${fmtPct(bracket.rate, 0)} - ${fmtNum(bracket.deduction)}`
        : "課税所得が 0円のため 0円",
  };
}

/**
 * 生命保険料控除（新制度）の支払額 → 所得税/住民税控除額換算
 */
export function calcLifeInsuranceDeduction(paid, rule) {
  const li = rule.lifeInsurance;
  const items = [
    { key: "general", label: "一般（新生命）", paid: Math.max(0, Math.round(Number(paid?.general) || 0)) },
    { key: "nursing", label: "介護医療", paid: Math.max(0, Math.round(Number(paid?.nursing) || 0)) },
    { key: "pension", label: "個人年金（新）", paid: Math.max(0, Math.round(Number(paid?.pension) || 0)) },
  ];

  const calcOne = (amount, brackets, maxVal) => {
    const idx = findBracketIndex(amount, brackets);
    const b = brackets[idx];
    const raw = b.rate > 0 ? Math.ceil(amount * b.rate + b.fixed) : b.fixed;
    return {
      amount: Math.min(maxVal, Math.max(0, raw)),
      bracket: b,
      detail:
        amount === 0
          ? "0円"
          : b.rate === 1
            ? `${fmtYen(amount)}（全額）`
            : b.rate > 0
              ? `CEIL(${fmtNum(amount)} × ${b.rate} + ${fmtNum(b.fixed)})`
              : `上限 ${fmtYen(b.fixed)}`,
    };
  };

  let rawItTotal = 0;
  let rawRtTotal = 0;
  const breakdown = {};
  const trace = [];

  for (const item of items) {
    const it = calcOne(item.paid, li.incomeTaxBrackets, li.categoryMaxIncomeTax);
    const rt = calcOne(item.paid, li.residentTaxBrackets, li.categoryMaxResidentTax);
    rawItTotal += it.amount;
    rawRtTotal += rt.amount;
    breakdown[item.key] = { paid: item.paid, incomeTax: it.amount, residentTax: rt.amount };
    if (item.paid > 0) {
      trace.push(
        makeStep(
          `生命保険料（${item.label}）所得税控除`,
          it.bracket.formulaLabel,
          it.detail,
          fmtYen(it.amount)
        ),
        makeStep(
          `生命保険料（${item.label}）住民税控除`,
          rt.bracket.formulaLabel,
          rt.detail,
          fmtYen(rt.amount)
        )
      );
    }
  }

  return {
    breakdown,
    incomeTaxTotal: Math.min(li.totalMaxIncomeTax, rawItTotal),
    residentTaxTotal: Math.min(li.totalMaxResidentTax, rawRtTotal),
    trace,
  };
}

/**
 * 住民税の調整控除（基礎控除の人的控除差 5万円ベース）
 */
export function calcAdjustmentDeduction(residentTaxableIncome, totalIncome, rule, humanDiff = null) {
  const adj = rule.residentTax.adjustmentDeduction;
  const diff = humanDiff ?? adj.baseHumanDiff;
  const taxable = Math.max(0, Math.round(Number(residentTaxableIncome) || 0));

  if (totalIncome > adj.maxTotalIncome) {
    return { amount: 0, detail: `合計所得 ${fmtYen(totalIncome)} > 2,500万円 のため対象外`, note: "2,500万円超は0円" };
  }
  if (taxable <= 0) {
    return { amount: 0, detail: "課税標準額が 0円のため 0円", note: "" };
  }
  if (taxable <= 2000000) {
    const amount = Math.round(Math.min(diff, taxable) * adj.rate);
    return {
      amount,
      detail: `min(${fmtNum(diff)}, ${fmtNum(taxable)}) × 5%`,
      note: "課税標準200万円以下",
    };
  }
  const amount = Math.round(Math.max(50000, diff - (taxable - 2000000)) * adj.rate);
  return {
    amount,
    detail: `max(50,000, ${fmtNum(diff)} - (${fmtNum(taxable)} - 2,000,000)) × 5%`,
    note: "課税標準200万円超（最低2,500円）",
  };
}

/**
 * 手取り年収のフル計算（1年収分＋全ステップのトレース＋ハイライト位置）
 */
export function calcTakeHome(params) {
  const rule = getTaxRule(params.year);
  const salaryInputMode = params.salaryInputMode === "monthly" ? "monthly" : "annual";
  const bonusMonths = params.bonusMonths ?? 4;
  const bonusCount = params.bonusCount ?? 2;
  const age40Plus = params.age40Plus !== false;
  const hasIncomeAdjustment = Boolean(params.hasIncomeAdjustment);

  const si = calcSocialInsurance(
    salaryInputMode === "monthly"
      ? {
          salaryInputMode: "monthly",
          monthlySalary: params.monthlySalary,
          bonusPerPayment: params.bonusPerPayment,
          bonusCount,
          age40Plus,
        }
      : { annualIncome: params.annualIncome, bonusMonths, bonusCount, age40Plus },
    rule
  );
  const annualIncome = Math.round(si.monthlySalary * 12 + si.bonusAnnual);
  const salary = calcSalaryDeduction(annualIncome, rule, { hasIncomeAdjustment });

  const totalIncome = salary.salaryIncome;
  const itBasic = calcBasicDeduction(totalIncome, rule.incomeTax.basicDeductionBrackets);
  const rtBasic = calcBasicDeduction(totalIncome, rule.residentTax.basicDeductionBrackets);

  // 所得税
  const itDeductionTotal = si.employee.total + itBasic.amount;
  const itTaxable = Math.max(0, floorTo(totalIncome - itDeductionTotal, 1000));
  const itBracket = calcIncomeTaxBracket(itTaxable, rule);
  const surtaxRate = rule.incomeTax.reconstructionSurtaxRate;
  const reconstructionTax = Math.floor(itBracket.tax * surtaxRate);
  const incomeTaxTotal = floorTo(itBracket.tax + reconstructionTax, 100);

  // 住民税（区市町村6%・都道府県4% 各100円未満切捨）
  const rtRule = rule.residentTax;
  const rtDeductionTotal = si.employee.total + rtBasic.amount;
  const rtTaxable = Math.max(0, floorTo(totalIncome - rtDeductionTotal, 1000));
  const adj = calcAdjustmentDeduction(rtTaxable, totalIncome, rule);

  const muniRaw = rtTaxable * rtRule.municipalRate;
  const muniAdj = adj.amount * 0.6;
  const muniIncomeLevy = Math.max(0, floorTo(muniRaw - muniAdj, 100));

  const prefRaw = rtTaxable * rtRule.prefecturalRate;
  const prefAdj = adj.amount * 0.4;
  const prefIncomeLevy = Math.max(0, floorTo(prefRaw - prefAdj, 100));

  const perCapitaTotal = rtTaxable > 0 ? rtRule.municipalPerCapita + rtRule.prefecturalPerCapita : 0;
  const forestTax = rtTaxable > 0 ? rtRule.forestTax : 0;
  const residentTaxTotal = muniIncomeLevy + prefIncomeLevy + perCapitaTotal + forestTax;

  // 手取り・真の年収指標
  const employeeTaxAndSi = si.employee.total + incomeTaxTotal + residentTaxTotal;
  const netIncome = annualIncome - employeeTaxAndSi;
  const deductionRate = annualIncome > 0 ? employeeTaxAndSi / annualIncome : 0;

  const trueIncome = annualIncome + si.employer.total;
  const trueDeductionAmount = employeeTaxAndSi + si.employer.total;
  const trueDeductionRate = trueIncome > 0 ? trueDeductionAmount / trueIncome : 0;
  const trueTakeHomeRate = trueIncome > 0 ? netIncome / trueIncome : 0;

  const taxFreeMonths = trueDeductionRate * 12;
  const taxFreeDays = trueDeductionRate * 365;
  const taxFreedomDate = fmtDateYmd(rule.year, taxFreeDays);

  const traceGroups = [
    { id: "si", title: "1. 社会保険料（協会けんぽ東京・一般事業前提）", steps: si.trace },
    { id: "salary", title: "2. 給与所得控除・給与所得", steps: salary.trace },
    {
      id: "incomeTax",
      title: "3. 所得税・復興特別所得税",
      steps: [
        makeStep(
          "基礎控除（所得税）",
          "合計所得金額に応じた基礎控除テーブル",
          `合計所得 ${fmtYen(totalIncome)} → ${itBasic.bracket.label}`,
          fmtYen(itBasic.amount),
          itBasic.bracket.note || ""
        ),
        makeStep(
          "所得控除 合計",
          "社会保険料控除 + 基礎控除",
          `${fmtNum(si.employee.total)} + ${fmtNum(itBasic.amount)}`,
          fmtYen(itDeductionTotal)
        ),
        makeStep(
          "課税所得金額",
          "max(0, ROUNDDOWN(給与所得 - 所得控除合計, 1,000円))",
          `ROUNDDOWN(${fmtNum(totalIncome)} - ${fmtNum(itDeductionTotal)}, -3)`,
          fmtYen(itTaxable)
        ),
        makeStep(
          "算出所得税額",
          `速算表: 課税所得 × ${fmtPct(itBracket.rate, 0)} - ${fmtYen(itBracket.deduction)}`,
          itBracket.detail,
          fmtYen(itBracket.tax),
          `該当区分: ${itBracket.bracket.label}`
        ),
        makeStep(
          "復興特別所得税",
          `算出所得税 × ${fmtPct(surtaxRate, 1)}（1円未満切捨）`,
          `FLOOR(${fmtNum(itBracket.tax)} × ${surtaxRate})`,
          fmtYen(reconstructionTax)
        ),
        makeStep(
          "所得税 納税額",
          "ROUNDDOWN(算出所得税 + 復興特別所得税, 100円)",
          `ROUNDDOWN(${fmtNum(itBracket.tax)} + ${fmtNum(reconstructionTax)}, -2)`,
          fmtYen(incomeTaxTotal)
        ),
      ],
    },
    {
      id: "residentTax",
      title: "4. 住民税（東京23区標準前提・前年同額仮定）",
      steps: [
        makeStep(
          "基礎控除（住民税）",
          "合計所得金額に応じた住民税基礎控除",
          `合計所得 ${fmtYen(totalIncome)} → ${rtBasic.bracket.label}`,
          fmtYen(rtBasic.amount)
        ),
        makeStep(
          "課税標準額",
          "max(0, ROUNDDOWN(給与所得 - (社保 + 住民税基礎控除), 1,000円))",
          `ROUNDDOWN(${fmtNum(totalIncome)} - ${fmtNum(rtDeductionTotal)}, -3)`,
          fmtYen(rtTaxable)
        ),
        makeStep(
          "調整控除",
          "人的控除差（基礎控除差 5万円）に基づく調整",
          adj.detail,
          fmtYen(adj.amount),
          adj.note
        ),
        makeStep(
          "区市町村民税 所得割（6%）",
          "ROUNDDOWN(課税標準 × 6% - 調整控除 × 60%, 100円)",
          `ROUNDDOWN(${fmtNum(muniRaw)} - ${fmtNum(muniAdj)}, -2)`,
          fmtYen(muniIncomeLevy)
        ),
        makeStep(
          "都道府県民税 所得割（4%）",
          "ROUNDDOWN(課税標準 × 4% - 調整控除 × 40%, 100円)",
          `ROUNDDOWN(${fmtNum(prefRaw)} - ${fmtNum(prefAdj)}, -2)`,
          fmtYen(prefIncomeLevy)
        ),
        makeStep(
          "均等割・森林環境税",
          `区${fmtNum(rtRule.municipalPerCapita)} + 都${fmtNum(rtRule.prefecturalPerCapita)} + 森林環境税${fmtNum(rtRule.forestTax)}`,
          rtTaxable > 0 ? "課税標準 > 0円のため課税" : "課税標準 0円のため非課税（簡易判定）",
          fmtYen(perCapitaTotal + forestTax)
        ),
        makeStep(
          "住民税 年税額",
          "区民税所得割 + 都民税所得割 + 均等割 + 森林環境税",
          `${fmtNum(muniIncomeLevy)} + ${fmtNum(prefIncomeLevy)} + ${fmtNum(perCapitaTotal)} + ${fmtNum(forestTax)}`,
          fmtYen(residentTaxTotal)
        ),
      ],
    },
    {
      id: "summary",
      title: "5. 手取り・真の年収・支払終了日",
      steps: [
        makeStep(
          "手取り年収",
          "額面年収 - 所得税 - 住民税 - 社会保険料(本人)",
          `${fmtNum(annualIncome)} - ${fmtNum(incomeTaxTotal)} - ${fmtNum(residentTaxTotal)} - ${fmtNum(si.employee.total)}`,
          fmtYen(netIncome)
        ),
        makeStep(
          "本人負担 控除率",
          "(所得税 + 住民税 + 社保本人) ÷ 額面年収",
          `${fmtNum(employeeTaxAndSi)} ÷ ${fmtNum(annualIncome)}`,
          fmtPct(deductionRate, 2)
        ),
        makeStep(
          "真の年収（会社負担社保込）",
          "額面年収 + 社会保険料(事業主負担)",
          `${fmtNum(annualIncome)} + ${fmtNum(si.employer.total)}`,
          fmtYen(trueIncome)
        ),
        makeStep(
          "真の控除率（実質負担率）",
          "(税 + 労使社保合計) ÷ 真の年収",
          `${fmtNum(trueDeductionAmount)} ÷ ${fmtNum(trueIncome)}`,
          fmtPct(trueDeductionRate, 2)
        ),
        makeStep(
          "支払終了日（Tax Freedom Day）",
          `${rule.year}/01/01 + 真の控除率 × 365日`,
          `${rule.year}/01/01 + ${taxFreeDays.toFixed(1)}日（${taxFreeMonths.toFixed(1)}ヶ月）`,
          taxFreedomDate
        ),
      ],
    },
  ];

  return {
    year: rule.year,
    annualIncome,
    socialInsurance: si,
    salary,
    incomeTax: {
      basicDeduction: itBasic.amount,
      deductionTotal: itDeductionTotal,
      taxableIncome: itTaxable,
      bracketRate: itBracket.rate,
      bracketDeduction: itBracket.deduction,
      baseTax: itBracket.tax,
      reconstructionTax,
      total: incomeTaxTotal,
    },
    residentTax: {
      basicDeduction: rtBasic.amount,
      deductionTotal: rtDeductionTotal,
      taxableIncome: rtTaxable,
      adjustmentDeduction: adj.amount,
      municipalIncomeLevy: muniIncomeLevy,
      prefecturalIncomeLevy: prefIncomeLevy,
      perCapitaTotal,
      forestTax,
      total: residentTaxTotal,
    },
    netIncome,
    deductionAmount: employeeTaxAndSi,
    deductionRate,
    trueIncome,
    trueDeductionAmount,
    trueDeductionRate,
    trueTakeHomeRate,
    taxFreeMonths,
    taxFreeDays,
    taxFreedomDate,
    matched: {
      salaryDeduction: salary.bracketIndex,
      incomeBasicDeduction: itBasic.index,
      incomeTaxBracket: itBracket.index,
      residentBasicDeduction: rtBasic.index,
    },
    traceGroups,
  };
}

/**
 * ふるさと納税 1名分の詳細計算（確定申告シート同等＋上限額目安＋全トレース）
 */
export function calcFurusatoPerson(input) {
  const rule = getTaxRule(input.year);
  const s = (k) => Math.max(0, Math.round(Number(input[k]) || 0));
  const sn = (k) => Math.round(Number(input[k]) || 0);

  // 給与・社会保険料（年間一括 or 月別明細）
  let grossSalary = 0;
  let socialInsurancePaid = 0;
  let siSourceLabel = "";
  let siTrace = [];

  if (input.salaryMode === "monthly" && Array.isArray(input.monthlyRows)) {
    grossSalary = input.monthlyRows.reduce((acc, r) => acc + Math.max(0, Math.round(Number(r.salary) || 0)), 0);
    socialInsurancePaid = input.monthlyRows.reduce((acc, r) => acc + Math.max(0, Math.round(Number(r.si) || 0)), 0);
    siSourceLabel = "月別・賞与明細の合算";
    siTrace = [
      makeStep("給与収入（月別明細合算）", "1〜12月＋各賞与の合計", `${input.monthlyRows.length}行の合算`, fmtYen(grossSalary)),
      makeStep("社会保険料（月別明細合算）", "1〜12月＋各賞与の社保合計", `${input.monthlyRows.length}行の合算`, fmtYen(socialInsurancePaid)),
    ];
  } else {
    grossSalary = s("grossSalary");
    if (input.siMode === "manual") {
      socialInsurancePaid = s("socialInsuranceManual");
      siSourceLabel = "手入力値";
      siTrace = [
        makeStep("社会保険料（手入力）", "ユーザー直接入力", fmtYen(socialInsurancePaid), fmtYen(socialInsurancePaid)),
      ];
    } else {
      const siEst = calcSocialInsurance(
        {
          annualIncome: grossSalary,
          bonusMonths: input.bonusMonths ?? 4,
          bonusCount: input.bonusCount ?? 2,
          age40Plus: input.age40Plus !== false,
        },
        rule
      );
      socialInsurancePaid = siEst.employee.total;
      siSourceLabel = "共通エンジン自動推計";
      siTrace = siEst.trace;
    }
  }

  // 所得金額
  const salary = calcSalaryDeduction(grossSalary, rule, { hasIncomeAdjustment: Boolean(input.hasIncomeAdjustment) });
  const realEstateIncome = sn("realEstateIncome");
  const miscBusiness = sn("miscBusinessIncome");
  const miscOther = sn("miscOtherIncome");
  const miscTotal = Math.max(0, miscBusiness + miscOther);
  const otherGeneralIncome = sn("otherGeneralIncome");
  const generalTotalIncome = Math.max(0, realEstateIncome + salary.salaryIncome + miscTotal + otherGeneralIncome);

  // 分離課税（上場株式等の配当・譲渡損益・前年繰越損失）
  const sepDividend = sn("sepDividend");
  const sepCapitalGain = sn("sepCapitalGain");
  const sepCarryLoss = sn("sepCarryLoss"); // 負の値または正の控除額を正規化（正なら引く）
  const sepCarryLossSigned = sepCarryLoss > 0 ? -sepCarryLoss : sepCarryLoss;
  const sepTaxableIncome = Math.max(0, floorTo(sepDividend + sepCapitalGain + sepCarryLossSigned, 1000));
  const totalIncome = generalTotalIncome + sepTaxableIncome;

  // 生命保険料控除（支払額から自動計算 OR 直接入力）
  let lifeIt = 0;
  let lifeRt = 0;
  let lifeTrace = [];
  if (input.lifeMode === "direct") {
    lifeIt = s("lifeItDirect");
    lifeRt = s("lifeRtDirect");
    lifeTrace = [
      makeStep("生命保険料控除（所得税・直接入力）", "直接入力値", fmtYen(lifeIt), fmtYen(lifeIt)),
      makeStep("生命保険料控除（住民税・直接入力）", "直接入力値", fmtYen(lifeRt), fmtYen(lifeRt)),
    ];
  } else {
    const li = calcLifeInsuranceDeduction(
      {
        general: s("lifeGeneralPaid"),
        nursing: s("lifeNursingPaid"),
        pension: s("lifePensionPaid"),
      },
      rule
    );
    lifeIt = li.incomeTaxTotal;
    lifeRt = li.residentTaxTotal;
    lifeTrace = li.trace;
  }

  // その他所得控除
  const ideco = s("ideco");
  const earthquake = s("earthquake");
  const earthquakeRt = Math.min(25000, Math.floor(earthquake / 2));
  const casualtyLoss = s("casualtyLoss");
  const medical = s("medical");
  const otherDeduction = s("otherDeduction");
  const otherRtDeduction = s("otherRtDeduction");
  const donation = s("donation");
  const donationDeduction = Math.max(0, donation - rule.furusato.selfBurden);

  // 基礎控除
  const itBasic = calcBasicDeduction(totalIncome, rule.incomeTax.basicDeductionBrackets);
  const rtBasic = calcBasicDeduction(totalIncome, rule.residentTax.basicDeductionBrackets);

  // 所得税の所得控除合計
  const itDeductionExDonation =
    socialInsurancePaid + ideco + lifeIt + earthquake + itBasic.amount + otherDeduction + casualtyLoss + medical;
  const itDeductionTotal = itDeductionExDonation + donationDeduction;

  // 課税所得（寄付金控除前：ふるさと納税の限界税率判定用 & 寄付金控除後：実際の納税額用）
  const itTaxableBeforeDonation = Math.max(0, floorTo(generalTotalIncome - itDeductionExDonation, 1000));
  const itTaxable = Math.max(0, floorTo(generalTotalIncome - itDeductionTotal, 1000));

  const itBracketPre = calcIncomeTaxBracket(itTaxableBeforeDonation, rule);
  const itBracket = calcIncomeTaxBracket(itTaxable, rule);

  const sepItTax = Math.floor(sepTaxableIncome * rule.incomeTax.separateTaxRate);
  const itBaseTax = floorTo(itBracket.tax + sepItTax, 100);

  // 税額控除（住宅ローン・政党等/公益社団法人等・定額減税・外国税額控除）
  const housingLoanDeduction =
    input.housingLoanMode === "balance"
      ? floorTo(s("housingLoanBalance") * (Number(input.housingLoanRate ?? 0.007)), 100)
      : s("housingLoanDeduction");
  const partyDonation = s("partyDonation");
  const publicInterestDonation = s("publicInterestDonation");
  const donationSpecialCredit =
    floorTo(partyDonation * 0.3, 100) + floorTo(publicInterestDonation * 0.4, 100);
  const flatTaxCut = s("flatTaxCut");

  const netItBeforeSurtax = Math.max(0, itBaseTax - housingLoanDeduction - donationSpecialCredit);
  const surtaxRate = rule.incomeTax.reconstructionSurtaxRate;
  const reconstructionTax = Math.floor(Math.max(0, netItBeforeSurtax - flatTaxCut) * surtaxRate);
  const itWithSurtax = Math.max(0, netItBeforeSurtax - flatTaxCut + reconstructionTax);

  // 外国税額控除
  const foreignIncome = s("foreignAdjustedIncome");
  const foreignTaxPaid = s("foreignTaxPaid");
  const totalForeignDenom = Math.max(1, totalIncome + Math.max(0, s("sepDividendGeneralRef")));
  const foreignLimitIt = foreignIncome > 0 ? Math.floor((Math.max(0, netItBeforeSurtax - flatTaxCut) * foreignIncome) / totalForeignDenom) : 0;
  const foreignLimitSurtax = foreignIncome > 0 ? Math.floor((reconstructionTax * foreignIncome) / totalForeignDenom) : 0;
  const foreignCreditLimit = foreignLimitIt + foreignLimitSurtax;
  const foreignTaxCredit = foreignTaxPaid > 0 ? Math.min(foreignTaxPaid, foreignCreditLimit) : foreignCreditLimit;

  const finalIncomeTax = Math.max(0, floorTo(itWithSurtax - foreignTaxCredit, 100));

  // 住民税計算（東京都23区標準：区民税6%・都民税4%）
  const rtRule = rule.residentTax;
  const rtDeductionTotal = socialInsurancePaid + lifeRt + earthquakeRt + medical + rtBasic.amount + ideco + otherRtDeduction;
  const rtTaxable = Math.max(0, floorTo(generalTotalIncome - rtDeductionTotal, 1000));
  const rtLevyRawGeneral = rtTaxable * (rtRule.municipalRate + rtRule.prefecturalRate);
  const rtLevyRawSep = Math.floor(sepTaxableIncome * rtRule.separateTaxRate);

  // 住宅ローン控除の住民税繰越分
  const housingLoanShortfall = Math.max(0, housingLoanDeduction - itBaseTax);
  const housingLoanRtCap = Math.min(
    rtRule.housingLoanResidentCap.maxAmount,
    Math.floor(rtTaxable * rtRule.housingLoanResidentCap.rate)
  );
  const housingLoanRtCredit = Math.min(housingLoanShortfall, housingLoanRtCap);
  const rtLevyAfterHousing = Math.max(0, rtLevyRawGeneral + rtLevyRawSep - housingLoanRtCredit);

  // 調整控除
  const adj = calcAdjustmentDeduction(rtTaxable, totalIncome, rule);
  const rtLevyBaseForFurusato = Math.max(0, rtLevyAfterHousing - adj.amount);

  // ふるさと納税の上限額目安（寄付前の所得割・限界税率から算出）
  const furuRule = rule.furusato;
  const specialLimit = Math.floor(rtLevyBaseForFurusato * furuRule.specialCapRatio);
  const marginalRateForLimit = itBracketPre.rate;
  const coeff = 1 - marginalRateForLimit * (1 + surtaxRate) - furuRule.basicRate;
  const furusatoLimit = specialLimit > 0 && coeff > 0 ? floorTo(specialLimit / coeff + furuRule.selfBurden, 1000) : 0;

  // 実際の寄付額に基づく減税効果
  const furuBasicCredit = donationDeduction * furuRule.basicRate;
  const furuSpecialRaw = donationDeduction * coeff;
  const furuSpecialCredit = Math.min(furuSpecialRaw, specialLimit);
  const otherRtTaxCredit = s("otherRtTaxCredit");

  const rtTotalTaxCredit = adj.amount + furuBasicCredit + furuSpecialCredit + otherRtTaxCredit;

  // 寄付なし（控除前）の住民税（軽減額比較用）
  const muniPreFuru = Math.max(0, floorTo(rtLevyAfterHousing * 0.6 - adj.amount * 0.6, 100));
  const prefPreFuru = Math.max(0, floorTo(rtLevyAfterHousing * 0.4 - adj.amount * 0.4, 100));
  const perCapita = rtTaxable > 0 ? rtRule.municipalPerCapita + rtRule.prefecturalPerCapita : 0;
  const forestTax = rtTaxable > 0 ? rtRule.forestTax : 0;
  const residentTaxBeforeFuru = muniPreFuru + prefPreFuru + perCapita + forestTax;

  // 寄付後の区民税・都民税（各100円未満切捨）
  const muniCredit = (adj.amount + furuBasicCredit + furuSpecialCredit + otherRtTaxCredit) * 0.6;
  const prefCredit = (adj.amount + furuBasicCredit + furuSpecialCredit + otherRtTaxCredit) * 0.4;
  const muniIncomeLevy = Math.max(0, floorTo(rtLevyAfterHousing * 0.6 - muniCredit, 100));
  const prefIncomeLevy = Math.max(0, floorTo(rtLevyAfterHousing * 0.4 - prefCredit, 100));
  const residentTaxTotal = muniIncomeLevy + prefIncomeLevy + perCapita + forestTax;
  const residentTaxMonthly = residentTaxTotal / 12;
  const residentSavingAnnual = residentTaxBeforeFuru - residentTaxTotal;
  const residentSavingMonthly = residentSavingAnnual / 12;

  // 減税効果・実質負担・OK/NG 判定
  const incomeTaxEffect = donationDeduction > 0 ? -Math.round(donationDeduction * itBracket.rate * (1 + surtaxRate)) : 0;
  const resBasicEffect = donationDeduction > 0 ? -Math.round(furuBasicCredit) : 0;
  const resSpecialEffect = donationDeduction > 0 ? -Math.round(furuSpecialCredit) : 0;
  const totalTaxEffect = incomeTaxEffect + resBasicEffect + resSpecialEffect;
  const actualSelfBurden = donation + totalTaxEffect;
  const remainingLimit = furusatoLimit - donation;
  const isOk = donation === 0 || actualSelfBurden <= furuRule.selfBurden + 50; // 端数丸め誤差吸収
  const bracketCrossed = itBracketPre.index !== itBracket.index;

  // 還付金額計算
  const withheldYearEnd = s("withheldYearEnd");
  const withheldOther = s("withheldOther");
  const estimatedTaxPaid = s("estimatedTaxPaid");
  const additionalPayment = finalIncomeTax - withheldYearEnd - withheldOther - estimatedTaxPaid;

  const traceGroups = [
    {
      id: "furusato",
      title: "1. ふるさと納税 上限額・減税効果の導出",
      steps: [
        makeStep(
          "住民税所得割（調整控除後・寄付前）",
          "住宅ローン控除後所得割 - 調整控除",
          `${fmtNum(rtLevyAfterHousing)} - ${fmtNum(adj.amount)}`,
          fmtYen(rtLevyBaseForFurusato)
        ),
        makeStep(
          "住民税 特例限度額（20%）",
          "住民税所得割 × 20%",
          `FLOOR(${fmtNum(rtLevyBaseForFurusato)} × 20%)`,
          fmtYen(specialLimit)
        ),
        makeStep(
          "所得税の限界税率（寄付前）",
          "課税所得（寄付控除前）に対する速算表の税率",
          `課税所得 ${fmtYen(itTaxableBeforeDonation)} → ${itBracketPre.bracket.label}`,
          fmtPct(marginalRateForLimit, 0),
          bracketCrossed ? `※ 寄付後は ${fmtPct(itBracket.rate, 0)} 区分へ移行` : ""
        ),
        makeStep(
          "特例控除係数",
          "1 - 所得税率 × (1 + 復興税率) - 住民税基本分(10%)",
          `1 - ${(marginalRateForLimit * 100).toFixed(0)}% × ${(1 + surtaxRate).toFixed(3)} - 10%`,
          fmtPct(coeff, 2)
        ),
        makeStep(
          "ふるさと納税 上限額目安",
          "ROUNDDOWN(特例限度額 ÷ 特例控除係数 + 2,000円, 1,000円)",
          specialLimit > 0 && coeff > 0
            ? `ROUNDDOWN(${fmtNum(specialLimit)} ÷ ${coeff.toFixed(6)} + 2,000, -3)`
            : "所得割または係数が 0 以下のため 0円",
          fmtYen(furusatoLimit)
        ),
        makeStep(
          "減税効果：所得税分",
          "-(寄付額 - 2,000) × 所得税率(寄付後) × (1 + 2.1%)",
          donationDeduction > 0 ? `-${fmtNum(donationDeduction)} × ${itBracket.rate} × ${(1 + surtaxRate).toFixed(3)}` : "0円",
          fmtYen(incomeTaxEffect)
        ),
        makeStep(
          "減税効果：住民税 基本分",
          "-(寄付額 - 2,000) × 10%",
          donationDeduction > 0 ? `-${fmtNum(donationDeduction)} × 10%` : "0円",
          fmtYen(resBasicEffect)
        ),
        makeStep(
          "減税効果：住民税 特例分",
          "-min((寄付額 - 2,000) × 特例控除係数, 特例限度額)",
          donationDeduction > 0 ? `-min(${fmtNum(Math.round(furuSpecialRaw))}, ${fmtNum(specialLimit)})` : "0円",
          fmtYen(resSpecialEffect),
          furuSpecialRaw > specialLimit ? "※ 特例限度額超過（自己負担増）" : ""
        ),
        makeStep(
          "実質負担額・判定",
          "寄付額 + 減税効果合計（2,000円以内ならOK）",
          `${fmtNum(donation)} + (${fmtNum(totalTaxEffect)})`,
          `${fmtYen(actualSelfBurden)}（${isOk ? "OK" : "NG"}）`
        ),
      ],
    },
    { id: "si", title: `2. 給与・社会保険料（${siSourceLabel}）`, steps: [...siTrace, ...salary.trace] },
    {
      id: "incomeTax",
      title: "3. 所得税の計算過程",
      steps: [
        makeStep("総所得金額（総合課税）", "不動産 + 給与 + 雑(0下限) + その他", `${fmtNum(realEstateIncome)} + ${fmtNum(salary.salaryIncome)} + ${fmtNum(miscTotal)} + ${fmtNum(otherGeneralIncome)}`, fmtYen(generalTotalIncome)),
        makeStep("分離課税所得", "max(0, ROUNDDOWN(配当 + 譲渡損益 + 繰越損失, 1,000円))", `${fmtNum(sepDividend)} + (${fmtNum(sepCapitalGain)}) + (${fmtNum(sepCarryLossSigned)})`, fmtYen(sepTaxableIncome)),
        makeStep("合計所得金額", "総所得金額 + 分離課税所得", `${fmtNum(generalTotalIncome)} + ${fmtNum(sepTaxableIncome)}`, fmtYen(totalIncome)),
        ...lifeTrace,
        makeStep("基礎控除（所得税）", "合計所得に応じた基礎控除テーブル", `合計所得 ${fmtYen(totalIncome)} → ${itBasic.bracket.label}`, fmtYen(itBasic.amount), itBasic.bracket.note || ""),
        makeStep("所得控除 合計", "社保 + iDeCo + 生命 + 地震 + 基礎 + その他 + 雑損 + 医療 + 寄付金", `寄付前 ${fmtNum(itDeductionExDonation)} + 寄付金 ${fmtNum(donationDeduction)}`, fmtYen(itDeductionTotal)),
        makeStep("課税所得金額（総合課税）", "max(0, ROUNDDOWN(総所得 - 所得控除合計, 1,000円))", `ROUNDDOWN(${fmtNum(generalTotalIncome)} - ${fmtNum(itDeductionTotal)}, -3)`, fmtYen(itTaxable)),
        makeStep("所得税額（総合課税）", `速算表: × ${fmtPct(itBracket.rate, 0)} - ${fmtYen(itBracket.deduction)}`, itBracket.detail, fmtYen(itBracket.tax), itBracket.bracket.label),
        makeStep("所得税額（分離課税）", "分離課税所得 × 15%", `${fmtNum(sepTaxableIncome)} × 15%`, fmtYen(sepItTax)),
        makeStep("税額控除（住宅ローン・寄付特別）", "住宅ローン控除 + 政党等30% + 公益社団法人40%", `${fmtNum(housingLoanDeduction)} + ${fmtNum(donationSpecialCredit)}`, fmtYen(housingLoanDeduction + donationSpecialCredit)),
        makeStep("復興特別所得税", "max(0, 差引所得税 - 定額減税) × 2.1%", `FLOOR(${fmtNum(Math.max(0, netItBeforeSurtax - flatTaxCut))} × 0.021)`, fmtYen(reconstructionTax)),
        makeStep("外国税額控除", "min(支払外国税, 控除限度額)", `限度額: ${fmtNum(foreignLimitIt)} + ${fmtNum(foreignLimitSurtax)}`, fmtYen(foreignTaxCredit)),
        makeStep("所得税 納税額", "ROUNDDOWN(差引所得税 + 復興税 - 外国税額控除, 100円)", `ROUNDDOWN(${fmtNum(itWithSurtax)} - ${fmtNum(foreignTaxCredit)}, -2)`, fmtYen(finalIncomeTax)),
      ],
    },
    {
      id: "residentTax",
      title: "4. 住民税の計算過程（東京23区標準）",
      steps: [
        makeStep("住民税 所得控除合計", "社保 + 生命 + 地震(1/2,上限2.5万) + 医療 + 基礎 + iDeCo + その他", `${fmtNum(socialInsurancePaid)} + ${fmtNum(lifeRt)} + ${fmtNum(earthquakeRt)} + ${fmtNum(medical)} + ${fmtNum(rtBasic.amount)} + ${fmtNum(ideco)} + ${fmtNum(otherRtDeduction)}`, fmtYen(rtDeductionTotal)),
        makeStep("課税標準額", "ROUNDDOWN(総所得 - 住民税所得控除合計, 1,000円)", `ROUNDDOWN(${fmtNum(generalTotalIncome)} - ${fmtNum(rtDeductionTotal)}, -3)`, fmtYen(rtTaxable)),
        makeStep("税額控除前所得割（総合10%+分離5%）", "課税標準 × 10% + 分離課税 × 5%", `${fmtNum(rtLevyRawGeneral)} + ${fmtNum(rtLevyRawSep)}`, fmtYen(rtLevyRawGeneral + rtLevyRawSep)),
        makeStep("住宅ローン控除（住民税繰越分）", "min(所得税控除残, min(課税標準×5%, 上限97,500円))", `min(${fmtNum(housingLoanShortfall)}, ${fmtNum(housingLoanRtCap)})`, fmtYen(housingLoanRtCredit)),
        makeStep("調整控除", "人的控除差5万円に基づく調整", adj.detail, fmtYen(adj.amount), adj.note),
        makeStep("区市町村民税（所得割6%）", "ROUNDDOWN(税額控除前×60% - 税額控除×60%, 100円)", `ROUNDDOWN(${fmtNum(rtLevyAfterHousing * 0.6)} - ${fmtNum(muniCredit)}, -2)`, fmtYen(muniIncomeLevy)),
        makeStep("都道府県民税（所得割4%）", "ROUNDDOWN(税額控除前×40% - 税額控除×40%, 100円)", `ROUNDDOWN(${fmtNum(rtLevyAfterHousing * 0.4)} - ${fmtNum(prefCredit)}, -2)`, fmtYen(prefIncomeLevy)),
        makeStep("住民税 年税額（月額換算）", "所得割計 + 均等割 + 森林環境税", `${fmtNum(muniIncomeLevy)} + ${fmtNum(prefIncomeLevy)} + ${fmtNum(perCapita)} + ${fmtNum(forestTax)}`, `${fmtYen(residentTaxTotal)}（月 ${fmtYen(residentTaxMonthly)}）`),
      ],
    },
  ];

  return {
    year: rule.year,
    donation,
    furusatoLimit,
    remainingLimit,
    totalTaxEffect,
    incomeTaxEffect,
    resBasicEffect,
    resSpecialEffect,
    actualSelfBurden,
    isOk,
    bracketCrossed,
    grossSalary,
    socialInsurancePaid,
    salary,
    realEstateIncome,
    miscBusiness,
    miscOther,
    miscTotal,
    otherGeneralIncome,
    generalTotalIncome,
    sepDividend,
    sepCapitalGain,
    sepCarryLoss: sepCarryLossSigned,
    sepTaxableIncome,
    totalIncome,
    lifeIt,
    lifeRt,
    ideco,
    earthquake,
    earthquakeRt,
    casualtyLoss,
    medical,
    otherDeduction,
    otherRtDeduction,
    donationDeduction,
    itBasicDeduction: itBasic.amount,
    itDeductionSubTotal: itDeductionExDonation - casualtyLoss - medical,
    itDeductionTotal,
    itTaxableBeforeDonation,
    itTaxable,
    itBracketPre,
    itBracket,
    sepItTax,
    itBaseTax,
    housingLoanDeduction,
    donationSpecialCredit,
    netItBeforeSurtax,
    flatTaxCut,
    reconstructionTax,
    itWithSurtax,
    foreignLimitIt,
    foreignLimitSurtax,
    foreignCreditLimit,
    foreignTaxCredit,
    finalIncomeTax,
    rtBasicDeduction: rtBasic.amount,
    rtDeductionTotal,
    rtTaxable,
    rtLevyRawGeneral,
    rtLevyRawSep,
    housingLoanRtCredit,
    rtLevyAfterHousing,
    adjustmentDeduction: adj.amount,
    rtLevyBaseForFurusato,
    specialLimit,
    coeff,
    furuBasicCredit,
    furuSpecialCredit,
    otherRtTaxCredit,
    rtTotalTaxCredit,
    muniIncomeLevy,
    prefIncomeLevy,
    perCapita,
    forestTax,
    residentTaxBeforeFuru,
    residentTaxTotal,
    residentTaxMonthly,
    residentSavingAnnual,
    residentSavingMonthly,
    withheldYearEnd,
    withheldOther,
    estimatedTaxPaid,
    additionalPayment,
    matched: {
      salaryDeduction: salary.bracketIndex,
      incomeBasicDeduction: itBasic.index,
      incomeTaxBracket: itBracket.index,
      incomeTaxBracketPre: itBracketPre.index,
      residentBasicDeduction: rtBasic.index,
    },
    traceGroups,
  };
}
