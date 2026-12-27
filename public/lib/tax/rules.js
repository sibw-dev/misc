/**
 * 税制・社会保険料 世代管理ルール定義（2015〜2029年）
 *
 * ビルド不要のネイティブ ES Module。ブラウザ・Node.js 両対応（DOM 非依存）。
 * 将来の税制・料率改定時は本ファイルのみを更新してください。
 */

export const SUPPORTED_YEARS = Array.from({ length: 15 }, (_, i) => 2015 + i);
export const DEFAULT_YEAR = 2026;

/**
 * 所得税 超過累進税率（速算表・2015〜2029年共通）
 * 国税庁 No.2260「所得税の税率」
 */
const INCOME_TAX_BRACKETS_STD = [
  { min: 0, max: 1950000, rate: 0.05, deduction: 0, label: "195万円以下" },
  { min: 1950001, max: 3300000, rate: 0.10, deduction: 97500, label: "195万円超 330万円以下" },
  { min: 3300001, max: 6950000, rate: 0.20, deduction: 427500, label: "330万円超 695万円以下" },
  { min: 6950001, max: 9000000, rate: 0.23, deduction: 636000, label: "695万円超 900万円以下" },
  { min: 9000001, max: 18000000, rate: 0.33, deduction: 1536000, label: "900万円超 1,800万円以下" },
  { min: 18000001, max: 40000000, rate: 0.40, deduction: 2796000, label: "1,800万円超 4,000万円以下" },
  { min: 40000001, max: Infinity, rate: 0.45, deduction: 4796000, label: "4,000万円超" },
];

/**
 * 給与所得控除テーブル（世代別）
 * 国税庁 No.1410「給与所得控除」
 */
const SALARY_DEDUCTION_TABLES = {
  "2015": [
    { min: 0, max: 1625000, rate: 0, fixed: 650000, label: "162.5万円以下", formulaLabel: "一律 650,000円" },
    { min: 1625001, max: 1800000, rate: 0.40, fixed: 0, label: "162.5万円超 180万円以下", formulaLabel: "収入 × 40%" },
    { min: 1800001, max: 3600000, rate: 0.30, fixed: 180000, label: "180万円超 360万円以下", formulaLabel: "収入 × 30% + 180,000円" },
    { min: 3600001, max: 6600000, rate: 0.20, fixed: 540000, label: "360万円超 660万円以下", formulaLabel: "収入 × 20% + 540,000円" },
    { min: 6600001, max: 10000000, rate: 0.10, fixed: 1200000, label: "660万円超 1,000万円以下", formulaLabel: "収入 × 10% + 1,200,000円" },
    { min: 10000001, max: 15000000, rate: 0.05, fixed: 1700000, label: "1,000万円超 1,500万円以下", formulaLabel: "収入 × 5% + 1,700,000円" },
    { min: 15000001, max: Infinity, rate: 0, fixed: 2450000, label: "1,500万円超", formulaLabel: "上限 2,450,000円" },
  ],
  "2016": [
    { min: 0, max: 1625000, rate: 0, fixed: 650000, label: "162.5万円以下", formulaLabel: "一律 650,000円" },
    { min: 1625001, max: 1800000, rate: 0.40, fixed: 0, label: "162.5万円超 180万円以下", formulaLabel: "収入 × 40%" },
    { min: 1800001, max: 3600000, rate: 0.30, fixed: 180000, label: "180万円超 360万円以下", formulaLabel: "収入 × 30% + 180,000円" },
    { min: 3600001, max: 6600000, rate: 0.20, fixed: 540000, label: "360万円超 660万円以下", formulaLabel: "収入 × 20% + 540,000円" },
    { min: 6600001, max: 10000000, rate: 0.10, fixed: 1200000, label: "660万円超 1,000万円以下", formulaLabel: "収入 × 10% + 1,200,000円" },
    { min: 10000001, max: 12000000, rate: 0.05, fixed: 1700000, label: "1,000万円超 1,200万円以下", formulaLabel: "収入 × 5% + 1,700,000円" },
    { min: 12000001, max: Infinity, rate: 0, fixed: 2300000, label: "1,200万円超", formulaLabel: "上限 2,300,000円" },
  ],
  "2017_2019": [
    { min: 0, max: 1625000, rate: 0, fixed: 650000, label: "162.5万円以下", formulaLabel: "一律 650,000円" },
    { min: 1625001, max: 1800000, rate: 0.40, fixed: 0, label: "162.5万円超 180万円以下", formulaLabel: "収入 × 40%" },
    { min: 1800001, max: 3600000, rate: 0.30, fixed: 180000, label: "180万円超 360万円以下", formulaLabel: "収入 × 30% + 180,000円" },
    { min: 3600001, max: 6600000, rate: 0.20, fixed: 540000, label: "360万円超 660万円以下", formulaLabel: "収入 × 20% + 540,000円" },
    { min: 6600001, max: 10000000, rate: 0.10, fixed: 1200000, label: "660万円超 1,000万円以下", formulaLabel: "収入 × 10% + 1,200,000円" },
    { min: 10000001, max: Infinity, rate: 0, fixed: 2200000, label: "1,000万円超", formulaLabel: "上限 2,200,000円" },
  ],
  "2020_2024": [
    { min: 0, max: 1625000, rate: 0, fixed: 550000, label: "162.5万円以下", formulaLabel: "一律 550,000円" },
    { min: 1625001, max: 1800000, rate: 0.40, fixed: -100000, label: "162.5万円超 180万円以下", formulaLabel: "収入 × 40% - 100,000円" },
    { min: 1800001, max: 3600000, rate: 0.30, fixed: 80000, label: "180万円超 360万円以下", formulaLabel: "収入 × 30% + 80,000円" },
    { min: 3600001, max: 6600000, rate: 0.20, fixed: 440000, label: "360万円超 660万円以下", formulaLabel: "収入 × 20% + 440,000円" },
    { min: 6600001, max: 8500000, rate: 0.10, fixed: 1100000, label: "660万円超 850万円以下", formulaLabel: "収入 × 10% + 1,100,000円" },
    { min: 8500001, max: Infinity, rate: 0, fixed: 1950000, label: "850万円超", formulaLabel: "上限 1,950,000円" },
  ],
  "2025": [
    { min: 0, max: 1900000, rate: 0, fixed: 650000, label: "190万円以下", formulaLabel: "一律 650,000円" },
    { min: 1900001, max: 3600000, rate: 0.30, fixed: 80000, label: "190万円超 360万円以下", formulaLabel: "収入 × 30% + 80,000円" },
    { min: 3600001, max: 6600000, rate: 0.20, fixed: 440000, label: "360万円超 660万円以下", formulaLabel: "収入 × 20% + 440,000円" },
    { min: 6600001, max: 8500000, rate: 0.10, fixed: 1100000, label: "660万円超 850万円以下", formulaLabel: "収入 × 10% + 1,100,000円" },
    { min: 8500001, max: Infinity, rate: 0, fixed: 1950000, label: "850万円超", formulaLabel: "上限 1,950,000円" },
  ],
  "2026_2027": [
    { min: 0, max: 2200000, rate: 0, fixed: 740000, label: "220万円以下", formulaLabel: "一律 740,000円（本則69万＋時限特例5万）" },
    { min: 2200001, max: 3600000, rate: 0.30, fixed: 80000, label: "220万円超 360万円以下", formulaLabel: "収入 × 30% + 80,000円" },
    { min: 3600001, max: 6600000, rate: 0.20, fixed: 440000, label: "360万円超 660万円以下", formulaLabel: "収入 × 20% + 440,000円" },
    { min: 6600001, max: 8500000, rate: 0.10, fixed: 1100000, label: "660万円超 850万円以下", formulaLabel: "収入 × 10% + 1,100,000円" },
    { min: 8500001, max: Infinity, rate: 0, fixed: 1950000, label: "850万円超", formulaLabel: "上限 1,950,000円" },
  ],
  "2028_2029": [
    { min: 0, max: 2033333, rate: 0, fixed: 690000, label: "203万3,333円以下", formulaLabel: "一律 690,000円（本則予定）" },
    { min: 2033334, max: 3600000, rate: 0.30, fixed: 80000, label: "203万3,333円超 360万円以下", formulaLabel: "収入 × 30% + 80,000円" },
    { min: 3600001, max: 6600000, rate: 0.20, fixed: 440000, label: "360万円超 660万円以下", formulaLabel: "収入 × 20% + 440,000円" },
    { min: 6600001, max: 8500000, rate: 0.10, fixed: 1100000, label: "660万円超 850万円以下", formulaLabel: "収入 × 10% + 1,100,000円" },
    { min: 8500001, max: Infinity, rate: 0, fixed: 1950000, label: "850万円超", formulaLabel: "上限 1,950,000円" },
  ],
};

/**
 * 所得税 基礎控除テーブル（世代別）
 * 国税庁 No.1199「基礎控除」および令和7・8年度税制改正
 */
const INCOME_BASIC_DEDUCTION_TABLES = {
  "2015_2019": [
    { min: 0, max: Infinity, amount: 380000, base: 380000, special: 0, label: "所得制限なし", note: "一律 38万円" },
  ],
  "2020_2024": [
    { min: 0, max: 24000000, amount: 480000, base: 480000, special: 0, label: "2,400万円以下", note: "本則 48万円" },
    { min: 24000001, max: 24500000, amount: 320000, base: 320000, special: 0, label: "2,400万円超 2,450万円以下", note: "逓減" },
    { min: 24500001, max: 25000000, amount: 160000, base: 160000, special: 0, label: "2,450万円超 2,500万円以下", note: "逓減" },
    { min: 25000001, max: Infinity, amount: 0, base: 0, special: 0, label: "2,500万円超", note: "適用なし" },
  ],
  "2025": [
    { min: 0, max: 1320000, amount: 950000, base: 580000, special: 370000, label: "132万円以下", note: "本則58万＋恒久加算37万" },
    { min: 1320001, max: 3360000, amount: 880000, base: 580000, special: 300000, label: "132万円超 336万円以下", note: "本則58万＋特例加算30万" },
    { min: 3360001, max: 4890000, amount: 680000, base: 580000, special: 100000, label: "336万円超 489万円以下", note: "本則58万＋特例加算10万" },
    { min: 4890001, max: 6550000, amount: 630000, base: 580000, special: 50000, label: "489万円超 655万円以下", note: "本則58万＋特例加算5万" },
    { min: 6550001, max: 23500000, amount: 580000, base: 580000, special: 0, label: "655万円超 2,350万円以下", note: "本則 58万円" },
    { min: 23500001, max: 24000000, amount: 480000, base: 480000, special: 0, label: "2,350万円超 2,400万円以下", note: "逓減" },
    { min: 24000001, max: 24500000, amount: 320000, base: 320000, special: 0, label: "2,400万円超 2,450万円以下", note: "逓減" },
    { min: 24500001, max: 25000000, amount: 160000, base: 160000, special: 0, label: "2,450万円超 2,500万円以下", note: "逓減" },
    { min: 25000001, max: Infinity, amount: 0, base: 0, special: 0, label: "2,500万円超", note: "適用なし" },
  ],
  "2026_2027": [
    { min: 0, max: 4890000, amount: 1040000, base: 620000, special: 420000, label: "489万円以下", note: "本則62万＋時限特例42万" },
    { min: 4890001, max: 6550000, amount: 670000, base: 620000, special: 50000, label: "489万円超 655万円以下", note: "本則62万＋時限特例5万" },
    { min: 6550001, max: 23500000, amount: 620000, base: 620000, special: 0, label: "655万円超 2,350万円以下", note: "本則 62万円" },
    { min: 23500001, max: 24000000, amount: 480000, base: 480000, special: 0, label: "2,350万円超 2,400万円以下", note: "逓減" },
    { min: 24000001, max: 24500000, amount: 320000, base: 320000, special: 0, label: "2,400万円超 2,450万円以下", note: "逓減" },
    { min: 24500001, max: 25000000, amount: 160000, base: 160000, special: 0, label: "2,450万円超 2,500万円以下", note: "逓減" },
    { min: 25000001, max: Infinity, amount: 0, base: 0, special: 0, label: "2,500万円超", note: "適用なし" },
  ],
  "2028_2029": [
    { min: 0, max: 1320000, amount: 990000, base: 620000, special: 370000, label: "132万円以下", note: "本則62万＋恒久加算37万（予定）" },
    { min: 1320001, max: 23500000, amount: 620000, base: 620000, special: 0, label: "132万円超 2,350万円以下", note: "本則 62万円（予定）" },
    { min: 23500001, max: 24000000, amount: 480000, base: 480000, special: 0, label: "2,350万円超 2,400万円以下", note: "逓減" },
    { min: 24000001, max: 24500000, amount: 320000, base: 320000, special: 0, label: "2,400万円超 2,450万円以下", note: "逓減" },
    { min: 24500001, max: 25000000, amount: 160000, base: 160000, special: 0, label: "2,450万円超 2,500万円以下", note: "逓減" },
    { min: 25000001, max: Infinity, amount: 0, base: 0, special: 0, label: "2,500万円超", note: "適用なし" },
  ],
};

/**
 * 住民税 基礎控除テーブル（世代別）
 */
const RESIDENT_BASIC_DEDUCTION_TABLES = {
  "2015_2019": [
    { min: 0, max: Infinity, amount: 330000, label: "所得制限なし", note: "一律 33万円" },
  ],
  "2020_2029": [
    { min: 0, max: 24000000, amount: 430000, label: "2,400万円以下", note: "本則 43万円" },
    { min: 24000001, max: 24500000, amount: 290000, label: "2,400万円超 2,450万円以下", note: "逓減" },
    { min: 24500001, max: 25000000, amount: 150000, label: "2,450万円超 2,500万円以下", note: "逓減" },
    { min: 25000001, max: Infinity, amount: 0, label: "2,500万円超", note: "適用なし" },
  ],
};

/**
 * 生命保険料控除（新制度）換算式
 */
const LIFE_INSURANCE_STD = {
  categoryMaxIncomeTax: 40000,
  totalMaxIncomeTax: 120000,
  categoryMaxResidentTax: 28000,
  totalMaxResidentTax: 70000,
  incomeTaxBrackets: [
    { min: 0, max: 20000, rate: 1, fixed: 0, label: "20,000円以下", formulaLabel: "支払保険料の全額" },
    { min: 20001, max: 40000, rate: 0.5, fixed: 10000, label: "20,000円超 40,000円以下", formulaLabel: "支払額 × 1/2 + 10,000円" },
    { min: 40001, max: 80000, rate: 0.25, fixed: 20000, label: "40,000円超 80,000円以下", formulaLabel: "支払額 × 1/4 + 20,000円" },
    { min: 80001, max: Infinity, rate: 0, fixed: 40000, label: "80,000円超", formulaLabel: "一律 40,000円" },
  ],
  residentTaxBrackets: [
    { min: 0, max: 12000, rate: 1, fixed: 0, label: "12,000円以下", formulaLabel: "支払保険料の全額" },
    { min: 12001, max: 32000, rate: 0.5, fixed: 6000, label: "12,000円超 32,000円以下", formulaLabel: "支払額 × 1/2 + 6,000円" },
    { min: 32001, max: 56000, rate: 0.25, fixed: 14000, label: "32,000円超 56,000円以下", formulaLabel: "支払額 × 1/4 + 14,000円" },
    { min: 56001, max: Infinity, rate: 0, fixed: 28000, label: "56,000円超", formulaLabel: "一律 28,000円" },
  ],
};

/**
 * 社会保険料率・標準報酬上限の年度別生データ（協会けんぽ東京・一般事業前提）
 */
const YEAR_SPECS = [
  {
    year: 2015, era: "平成27年", status: "confirmed",
    summary: "給与所得控除上限245万円・基礎控除38万/33万",
    si: { pensionCapMonth: 620000, pensionRate: 0.1783, healthRate: 0.0997, nursingRate: 0.0158, empEE: 0.0030, empER: 0.0060, childContrib: 0.0015, childSupport: 0 },
  },
  {
    year: 2016, era: "平成28年", status: "confirmed",
    summary: "給与所得控除上限230万円に引下げ",
    si: { pensionCapMonth: 620000, pensionRate: 0.1818, healthRate: 0.0996, nursingRate: 0.0158, empEE: 0.0030, empER: 0.0060, childContrib: 0.0020, childSupport: 0 },
  },
  {
    year: 2017, era: "平成29年", status: "confirmed",
    summary: "給与所得控除上限220万円・厚生年金18.30%固定完了",
    si: { pensionCapMonth: 620000, pensionRate: 0.1830, healthRate: 0.0991, nursingRate: 0.0165, empEE: 0.0030, empER: 0.0060, childContrib: 0.0023, childSupport: 0 },
  },
  {
    year: 2018, era: "平成30年", status: "confirmed",
    summary: "子ども・子育て拠出金率 0.29%",
    si: { pensionCapMonth: 620000, pensionRate: 0.1830, healthRate: 0.0990, nursingRate: 0.0157, empEE: 0.0030, empER: 0.0060, childContrib: 0.0029, childSupport: 0 },
  },
  {
    year: 2019, era: "令和元年", status: "confirmed",
    summary: "介護保険料率 1.73%・拠出金率 0.34%",
    si: { pensionCapMonth: 620000, pensionRate: 0.1830, healthRate: 0.0990, nursingRate: 0.0173, empEE: 0.0030, empER: 0.0060, childContrib: 0.0034, childSupport: 0 },
  },
  {
    year: 2020, era: "令和2年", status: "confirmed",
    summary: "給与所得控除10万引下げ＆上限195万／基礎控除48万(2,400万超逓減)／所得金額調整控除新設／厚生年金上限65万",
    si: { pensionCapMonth: 650000, pensionRate: 0.1830, healthRate: 0.0987, nursingRate: 0.0179, empEE: 0.0030, empER: 0.0060, childContrib: 0.0036, childSupport: 0 },
  },
  {
    year: 2021, era: "令和3年", status: "confirmed",
    summary: "介護保険料率 1.80%・健康保険料率 9.84%",
    si: { pensionCapMonth: 650000, pensionRate: 0.1830, healthRate: 0.0984, nursingRate: 0.0180, empEE: 0.0030, empER: 0.0060, childContrib: 0.0036, childSupport: 0 },
  },
  {
    year: 2022, era: "令和4年", status: "confirmed",
    summary: "雇用保険(事業主) 0.65%・介護保険料率 1.64%",
    si: { pensionCapMonth: 650000, pensionRate: 0.1830, healthRate: 0.0981, nursingRate: 0.0164, empEE: 0.0030, empER: 0.0065, childContrib: 0.0036, childSupport: 0 },
  },
  {
    year: 2023, era: "令和5年", status: "confirmed",
    summary: "健康保険10.00%・介護1.82%・雇用保険(本人0.60%/事業主0.90%)",
    si: { pensionCapMonth: 650000, pensionRate: 0.1830, healthRate: 0.1000, nursingRate: 0.0182, empEE: 0.0060, empER: 0.0090, childContrib: 0.0036, childSupport: 0 },
  },
  {
    year: 2024, era: "令和6年", status: "confirmed",
    summary: "森林環境税1,000円導入（均等割5,000円→4,000円＋森林環境税1,000円）",
    si: { pensionCapMonth: 650000, pensionRate: 0.1830, healthRate: 0.0998, nursingRate: 0.0160, empEE: 0.0060, empER: 0.0095, childContrib: 0.0036, childSupport: 0 },
  },
  {
    year: 2025, era: "令和7年", status: "confirmed",
    summary: "給与所得控除最低65万・基礎控除58万＋低中所得加算(最大95万)・雇用保険(本人0.55%/事業主0.90%)",
    si: { pensionCapMonth: 650000, pensionRate: 0.1830, healthRate: 0.0991, nursingRate: 0.0159, empEE: 0.0055, empER: 0.0090, childContrib: 0.0036, childSupport: 0 },
  },
  {
    year: 2026, era: "令和8年", status: "confirmed",
    summary: "令和8年度改正（給与所得控除74万・基礎控除最大104万＝178万円の壁）・子ども子育て支援金0.23%新設",
    si: { pensionCapMonth: 650000, pensionRate: 0.1830, healthRate: 0.0985, nursingRate: 0.0162, empEE: 0.0050, empER: 0.0085, childContrib: 0.0036, childSupport: 0.0023 },
  },
  {
    year: 2027, era: "令和9年", status: "projected",
    statusNote: "厚生年金月額上限を68万円へ段階引上げ予定。各種料率・税制特例は2026年水準を仮置きしています。",
    summary: "【予定】厚生年金月額上限 68万円・時限特例2年目（基礎控除最大104万/給与控除74万）",
    si: { pensionCapMonth: 680000, pensionRate: 0.1830, healthRate: 0.0985, nursingRate: 0.0162, empEE: 0.0050, empER: 0.0085, childContrib: 0.0036, childSupport: 0.0023 },
  },
  {
    year: 2028, era: "令和10年", status: "projected",
    statusNote: "厚生年金月額上限を71万円へ段階引上げ予定。時限特例終了後の本則（基礎控除62万/給与控除69万）を仮置きしています。",
    summary: "【予定】厚生年金月額上限 71万円・時限特例終了後の本則（予定）",
    si: { pensionCapMonth: 710000, pensionRate: 0.1830, healthRate: 0.0985, nursingRate: 0.0162, empEE: 0.0050, empER: 0.0085, childContrib: 0.0036, childSupport: 0.0023 },
  },
  {
    year: 2029, era: "令和11年", status: "projected",
    statusNote: "厚生年金月額上限を75万円へ段階引上げ予定。各種料率は2026年水準を仮置きしています。",
    summary: "【予定】厚生年金月額上限 75万円・時限特例終了後の本則（予定）",
    si: { pensionCapMonth: 750000, pensionRate: 0.1830, healthRate: 0.0985, nursingRate: 0.0162, empEE: 0.0050, empER: 0.0085, childContrib: 0.0036, childSupport: 0.0023 },
  },
];

function buildYearRule(spec) {
  const y = spec.year;
  const salaryKey =
    y === 2015 ? "2015" :
    y === 2016 ? "2016" :
    y <= 2019 ? "2017_2019" :
    y <= 2024 ? "2020_2024" :
    y === 2025 ? "2025" :
    y <= 2027 ? "2026_2027" : "2028_2029";

  const basicKey =
    y <= 2019 ? "2015_2019" :
    y <= 2024 ? "2020_2024" :
    y === 2025 ? "2025" :
    y <= 2027 ? "2026_2027" : "2028_2029";

  const resBasicKey = y <= 2019 ? "2015_2019" : "2020_2029";
  const hasForestTax = y >= 2024;

  return {
    year: y,
    era: spec.era,
    status: spec.status,
    statusNote: spec.statusNote || "",
    summary: spec.summary,
    socialInsurance: {
      pensionCapMonth: spec.si.pensionCapMonth,
      pensionCapBonusPerPayment: 1500000,
      healthCapMonth: 1390000,
      healthCapBonusAnnual: 5730000,
      pensionRate: spec.si.pensionRate,
      healthRate: spec.si.healthRate,
      nursingRate: spec.si.nursingRate,
      employmentEmployeeRate: spec.si.empEE,
      employmentEmployerRate: spec.si.empER,
      childContributionRate: spec.si.childContrib,
      childSupportRate: spec.si.childSupport,
    },
    salaryDeduction: {
      roundingStep: 4000,
      roundingThreshold: 6600000,
      brackets: SALARY_DEDUCTION_TABLES[salaryKey],
    },
    incomeAdjustmentDeduction:
      y >= 2020
        ? { enabled: true, threshold: 8500000, capIncome: 10000000, rate: 0.10, maxDeduction: 150000 }
        : { enabled: false, threshold: 8500000, capIncome: 10000000, rate: 0, maxDeduction: 0 },
    incomeTax: {
      brackets: INCOME_TAX_BRACKETS_STD,
      reconstructionSurtaxRate: 0.021,
      basicDeductionBrackets: INCOME_BASIC_DEDUCTION_TABLES[basicKey],
      separateTaxRate: 0.15,
    },
    residentTax: {
      municipalRate: 0.06,
      prefecturalRate: 0.04,
      separateTaxRate: 0.05,
      municipalPerCapita: hasForestTax ? 3000 : 3500,
      prefecturalPerCapita: hasForestTax ? 1000 : 1500,
      forestTax: hasForestTax ? 1000 : 0,
      basicDeductionBrackets: RESIDENT_BASIC_DEDUCTION_TABLES[resBasicKey],
      adjustmentDeduction: {
        maxTotalIncome: 25000000,
        baseHumanDiff: 50000,
        rate: 0.05,
      },
      housingLoanResidentCap: {
        rate: 0.05,
        maxAmount: 97500,
      },
    },
    lifeInsurance: LIFE_INSURANCE_STD,
    furusato: {
      selfBurden: 2000,
      basicRate: 0.10,
      specialCapRatio: 0.20,
    },
  };
}

export const TAX_RULES = Object.freeze(
  Object.fromEntries(YEAR_SPECS.map((spec) => [spec.year, buildYearRule(spec)]))
);

export function getTaxRule(year) {
  const num = Number(year);
  const rule = TAX_RULES[num];
  if (!rule) {
    throw new RangeError(`未対応の年度です: ${year}（対応範囲: ${SUPPORTED_YEARS[0]}〜${SUPPORTED_YEARS[SUPPORTED_YEARS.length - 1]}年）`);
  }
  return rule;
}

export const COMMON_SOURCES = [
  { label: "国税庁 No.1410 給与所得控除", url: "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1410.htm" },
  { label: "国税庁 No.1199 基礎控除", url: "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1199.htm" },
  { label: "国税庁 No.2260 所得税の税率", url: "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm" },
  { label: "国税庁 No.1140 生命保険料控除", url: "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1140.htm" },
  { label: "協会けんぽ 東京支部 保険料額表", url: "https://www.kyoukaikenpo.or.jp/g7/cat330/sb3150/" },
  { label: "協会けんぽ 介護保険料率の推移", url: "https://www.kyoukaikenpo.or.jp/g7/cat330/1995-298/" },
  { label: "日本年金機構 厚生年金保険料額表", url: "https://www.nenkin.go.jp/service/kounen/hokenryo/ryogaku/ryogakuhyo/20200825.html" },
  { label: "厚生労働省 雇用保険料率について", url: "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html" },
  { label: "総務省 ふるさと納税ポータルサイト（控除額の計算）", url: "https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/mechanism/deduction.html" },
];

export const CHANGELOG = [
  { date: "2026-12-27", item: "共通計算エンジン", target: "2015〜2029年", content: "所得税・住民税・給与所得控除・基礎控除・社会保険料を単一モジュールに統合し世代管理化。令和8年度改正（給与控除74万・基礎控除最大104万）・子ども子育て支援金折半・調整控除・区/都民税別100円切捨を反映。", sourceUrl: "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1199.htm" },
  { date: "2026-03-06", item: "健康保険料率・支援金", target: "2026年", content: "協会けんぽ東京 9.85%、介護保険 1.62%、子ども・子育て支援金 0.23%（労使折半）、雇用保険 0.50%/0.85%（一般事業）を反映。", sourceUrl: "https://www.kyoukaikenpo.or.jp/g7/cat330/sb3150/r08/r8ryougakuhyou3gatukara/" },
  { date: "2025-12-20", item: "給与所得控除・基礎控除・社保", target: "2025年", content: "令和7年分改正（給与所得控除最低65万円、基礎控除58万円＋低中所得加算最大95万円）。健保9.91%・介護1.59%・雇用0.55%/0.90%を反映。", sourceUrl: "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1410.htm" },
  { date: "2024-12-26", item: "森林環境税・社保", target: "2024年", content: "均等割5,000円→4,000円＋森林環境税1,000円へ変更。健保9.98%・介護1.60%を反映。", sourceUrl: "https://www.kyoukaikenpo.or.jp/g7/cat330/1995-298/" },
  { date: "2023-09-16", item: "社保料率履歴", target: "2015〜2023年", content: "協会けんぽ東京・厚生年金・介護保険・雇用保険・子ども子育て拠出金の過去料率推移を収録。", sourceUrl: "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html" },
];
