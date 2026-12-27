#!/usr/bin/env python3
"""Fetch and parse METI/ANRE oil_daily.pdf into JSON and CSV artifacts."""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import unicodedata
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
META_PATH = ROOT / "data" / "oil_metadata.json"
RAW_STORE_PATH = ROOT / "data" / "oil_daily.json"
PUBLIC_DIR = ROOT / "public" / "oil-reserve"
OUT_JSON_PATH = PUBLIC_DIR / "data.json"
OUT_CSV_PATH = PUBLIC_DIR / "daily.csv"

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

HEADER_RE = re.compile(
    r"令和\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日\s*[（(]\s*(?:(\d+)\s*年\s*)?(\d+)\s*月\s*(\d+)\s*日\s*時点\s*[）)]"
)
NATIONAL_RE = re.compile(r"国家備蓄\s*(\d+)\s*日?分")
PRIVATE_RE = re.compile(r"民間備蓄\s*(\d+)\s*日?分")
JOINT_RE = re.compile(r"産油国共同備蓄\s*(\d+)\s*日?分")
TOTAL_RE = re.compile(r"合計\s*(\d+)\s*日?分")

JST = timezone(timedelta(hours=9))


def download_pdf(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    if not data.startswith(b"%PDF"):
        raise ValueError(f"Downloaded content is not a valid PDF ({len(data)} bytes)")
    return data


def resolve_as_of_date(pub_year: int, pub_month: int, as_of_year_str: str | None, as_of_month: int, as_of_day: int) -> date:
    if as_of_year_str:
        year = int(as_of_year_str)
    else:
        year = pub_year
        if as_of_month > pub_month and (as_of_month - pub_month) > 6:
            year -= 1
    return date(year, as_of_month, as_of_day)


def parse_pdf_bytes(pdf_bytes: bytes) -> list[dict]:
    reader = PdfReader(io.BytesIO(pdf_bytes))
    chunks: list[str] = []
    for page in reader.pages:
        text = page.extract_text(extraction_mode="layout") or ""
        chunks.append(unicodedata.normalize("NFKC", text))
    full_text = "\n".join(chunks)

    matches = list(HEADER_RE.finditer(full_text))
    if not matches:
        raise ValueError("No dated reserve headers found in PDF text")

    records: dict[str, dict] = {}
    for idx, match in enumerate(matches):
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(full_text)
        block = full_text[start:end]

        pub_year = 2018 + int(match.group(1))
        pub_month = int(match.group(2))
        pub_day = int(match.group(3))
        as_of_date = resolve_as_of_date(
            pub_year,
            pub_month,
            match.group(4),
            int(match.group(5)),
            int(match.group(6)),
        )
        pub_date = date(pub_year, pub_month, pub_day)

        nat = NATIONAL_RE.search(block)
        prv = PRIVATE_RE.search(block)
        jnt = JOINT_RE.search(block)
        tot = TOTAL_RE.search(block)
        if not (nat and prv and jnt and tot):
            continue

        nat_v = int(nat.group(1))
        prv_v = int(prv.group(1))
        jnt_v = int(jnt.group(1))
        tot_v = int(tot.group(1))

        key = as_of_date.isoformat()
        # PDF is ordered newest-published first; keep the first (most recent) entry per as-of date.
        if key not in records:
            records[key] = {
                "date": key,
                "published_date": pub_date.isoformat(),
                "national": nat_v,
                "private": prv_v,
                "joint": jnt_v,
                "total": tot_v,
            }

    if not records:
        raise ValueError("Parsed 0 reserve rows from PDF")

    return sorted(records.values(), key=lambda r: r["date"])


def obligation_for(d_iso: str, schedule: list[dict]) -> int:
    value = schedule[0]["days"]
    for item in schedule:
        if d_iso >= item["from"]:
            value = item["days"]
    return int(value)


def enrich_records(raw_records: list[dict], meta: dict) -> list[dict]:
    iea_ratio = float(meta["iea_ratio"])
    base_date = date.fromisoformat(meta["base_date"])
    base_total = int(meta["base_total"])
    base_depl_nat = base_date + timedelta(days=base_total)
    schedule = meta["obligation_schedule"]

    # Map each record's YYYY-MM to the last available record in that month (for monthly procurement anchor).
    month_end: dict[str, dict] = {}
    for rec in raw_records:
        month_end[rec["date"][:7]] = rec

    enriched: list[dict] = []
    for rec in raw_records:
        d = date.fromisoformat(rec["date"])
        nat = int(rec["national"])
        prv = int(rec["private"])
        jnt = int(rec["joint"])
        total = nat + prv + jnt

        iea_est_raw = total / iea_ratio
        iea_est = round(iea_est_raw)
        depl_iea = d + timedelta(days=iea_est)
        depl_nat = d + timedelta(days=total)
        depl_prv = d + timedelta(days=prv)

        row: dict = {
            "date": rec["date"],
            "published_date": rec["published_date"],
            "national": nat,
            "private": prv,
            "joint": jnt,
            "total": total,
            "pdf_total": int(rec["total"]),
            "iea_est": round(iea_est_raw, 1),
            "iea_est_int": iea_est,
            "obligation_days": obligation_for(rec["date"], schedule),
            "depletion_iea": depl_iea.isoformat(),
            "depletion_national": depl_nat.isoformat(),
            "depletion_private": depl_prv.isoformat(),
            "elapsed_days": None,
            "extended_days": None,
            "consumed_days": None,
            "procurement_rate": None,
            "monthly_procurement_rate": None,
        }

        if d >= base_date:
            elapsed = (d - base_date).days
            extended = (depl_nat - base_depl_nat).days
            row["elapsed_days"] = elapsed
            row["extended_days"] = extended
            row["consumed_days"] = base_total - total
            if elapsed > 0:
                row["procurement_rate"] = round(extended / elapsed, 4)

            # Previous calendar month anchor
            prev_month_last = d.replace(day=1) - timedelta(days=1)
            prev_key = prev_month_last.strftime("%Y-%m")
            anchor = month_end.get(prev_key)
            if anchor:
                anchor_d = date.fromisoformat(anchor["date"])
                anchor_depl = anchor_d + timedelta(days=int(anchor["national"]) + int(anchor["private"]) + int(anchor["joint"]))
                days_diff = (d - anchor_d).days
                if days_diff > 0:
                    row["monthly_procurement_rate"] = round((depl_nat - anchor_depl).days / days_diff, 4)

        enriched.append(row)

    return enriched


def write_csv(rows: list[dict], path: Path) -> None:
    headers = [
        "date",
        "published_date",
        "national",
        "private",
        "joint",
        "total",
        "iea_est",
        "obligation_days",
        "depletion_iea",
        "depletion_national",
        "depletion_private",
        "elapsed_days",
        "extended_days",
        "consumed_days",
        "procurement_rate",
        "monthly_procurement_rate",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=headers, extrasaction="ignore", lineterminator="\n")
    writer.writeheader()
    for row in rows:
        out = dict(row)
        out["iea_est"] = row["iea_est_int"]
        writer.writerow(out)
    path.write_text(buf.getvalue(), encoding="utf-8", newline="\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pdf", type=Path, help="Read local PDF instead of downloading")
    args = parser.parse_args()

    meta = json.loads(META_PATH.read_text(encoding="utf-8"))

    if args.pdf:
        pdf_bytes = args.pdf.read_bytes()
    else:
        pdf_bytes = download_pdf(meta["source_url"])

    parsed = parse_pdf_bytes(pdf_bytes)

    # Merge with existing raw store to preserve historical entries if METI rotates old pages.
    merged: dict[str, dict] = {}
    if RAW_STORE_PATH.exists():
        for rec in json.loads(RAW_STORE_PATH.read_text(encoding="utf-8")):
            merged[rec["date"]] = rec
    for rec in parsed:
        merged[rec["date"]] = rec

    all_raw = sorted(merged.values(), key=lambda r: r["date"])
    RAW_STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
    RAW_STORE_PATH.write_text(
        json.dumps(all_raw, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )

    enriched = enrich_records(all_raw, meta)
    latest = enriched[-1] if enriched else None

    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "updated_at": datetime.now(JST).isoformat(timespec="seconds"),
        "source_name": meta["source_name"],
        "source_url": meta["source_url"],
        "iea_ratio": meta["iea_ratio"],
        "base_date": meta["base_date"],
        "base_total": meta["base_total"],
        "benchmarks": meta["benchmarks"],
        "releases": meta["releases"],
        "alt_procurement_sources": meta.get("alt_procurement_sources", []),
        "alt_procurement": meta["alt_procurement"],
        "latest": latest,
        "daily": enriched,
    }
    OUT_JSON_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    write_csv(enriched, OUT_CSV_PATH)

    print(
        f"Parsed {len(parsed)} rows from PDF; total stored: {len(all_raw)} "
        f"({all_raw[0]['date']} .. {all_raw[-1]['date']}, latest pub: {all_raw[-1]['published_date']})"
    )


if __name__ == "__main__":
    main()
