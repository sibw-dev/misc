import test from "node:test";
import assert from "node:assert/strict";

import { SUPPORTED_YEARS, TAX_RULES, getTaxRule } from "../public/lib/tax/rules.js";
import {
  calcAdjustmentDeduction,
  calcBasicDeduction,
  calcFurusatoPerson,
  calcLifeInsuranceDeduction,
  calcSalaryDeduction,
  calcSocialInsurance,
  calcTakeHome,
} from "../public/lib/tax/engine.js";
import { decodeStateFromHash, encodeStateToHash, fmtInputInt, parseNumberInput } from "../public/lib/tax/format.js";

test("SUPPORTED_YEARS covers 2015 through 2029 with valid status flags", () => {
  assert.equal(SUPPORTED_YEARS.length, 15);
  assert.equal(SUPPORTED_YEARS[0], 2015);
  assert.equal(SUPPORTED_YEARS[14], 2029);

  for (const y of SUPPORTED_YEARS) {
    const r = getTaxRule(y);
    assert.equal(r.year, y);
    assert.equal(r.status, y >= 2027 ? "projected" : "confirmed");
    assert.ok(Array.isArray(r.salaryDeduction.brackets) && r.salaryDeduction.brackets.length >= 4);
    assert.ok(Array.isArray(r.incomeTax.basicDeductionBrackets) && r.incomeTax.basicDeductionBrackets.length >= 1);
    assert.ok(Array.isArray(r.incomeTax.brackets) && r.incomeTax.brackets.length === 7);
    assert.ok(TAX_RULES[y]);
  }
  assert.throws(() => getTaxRule(2014), RangeError);
  assert.throws(() => getTaxRule(2030), RangeError);
});

test("calcTakeHome succeeds for all 15 years with non-empty traces and valid matched indices", () => {
  for (const y of SUPPORTED_YEARS) {
    const r = calcTakeHome({ year: y, annualIncome: 7000000 });
    assert.ok(Number.isFinite(r.netIncome) && r.netIncome > 0 && r.netIncome < 7000000);
    assert.ok(r.trueIncome > 7000000);
    assert.ok(r.trueDeductionRate > r.deductionRate);
    assert.ok(r.traceGroups.length === 5);
    for (const g of r.traceGroups) {
      assert.ok(g.steps.length > 0);
      for (const s of g.steps) {
        assert.ok(s.label && s.formula && s.detail && s.result);
      }
    }
    const rule = getTaxRule(y);
    assert.ok(r.matched.salaryDeduction >= 0 && r.matched.salaryDeduction < rule.salaryDeduction.brackets.length);
    assert.ok(r.matched.incomeBasicDeduction >= 0 && r.matched.incomeBasicDeduction < rule.incomeTax.basicDeductionBrackets.length);
    assert.ok(r.matched.incomeTaxBracket >= 0 && r.matched.incomeTaxBracket < rule.incomeTax.brackets.length);
    assert.ok(r.matched.residentBasicDeduction >= 0 && r.matched.residentBasicDeduction < rule.residentTax.basicDeductionBrackets.length);
  }
});

test("Generational salary deduction caps and 2026 178万円の壁", () => {
  // High income caps: 2015=245万, 2016=230万, 2017=220万, 2020=195万
  assert.equal(calcSalaryDeduction(20000000, getTaxRule(2015)).salaryDeduction, 2450000);
  assert.equal(calcSalaryDeduction(20000000, getTaxRule(2016)).salaryDeduction, 2300000);
  assert.equal(calcSalaryDeduction(20000000, getTaxRule(2017)).salaryDeduction, 2200000);
  assert.equal(calcSalaryDeduction(20000000, getTaxRule(2020)).salaryDeduction, 1950000);

  // 2025 min deduction 65万, 2026 min deduction 74万
  assert.equal(calcSalaryDeduction(1800000, getTaxRule(2025)).salaryDeduction, 650000);
  assert.equal(calcSalaryDeduction(1780000, getTaxRule(2026)).salaryDeduction, 740000);

  // 2026 178万円の壁: 給与所得控除74万 + 基礎控除104万 = 178万 -> 所得税課税所得 0円
  const s2026 = calcSalaryDeduction(1780000, getTaxRule(2026));
  assert.equal(s2026.salaryIncome, 1040000);
  const b2026 = calcBasicDeduction(s2026.salaryIncome, getTaxRule(2026).incomeTax.basicDeductionBrackets);
  assert.equal(b2026.amount, 1040000);
  const th178 = calcTakeHome({ year: 2026, annualIncome: 1780000 });
  assert.equal(th178.incomeTax.taxableIncome, 0);
  assert.equal(th178.incomeTax.total, 0);
});

test("660万未満の4,000円単位切り捨て & 所得金額調整控除", () => {
  const s = calcSalaryDeduction(3003000, getTaxRule(2026));
  assert.equal(s.roundedSalary, 3000000);
  assert.equal(s.salaryDeduction, 980000);

  // 2019以前は所得金額調整控除なし
  assert.equal(calcSalaryDeduction(10000000, getTaxRule(2019), { hasIncomeAdjustment: true }).adjustmentDeduction, 0);
  // 2020以降は850万超〜1,000万 × 10% (上限15万)
  assert.equal(calcSalaryDeduction(10000000, getTaxRule(2026), { hasIncomeAdjustment: true }).adjustmentDeduction, 150000);
  assert.equal(calcSalaryDeduction(9000000, getTaxRule(2026), { hasIncomeAdjustment: true }).adjustmentDeduction, 50000);
});

test("Social insurance 2026 child support split & 2027-2029 pension cap step-up", () => {
  const si2025 = calcSocialInsurance({ annualIncome: 10000000 }, getTaxRule(2025));
  assert.equal(si2025.employee.childSupport, 0);

  const si2026 = calcSocialInsurance({ annualIncome: 10000000 }, getTaxRule(2026));
  assert.ok(si2026.employee.childSupport > 0);
  assert.equal(si2026.employee.childSupport, si2026.employer.childSupport);

  // At 20M annual income, pension monthly cap increases raise employee pension premium across 2026 -> 2027 -> 2028 -> 2029
  const p2026 = calcSocialInsurance({ annualIncome: 20000000 }, getTaxRule(2026)).employee.pension;
  const p2027 = calcSocialInsurance({ annualIncome: 20000000 }, getTaxRule(2027)).employee.pension;
  const p2028 = calcSocialInsurance({ annualIncome: 20000000 }, getTaxRule(2028)).employee.pension;
  const p2029 = calcSocialInsurance({ annualIncome: 20000000 }, getTaxRule(2029)).employee.pension;
  assert.ok(p2026 < p2027 && p2027 < p2028 && p2028 < p2029);

  // Nursing insurance off under age 40
  const siUnder40 = calcSocialInsurance({ annualIncome: 7000000, age40Plus: false }, getTaxRule(2026));
  assert.equal(siUnder40.employee.nursing, 0);
  assert.equal(siUnder40.employer.nursing, 0);
});

test("2024 forest tax, basic deduction taper >24M, and adjustment deduction", () => {
  const r2023 = calcTakeHome({ year: 2023, annualIncome: 7000000 });
  const r2024 = calcTakeHome({ year: 2024, annualIncome: 7000000 });
  assert.equal(r2023.residentTax.forestTax, 0);
  assert.equal(r2023.residentTax.perCapitaTotal, 5000);
  assert.equal(r2024.residentTax.forestTax, 1000);
  assert.equal(r2024.residentTax.perCapitaTotal, 4000);

  // Taper above 24M
  const rule2026 = getTaxRule(2026);
  assert.equal(calcBasicDeduction(24200000, rule2026.incomeTax.basicDeductionBrackets).amount, 320000);
  assert.equal(calcBasicDeduction(24800000, rule2026.incomeTax.basicDeductionBrackets).amount, 160000);
  assert.equal(calcBasicDeduction(25000001, rule2026.incomeTax.basicDeductionBrackets).amount, 0);
  assert.equal(calcBasicDeduction(24200000, rule2026.residentTax.basicDeductionBrackets).amount, 290000);
  assert.equal(calcBasicDeduction(25000001, rule2026.residentTax.basicDeductionBrackets).amount, 0);

  // Adjustment deduction
  assert.equal(calcAdjustmentDeduction(5000000, 7000000, rule2026).amount, 2500);
  assert.equal(calcAdjustmentDeduction(20000000, 26000000, rule2026).amount, 0);
});

test("Life insurance deduction auto calculation (new system)", () => {
  const li = calcLifeInsuranceDeduction({ general: 100000, nursing: 50000, pension: 30000 }, getTaxRule(2026));
  // General 100k -> IT 40,000 / RT 28,000
  assert.equal(li.breakdown.general.incomeTax, 40000);
  assert.equal(li.breakdown.general.residentTax, 28000);
  // Nursing 50k -> IT 50000/4+20000 = 32,500 / RT 50000/4+14000 = 26,500
  assert.equal(li.breakdown.nursing.incomeTax, 32500);
  assert.equal(li.breakdown.nursing.residentTax, 26500);
  // Pension 30k -> IT 30000/2+10000 = 25,000 / RT 30000/2+6000 = 21,000
  assert.equal(li.breakdown.pension.incomeTax, 25000);
  assert.equal(li.breakdown.pension.residentTax, 21000);
  // Total RT capped at 70,000 (28000+26500+21000 = 75500 -> 70000)
  assert.equal(li.incomeTaxTotal, 97500);
  assert.equal(li.residentTaxTotal, 70000);
});

test("calcFurusatoPerson limit, 2000 yen boundary, housing loan carryover, and foreign tax credit", () => {
  const base = calcFurusatoPerson({ year: 2026, grossSalary: 7000000, donation: 0 });
  assert.ok(base.furusatoLimit > 80000 && base.furusatoLimit < 150000);
  assert.equal(base.isOk, true);

  // At limit -> OK (self burden ~2,000 yen)
  const atLimit = calcFurusatoPerson({ year: 2026, grossSalary: 7000000, donation: base.furusatoLimit });
  assert.equal(atLimit.isOk, true);
  assert.ok(atLimit.actualSelfBurden <= 2050);

  // Far over limit -> NG
  const overLimit = calcFurusatoPerson({ year: 2026, grossSalary: 7000000, donation: base.furusatoLimit + 50000 });
  assert.equal(overLimit.isOk, false);
  assert.ok(overLimit.actualSelfBurden > 2000);

  // Housing loan carryover capped at 97,500 when exceeding income tax
  const withLoan = calcFurusatoPerson({ year: 2026, grossSalary: 5000000, housingLoanDeduction: 400000 });
  assert.ok(withLoan.housingLoanRtCredit > 0 && withLoan.housingLoanRtCredit <= 97500);

  // Foreign tax credit
  const withForeign = calcFurusatoPerson({
    year: 2026,
    grossSalary: 10000000,
    sepDividend: 500000,
    foreignAdjustedIncome: 500000,
    foreignTaxPaid: 0,
  });
  assert.ok(withForeign.foreignCreditLimit > 0);
  assert.equal(withForeign.foreignTaxCredit, withForeign.foreignCreditLimit);
});

test("URL hash encode/decode round-trip preserves Japanese text and numbers", () => {
  const sample = {
    year: 2026,
    personA: { grossSalary: 7000000 },
    history: [{ person: "a", municipality: "北海道札幌市", amount: 15000, gift: "お米10kg" }],
  };
  const hash = encodeStateToHash(sample, "state");
  assert.ok(hash.startsWith("#state="));
  const decoded = decodeStateFromHash(hash, "state");
  assert.deepEqual(decoded, sample);
});

test("Bonus counts 3 and 4 apply per-payment pension cap and annual health cap correctly", () => {
  const rule2026 = getTaxRule(2026);
  // Monthly 500k (below caps) + bonus 2M x 3 times (= 6M annual bonus)
  // Pension bonus base: 1.5M x 3 = 4.5M; Health bonus base: capped at 5.73M annual
  const si3 = calcSocialInsurance(
    { salaryInputMode: "monthly", monthlySalary: 500000, bonusPerPayment: 2000000, bonusCount: 3 },
    rule2026
  );
  assert.equal(si3.bonusCount, 3);
  assert.equal(si3.bonusAnnual, 6000000);
  assert.equal(si3.pensionBaseAnnual, 500000 * 12 + 1500000 * 3);
  assert.equal(si3.healthBaseAnnual, 500000 * 12 + 5730000);

  // Bonus 1.6M x 4 times (= 6.4M annual bonus)
  const si4 = calcSocialInsurance(
    { salaryInputMode: "monthly", monthlySalary: 400000, bonusPerPayment: 1600000, bonusCount: 4 },
    rule2026
  );
  assert.equal(si4.bonusCount, 4);
  assert.equal(si4.bonusAnnual, 6400000);
  assert.equal(si4.pensionBaseAnnual, 400000 * 12 + 1500000 * 4);
  assert.equal(si4.healthBaseAnnual, 400000 * 12 + 5730000);
});

test("calcTakeHome supports direct monthly salary + bonus input mode", () => {
  // Equivalent to 7,000,000 annual with 4 months bonus across 2 payments:
  // monthly 437,500 x 12 = 5,250,000; bonus 875,000 x 2 = 1,750,000
  const byAnnual = calcTakeHome({ year: 2026, annualIncome: 7000000, bonusMonths: 4, bonusCount: 2 });
  const byMonthly = calcTakeHome({
    year: 2026,
    salaryInputMode: "monthly",
    monthlySalary: 437500,
    bonusPerPayment: 875000,
    bonusCount: 2,
  });
  assert.equal(byMonthly.annualIncome, 7000000);
  assert.equal(byMonthly.netIncome, byAnnual.netIncome);
  assert.equal(byMonthly.incomeTax.total, byAnnual.incomeTax.total);
  assert.equal(byMonthly.residentTax.total, byAnnual.residentTax.total);
  assert.equal(byMonthly.socialInsurance.employee.total, byAnnual.socialInsurance.employee.total);
  assert.match(byMonthly.traceGroups[0].steps[0].label, /直接入力/);
});

test("fmtInputInt and parseNumberInput handle commas, full-width digits, signs, and yen marks", () => {
  assert.equal(fmtInputInt(7000000), "7,000,000");
  assert.equal(fmtInputInt(-500000), "-500,000");
  assert.equal(fmtInputInt(0), "0");
  assert.equal(fmtInputInt(NaN), "0");

  assert.equal(parseNumberInput("7,000,000"), 7000000);
  assert.equal(parseNumberInput("７，０００，０００円"), 7000000);
  assert.equal(parseNumberInput("¥1,234,567"), 1234567);
  assert.equal(parseNumberInput("－５００，０００"), -500000);
  assert.equal(parseNumberInput("", 42), 42);
  assert.equal(parseNumberInput("-", 0), 0);
});
