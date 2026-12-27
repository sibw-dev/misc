/**
 * 共通フォーマット・URLハッシュ共有ヘルパー
 * ブラウザ・Node.js 両対応（DOM 非依存）。
 */

export function fmtYen(value, { signed = false } = {}) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const rounded = Math.round(Number(value));
  const abs = Math.abs(rounded).toLocaleString("ja-JP");
  if (rounded < 0) return `-${abs}円`;
  if (signed && rounded > 0) return `+${abs}円`;
  return `${abs}円`;
}

export function fmtNum(value, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const n = Number(value);
  return n.toLocaleString("ja-JP", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtInputInt(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("ja-JP");
}

export function fmtMan(value, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const man = Number(value) / 10000;
  return `${man.toLocaleString("ja-JP", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}万円`;
}

export function fmtManCompact(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const man = Number(value) / 10000;
  if (Math.abs(man) >= 100 || Number.isInteger(Math.round(man * 10) / 10)) {
    return `${Math.round(man).toLocaleString("ja-JP")}万`;
  }
  return `${(Math.round(man * 10) / 10).toLocaleString("ja-JP")}万`;
}

export function fmtPct(ratio, digits = 2) {
  if (ratio === null || ratio === undefined || Number.isNaN(Number(ratio))) return "—";
  return `${(Number(ratio) * 100).toFixed(digits)}%`;
}

export function fmtDateYmd(year, dayOffset) {
  const base = new Date(Date.UTC(Number(year), 0, 1));
  base.setUTCDate(base.getUTCDate() + Math.floor(Number(dayOffset)));
  const y = base.getUTCFullYear();
  const m = String(base.getUTCMonth() + 1).padStart(2, "0");
  const d = String(base.getUTCDate()).padStart(2, "0");
  return `${y}/${m}/${d}`;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 状態を URL ハッシュ用 Base64URL 文字列にエンコードする（サーバー非送信）
 */
export function encodeStateToHash(obj, prefix = "state") {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return `#${prefix}=${b64}`;
}

/**
 * URL ハッシュ文字列から指定プレフィックスの状態を復元する
 */
export function decodeStateFromHash(hashString, prefix = "state") {
  if (!hashString || typeof hashString !== "string") return null;
  const cleaned = hashString.startsWith("#") ? hashString.slice(1) : hashString;
  const params = new URLSearchParams(cleaned);
  const raw = params.get(prefix);
  if (!raw) return null;
  try {
    const padded = raw.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(raw.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function parseNumberInput(value, fallback = 0) {
  if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
  const normalized = String(value ?? "")
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[－−―‐]/g, "-")
    .replace(/[,，\s円¥]/g, "");
  if (normalized === "" || normalized === "-") return fallback;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}
