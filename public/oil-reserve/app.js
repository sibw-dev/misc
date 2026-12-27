(() => {
  "use strict";

  const COLORS = {
    national: "#22D3EE",
    private: "#38BDF8",
    joint: "#A78BFA",
    total: "#F1F5F9",
    iea: "#FBBF24",
    obligation: "#F87171",
    monthly: "#34D399",
    grid: "#1E3656",
    tick: "#94A3B8",
    bg: "#11223A",
  };

  let appData = null;
  let reserveChart = null;
  let procurementChart = null;
  let currentRange = "all";
  let sortKey = "date";
  let sortDir = "desc";

  function fmtDate(iso) {
    return iso ? iso.replace(/-/g, "/") : "—";
  }

  function fmtInt(n) {
    return n === null || n === undefined ? "—" : Number(n).toLocaleString("ja-JP");
  }

  function fmtPct(v, digits = 2) {
    if (v === null || v === undefined) return "—";
    return `${(v * 100).toFixed(digits)}%`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderMeta(data) {
    const strip = document.getElementById("meta-strip");
    const latest = data.latest;
    const parts = [
      `<span>最新時点: <strong>${fmtDate(latest.date)}</strong></span>`,
      `<span>公表日: <strong>${fmtDate(latest.published_date)}</strong></span>`,
      `<span>収録日数: <strong>${data.daily.length}日分</strong></span>`,
      `<span><a href="${escapeHtml(data.source_url)}" target="_blank" rel="noopener noreferrer">原資料 PDF ↗</a></span>`,
    ];
    strip.innerHTML = parts.join("");
    document.getElementById("iea-ratio-label").textContent = data.iea_ratio.toFixed(4);
  }

  function renderKpis(data) {
    const latest = data.latest;
    const prev = data.daily.length >= 2 ? data.daily[data.daily.length - 2] : null;
    const diff = (field) => {
      if (!prev || latest[field] === null || prev[field] === null) return "";
      const d = latest[field] - prev[field];
      if (d === 0) return "前日比 ±0";
      return `前日比 ${d > 0 ? "+" : ""}${d}`;
    };

    const items = [
      { label: "合計（国家基準）", value: latest.total, unit: "日", sub: diff("total"), accent: true },
      { label: "IEA 基準推計", value: latest.iea_est_int, unit: "日", sub: `${latest.iea_est.toFixed(1)} 日 (${diff("iea_est_int")})`, accent: true },
      { label: "今日から原油輸入が途絶えた場合に備蓄が無くなる日（IEA基準）", value: fmtDate(latest.depletion_iea), unit: "", sub: `国家基準: ${fmtDate(latest.depletion_national)}`, small: true },
      { label: "累積調達率 / 当月調達率", value: fmtPct(latest.procurement_rate, 1), unit: "", sub: `当月: ${fmtPct(latest.monthly_procurement_rate, 1)}`, small: true },
      { label: "国家備蓄", value: latest.national, unit: "日", sub: diff("national") },
      { label: "民間備蓄", value: latest.private, unit: "日", sub: `${diff("private")} / 義務 ${latest.obligation_days} 日` },
      { label: "産油国共同備蓄", value: latest.joint, unit: "日", sub: diff("joint") },
      { label: "経過日数 / 延長日数", value: `${fmtInt(latest.elapsed_days)}`, unit: "日", sub: `延長 +${fmtInt(latest.extended_days)} 日 / 消費 ${fmtInt(latest.consumed_days)} 日`, small: true },
    ];

    const grid = document.getElementById("kpi-grid");
    grid.innerHTML = items
      .map(
        (item) => `
        <div class="kpi-card${item.accent ? " kpi-card--accent" : ""}">
          <p class="kpi-label">${escapeHtml(item.label)}</p>
          <p class="kpi-value${item.small ? " kpi-value--sm" : ""}">${escapeHtml(item.value)}${item.unit ? `<span class="kpi-unit">${escapeHtml(item.unit)}</span>` : ""}</p>
          <p class="kpi-sub">${escapeHtml(item.sub)}</p>
        </div>`
      )
      .join("");
  }

  function sliceByRange(rows, range) {
    if (range === "all") return rows;
    const n = Number(range);
    return rows.slice(-n);
  }

  function baseChartOptions(yTitle) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          labels: { color: COLORS.tick, boxWidth: 12, font: { family: "JetBrains Mono, monospace", size: 11 } },
        },
        tooltip: {
          backgroundColor: "#0B192C",
          borderColor: COLORS.grid,
          borderWidth: 1,
          titleColor: "#F1F5F9",
          bodyColor: "#CBD5E1",
          titleFont: { family: "JetBrains Mono, monospace" },
          bodyFont: { family: "JetBrains Mono, monospace" },
        },
      },
      scales: {
        x: {
          ticks: { color: COLORS.tick, maxRotation: 0, autoSkip: true, maxTicksLimit: 10, font: { family: "JetBrains Mono, monospace", size: 11 } },
          grid: { color: "rgba(30, 54, 86, 0.5)" },
        },
        y: {
          title: { display: true, text: yTitle, color: COLORS.tick, font: { size: 11 } },
          ticks: { color: COLORS.tick, font: { family: "JetBrains Mono, monospace", size: 11 } },
          grid: { color: "rgba(30, 54, 86, 0.7)" },
        },
      },
    };
  }

  function renderReserveChart(data, range) {
    const rows = sliceByRange(data.daily, range);
    const labels = rows.map((r) => r.date.slice(5).replace("-", "/"));
    const ctx = document.getElementById("reserve-chart").getContext("2d");

    if (reserveChart) reserveChart.destroy();
    reserveChart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          { label: "合計(国家基準)", data: rows.map((r) => r.total), borderColor: COLORS.total, borderWidth: 2, pointRadius: 0, tension: 0.1 },
          { label: "IEA基準推計", data: rows.map((r) => r.iea_est_int), borderColor: COLORS.iea, borderWidth: 2, pointRadius: 0, tension: 0.1 },
          { label: "国家備蓄", data: rows.map((r) => r.national), borderColor: COLORS.national, borderWidth: 1.75, pointRadius: 0, tension: 0.1 },
          { label: "民間備蓄", data: rows.map((r) => r.private), borderColor: COLORS.private, borderWidth: 1.75, pointRadius: 0, tension: 0.1 },
          { label: "産油国共同備蓄", data: rows.map((r) => r.joint), borderColor: COLORS.joint, borderWidth: 1.5, pointRadius: 0, tension: 0.1 },
          { label: "民間義務日数", data: rows.map((r) => r.obligation_days), borderColor: COLORS.obligation, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, stepped: true },
        ],
      },
      options: baseChartOptions("日"),
    });
  }

  function renderProcurementChart(data) {
    const monthlyMap = new Map();
    for (const row of data.daily) {
      if (row.monthly_procurement_rate === null) continue;
      const ym = row.date.slice(0, 7);
      monthlyMap.set(ym, row);
    }

    const monthlyRows = Array.from(monthlyMap.entries());
    const altByYm = new Map();
    for (const a of data.alt_procurement || []) {
      const m = String(a.month).match(/(\d+)/);
      if (m) {
        altByYm.set(`2026-${m[1].padStart(2, "0")}`, a);
      }
    }

    const lastDate = data.latest ? data.latest.date : null;
    const labels = monthlyRows.map(([ym, r]) => {
      const base = ym.replace("-", "/");
      if (lastDate && r.date === lastDate && r.date.slice(8, 10) !== "31") {
        return `${base} (〜${r.date.slice(5).replace("-", "/")})`;
      }
      return base;
    });

    const ctx = document.getElementById("procurement-chart").getContext("2d");
    const opts = baseChartOptions("%");
    opts.scales.y.suggestedMin = 0;
    opts.scales.y.suggestedMax = 150;
    opts.plugins.tooltip.callbacks = {
      label: (c) => {
        if (c.parsed.y === null || c.parsed.y === undefined) return `${c.dataset.label}: —`;
        if (c.dataset.label === "公表代替調達率（4〜11月）") {
          const ym = monthlyRows[c.dataIndex]?.[0];
          const alt = ym ? altByYm.get(ym) : null;
          if (alt) {
            return `${c.dataset.label}: ${c.parsed.y.toFixed(1)}%（${alt.status}・日量約 ${alt.daily_volume_10k_bbl} 万バレル）`;
          }
        }
        return `${c.dataset.label}: ${c.parsed.y.toFixed(1)}%`;
      },
    };

    if (procurementChart) procurementChart.destroy();
    procurementChart = new Chart(ctx, {
      data: {
        labels,
        datasets: [
          {
            type: "bar",
            label: "月次調達率",
            data: monthlyRows.map(([, r]) => +(r.monthly_procurement_rate * 100).toFixed(2)),
            backgroundColor: "rgba(52, 211, 153, 0.45)",
            borderColor: COLORS.monthly,
            borderWidth: 1.5,
            order: 3,
          },
          {
            type: "line",
            label: "累積調達率",
            data: monthlyRows.map(([, r]) => (r.procurement_rate === null ? null : +(r.procurement_rate * 100).toFixed(2))),
            borderColor: COLORS.national,
            backgroundColor: COLORS.national,
            borderWidth: 2.25,
            pointRadius: 4,
            pointHoverRadius: 6,
            tension: 0.15,
            order: 2,
          },
          {
            type: "line",
            label: "公表代替調達率（4〜11月）",
            data: monthlyRows.map(([ym]) => {
              const alt = altByYm.get(ym);
              return alt ? +(alt.rate * 100).toFixed(1) : null;
            }),
            borderColor: COLORS.iea,
            backgroundColor: COLORS.iea,
            borderWidth: 2,
            pointRadius: 5,
            pointHoverRadius: 7,
            spanGaps: false,
            order: 1,
          },
          {
            type: "line",
            label: "100% 目安",
            data: monthlyRows.map(() => 100),
            borderColor: COLORS.obligation,
            borderDash: [5, 4],
            borderWidth: 1.25,
            pointRadius: 0,
            order: 0,
          },
        ],
      },
      options: opts,
    });

    const altSourcesEl = document.getElementById("alt-sources");
    if (altSourcesEl && Array.isArray(data.alt_procurement_sources) && data.alt_procurement_sources.length) {
      const links = data.alt_procurement_sources
        .map((s) => `<a class="cell-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label)} ↗</a>`)
        .join(" ／ ");
      altSourcesEl.innerHTML = `公表代替調達率の出典: ${links}`;
    }
  }

  function renderSupplementaryTables(data) {
    const relBody = document.getElementById("releases-tbody");
    relBody.innerHTML = data.releases
      .map((r) => {
        const annShort = r.announced_date ? r.announced_date.slice(5).replace(/^0/, "").replace("-0", "/").replace("-", "/") : "";
        const relShort = r.date ? r.date.slice(5).replace(/^0/, "").replace("-0", "/").replace("-", "/") : "";
        const srcLinks = [];
        if (r.announced_url) {
          srcLinks.push(`<a class="cell-link" href="${escapeHtml(r.announced_url)}" target="_blank" rel="noopener noreferrer">発表(${annShort}) ↗</a>`);
        }
        if (r.url) {
          srcLinks.push(`<a class="cell-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">放出(${relShort}) ↗</a>`);
        }
        return `
          <tr>
            <td>${escapeHtml(r.round)}</td>
            <td>${fmtDate(r.date)}</td>
            <td>${fmtDate(r.announced_date)}</td>
            <td>${fmtInt(r.volume_kl)} kl</td>
            <td>${escapeHtml(r.duration_label)}</td>
            <td>${fmtInt(r.daily_consumption_kl)} kl</td>
            <td>${fmtInt(r.amount_oku_yen)} 億円</td>
            <td>${fmtInt(r.kl_per_oku_yen)} kl</td>
            <td>${fmtInt(r.yen_per_kl)} 円</td>
            <td>${srcLinks.join(" / ") || "—"}</td>
          </tr>`;
      })
      .join("");
  }

  function renderDailyTable() {
    if (!appData) return;
    const query = document.getElementById("search-input").value.trim().toLowerCase();
    const filtered = appData.daily.filter((r) => {
      if (!query) return true;
      return r.date.includes(query) || r.published_date.includes(query) || r.depletion_iea.includes(query);
    });

    const sorted = [...filtered].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });

    document.getElementById("row-count").textContent = sorted.length.toLocaleString("ja-JP");
    const tbody = document.getElementById("daily-tbody");
    tbody.innerHTML = sorted
      .map(
        (r) => `
        <tr>
          <td>${fmtDate(r.date)}</td>
          <td>${fmtDate(r.published_date)}</td>
          <td>${r.national}</td>
          <td>${r.private}</td>
          <td>${r.joint}</td>
          <td>${r.total}</td>
          <td>${r.iea_est_int}</td>
          <td>${r.obligation_days}</td>
          <td>${fmtDate(r.depletion_iea)}</td>
          <td>${fmtDate(r.depletion_national)}</td>
          <td>${fmtInt(r.elapsed_days)}</td>
          <td>${fmtInt(r.extended_days)}</td>
          <td>${fmtPct(r.procurement_rate)}</td>
          <td>${fmtPct(r.monthly_procurement_rate)}</td>
        </tr>`
      )
      .join("");
  }

  function bindControls() {
    document.querySelectorAll("[data-range]").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentRange = btn.getAttribute("data-range");
        document.querySelectorAll("[data-range]").forEach((b) => b.classList.remove("btn--active"));
        btn.classList.add("btn--active");
        if (appData) renderReserveChart(appData, currentRange);
      });
    });

    document.getElementById("search-input").addEventListener("input", renderDailyTable);

    document.querySelectorAll("th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.getAttribute("data-sort");
        if (sortKey === key) {
          sortDir = sortDir === "asc" ? "desc" : "asc";
        } else {
          sortKey = key;
          sortDir = key === "date" || key === "published_date" ? "desc" : "asc";
        }
        renderDailyTable();
      });
    });
  }

  async function init() {
    bindControls();
    try {
      const resp = await fetch("./data.json");
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      appData = await resp.json();
      renderMeta(appData);
      renderKpis(appData);
      renderReserveChart(appData, currentRange);
      renderProcurementChart(appData);
      renderSupplementaryTables(appData);
      renderDailyTable();
    } catch (err) {
      document.getElementById("dashboard-content").hidden = true;
      document.getElementById("error-container").hidden = false;
      document.getElementById("error-message").textContent = `データの読み込みに失敗しました: ${err.message}`;
    }
  }

  init();
})();
