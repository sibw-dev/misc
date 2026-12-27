/**
 * 計算ロジック可視化 UI コンポーネント（共通）
 * - 計算過程トレース（項目 / 計算式 / 実数値代入式 / 結果 / 備考）
 * - 計算の基礎テーブル群（給与所得控除・基礎控除・所得税速算表・住民税・生命保険料・社会保険料）
 *   該当行の自動ハイライト＋バッジ表示に対応
 *
 * CSP 準拠: インライン style 属性・インラインイベント属性は一切使用しない。
 */

import { escapeHtml, fmtNum, fmtPct, fmtYen } from "./format.js";

/**
 * 計算トレースグループ配列を描画する
 */
export function renderTraceGroups(container, traceGroups, { openAll = true } = {}) {
  if (!container) return;
  const html = (traceGroups || [])
    .map(
      (group) => `
      <details class="trace-group"${openAll ? " open" : ""}>
        <summary class="trace-group-summary">${escapeHtml(group.title)}<span class="trace-count">${group.steps.length}ステップ</span></summary>
        <div class="table-wrap">
          <table class="trace-table">
            <thead>
              <tr>
                <th class="col-left">項目</th>
                <th class="col-left">計算式（ルール）</th>
                <th class="col-left">実数値による計算過程</th>
                <th class="col-right">算出結果</th>
                <th class="col-left">備考</th>
              </tr>
            </thead>
            <tbody>
              ${group.steps
                .map(
                  (s) => `
                <tr>
                  <td class="col-left trace-label">${escapeHtml(s.label)}</td>
                  <td class="col-left trace-formula">${escapeHtml(s.formula)}</td>
                  <td class="col-left trace-detail"><code>${escapeHtml(s.detail)}</code></td>
                  <td class="col-right trace-result">${escapeHtml(s.result)}</td>
                  <td class="col-left trace-note">${escapeHtml(s.note || "")}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </details>`
    )
    .join("");
  container.innerHTML = html;
}

/**
 * 行インデックスに対するハイライト情報（CSSクラスとバッジ HTML）を返す
 * highlights 例: [{ index: 2, label: "本人", cls: "badge--person-a" }, { index: 2, label: "配偶者", cls: "badge--person-b" }]
 */
function buildRowHighlight(rowIndex, entries) {
  const hits = (entries || []).filter((e) => e && e.index === rowIndex);
  if (hits.length === 0) return { trClass: "", badgesHtml: "" };
  const trClass = hits.length > 1 ? " class=\"row-highlight row-highlight--both\"" : ` class="row-highlight ${hits[0].rowCls || ""}"`;
  const badgesHtml = hits
    .map((h) => `<span class="badge badge--inline ${escapeHtml(h.badgeCls || "")}">${escapeHtml(h.label)}</span>`)
    .join(" ");
  return { trClass, badgesHtml };
}

/**
 * 選択年度の計算基礎テーブル群を描画する
 */
export function renderReferenceTables(container, rule, highlights = {}) {
  if (!container || !rule) return;

  const si = rule.socialInsurance;
  const rt = rule.residentTax;
  const li = rule.lifeInsurance;

  const statusBadge =
    rule.status === "projected"
      ? `<span class="badge badge--projected">予定/推計</span>`
      : `<span class="badge">確定</span>`;

  const salaryRows = rule.salaryDeduction.brackets
    .map((b, idx) => {
      const h = buildRowHighlight(idx, highlights.salaryDeduction);
      return `<tr${h.trClass}>
        <td class="col-left">${escapeHtml(b.label)} ${h.badgesHtml}</td>
        <td class="col-left">${escapeHtml(b.formulaLabel)}</td>
      </tr>`;
    })
    .join("");

  const itBasicRows = rule.incomeTax.basicDeductionBrackets
    .map((b, idx) => {
      const h = buildRowHighlight(idx, highlights.incomeBasicDeduction);
      return `<tr${h.trClass}>
        <td class="col-left">${escapeHtml(b.label)} ${h.badgesHtml}</td>
        <td class="col-right">${fmtYen(b.amount)}</td>
        <td class="col-left">${escapeHtml(b.note || "")}</td>
      </tr>`;
    })
    .join("");

  const itRateRows = rule.incomeTax.brackets
    .map((b, idx) => {
      const h = buildRowHighlight(idx, highlights.incomeTaxBracket);
      return `<tr${h.trClass}>
        <td class="col-left">${escapeHtml(b.label)} ${h.badgesHtml}</td>
        <td class="col-right">${fmtPct(b.rate, 0)}</td>
        <td class="col-right">${fmtYen(b.deduction)}</td>
      </tr>`;
    })
    .join("");

  const rtBasicRows = rt.basicDeductionBrackets
    .map((b, idx) => {
      const h = buildRowHighlight(idx, highlights.residentBasicDeduction);
      return `<tr${h.trClass}>
        <td class="col-left">${escapeHtml(b.label)} ${h.badgesHtml}</td>
        <td class="col-right">${fmtYen(b.amount)}</td>
        <td class="col-left">${escapeHtml(b.note || "")}</td>
      </tr>`;
    })
    .join("");

  const liItRows = li.incomeTaxBrackets
    .map(
      (b) => `<tr>
        <td class="col-left">${escapeHtml(b.label)}</td>
        <td class="col-left">${escapeHtml(b.formulaLabel)}</td>
      </tr>`
    )
    .join("");

  const liRtRows = li.residentTaxBrackets
    .map(
      (b) => `<tr>
        <td class="col-left">${escapeHtml(b.label)}</td>
        <td class="col-left">${escapeHtml(b.formulaLabel)}</td>
      </tr>`
    )
    .join("");

  const includeLifeTable = Boolean(highlights.includeLifeTable);

  container.innerHTML = `
    <div class="ref-meta-bar">
      <span>適用年度: <strong>${rule.year}年（${escapeHtml(rule.era)}）</strong> ${statusBadge}</span>
      <span class="ref-summary">${escapeHtml(rule.summary)}</span>
    </div>
    <div class="ref-grid">
      <div class="ref-card">
        <h4 class="ref-title">給与所得控除テーブル（${rule.year}年）</h4>
        <div class="table-wrap">
          <table class="ref-table">
            <thead><tr><th class="col-left">給与等の収入金額</th><th class="col-left">給与所得控除額</th></tr></thead>
            <tbody>${salaryRows}</tbody>
          </table>
        </div>
        <p class="panel-note">※ 660万円未満は 4,000円単位で切り捨てた収入額を適用。所得金額調整控除: ${
          rule.incomeAdjustmentDeduction.enabled
            ? "給与850万円超〜1,000万円 × 10%（上限15万円）"
            : `${rule.year}年は制度導入前（2020年以降）`
        }。</p>
      </div>

      <div class="ref-card">
        <h4 class="ref-title">所得税 速算表（課税所得金額）</h4>
        <div class="table-wrap">
          <table class="ref-table">
            <thead><tr><th class="col-left">課税される所得金額</th><th class="col-right">税率</th><th class="col-right">控除額</th></tr></thead>
            <tbody>${itRateRows}</tbody>
          </table>
        </div>
        <p class="panel-note">※ 復興特別所得税率: <strong>${fmtPct(rule.incomeTax.reconstructionSurtaxRate, 1)}</strong>（算出所得税に乗算）。分離課税（上場株式等）: <strong>${fmtPct(rule.incomeTax.separateTaxRate, 0)}</strong>。</p>
      </div>

      <div class="ref-card">
        <h4 class="ref-title">所得税 基礎控除テーブル（${rule.year}年）</h4>
        <div class="table-wrap">
          <table class="ref-table">
            <thead><tr><th class="col-left">合計所得金額</th><th class="col-right">基礎控除額</th><th class="col-left">内訳・区分</th></tr></thead>
            <tbody>${itBasicRows}</tbody>
          </table>
        </div>
      </div>

      <div class="ref-card">
        <h4 class="ref-title">住民税 基礎控除・税率（${rule.year}年・東京23区標準）</h4>
        <div class="table-wrap">
          <table class="ref-table">
            <thead><tr><th class="col-left">合計所得金額</th><th class="col-right">基礎控除額</th><th class="col-left">備考</th></tr></thead>
            <tbody>${rtBasicRows}</tbody>
          </table>
        </div>
        <div class="table-wrap ref-subtable">
          <table class="ref-table">
            <tbody>
              <tr><td class="col-left">所得割（区市町村 / 都道府県）</td><td class="col-right">${fmtPct(rt.municipalRate, 0)} / ${fmtPct(rt.prefecturalRate, 0)}（計 10%）</td></tr>
              <tr><td class="col-left">均等割（区市町村 / 都道府県）</td><td class="col-right">${fmtYen(rt.municipalPerCapita)} / ${fmtYen(rt.prefecturalPerCapita)}</td></tr>
              <tr><td class="col-left">森林環境税（国税・住民税同時徴収）</td><td class="col-right">${fmtYen(rt.forestTax)}</td></tr>
              <tr><td class="col-left">調整控除（基礎控除の人的控除差）</td><td class="col-right">${fmtYen(rt.adjustmentDeduction.baseHumanDiff)} × 5%（2,500万超は0円）</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="ref-card">
        <h4 class="ref-title">社会保険料率・上限額（${rule.year}年・協会けんぽ東京）</h4>
        <div class="table-wrap">
          <table class="ref-table">
            <thead><tr><th class="col-left">項目</th><th class="col-right">労使合計</th><th class="col-right">本人負担</th><th class="col-right">上限（月 / 賞与）</th></tr></thead>
            <tbody>
              <tr>
                <td class="col-left">健康保険</td>
                <td class="col-right">${fmtPct(si.healthRate, 2)}</td>
                <td class="col-right">${fmtPct(si.healthRate / 2, 3)}</td>
                <td class="col-right">${fmtNum(si.healthCapMonth)} / 年${fmtNum(si.healthCapBonusAnnual)}</td>
              </tr>
              <tr>
                <td class="col-left">厚生年金</td>
                <td class="col-right">${fmtPct(si.pensionRate, 2)}</td>
                <td class="col-right">${fmtPct(si.pensionRate / 2, 3)}</td>
                <td class="col-right">${fmtNum(si.pensionCapMonth)} / 回${fmtNum(si.pensionCapBonusPerPayment)}</td>
              </tr>
              <tr>
                <td class="col-left">介護保険（40歳以上）</td>
                <td class="col-right">${fmtPct(si.nursingRate, 2)}</td>
                <td class="col-right">${fmtPct(si.nursingRate / 2, 3)}</td>
                <td class="col-right">健保上限に準拠</td>
              </tr>
              <tr>
                <td class="col-left">子ども・子育て支援金</td>
                <td class="col-right">${fmtPct(si.childSupportRate, 2)}</td>
                <td class="col-right">${fmtPct(si.childSupportRate / 2, 3)}</td>
                <td class="col-right">${si.childSupportRate > 0 ? "健保上限に準拠" : "導入前"}</td>
              </tr>
              <tr>
                <td class="col-left">雇用保険（一般事業）</td>
                <td class="col-right">${fmtPct(si.employmentEmployeeRate + si.employmentEmployerRate, 2)}</td>
                <td class="col-right">${fmtPct(si.employmentEmployeeRate, 2)}</td>
                <td class="col-right">上限なし</td>
              </tr>
              <tr>
                <td class="col-left">子ども・子育て拠出金</td>
                <td class="col-right">${fmtPct(si.childContributionRate, 2)}</td>
                <td class="col-right">0.000%（事業主のみ）</td>
                <td class="col-right">厚年上限に準拠</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      ${
        includeLifeTable
          ? `<div class="ref-card">
              <h4 class="ref-title">生命保険料控除（新制度）換算テーブル</h4>
              <div class="table-wrap">
                <table class="ref-table">
                  <thead><tr><th class="col-left">年間支払保険料（所得税・各上限4万/計12万）</th><th class="col-left">控除額の計算式</th></tr></thead>
                  <tbody>${liItRows}</tbody>
                </table>
              </div>
              <div class="table-wrap ref-subtable">
                <table class="ref-table">
                  <thead><tr><th class="col-left">年間支払保険料（住民税・各上限2.8万/計7万）</th><th class="col-left">控除額の計算式</th></tr></thead>
                  <tbody>${liRtRows}</tbody>
                </table>
              </div>
            </div>`
          : ""
      }
    </div>
  `;
}
