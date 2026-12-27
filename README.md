# SIBW Misc

開発ブランド「**SIBW**」による実験・データ可視化・小規模ツールのまとめサイト（[https://misc.sibw.dev/](https://misc.sibw.dev/)）です。

## 公開コンテンツ

| パス | 内容 |
|---|---|
| `/` | 一覧ランディングページ |
| `/take-home/` | 手取り年収計算・世代別税社保シミュレーター（2015〜2029年、計算式・基礎テーブル可視化） |
| `/furusato/` | ふるさと納税 上限額・確定申告シミュレーター（共働き2名並列・ローカル保存・URL共有） |
| `/lib/tax/` | 両ページ共通の税制・社会保険料ルール（`rules.js`）と純粋計算エンジン（`engine.js`）・可視化UI（`trace-ui.js`） |
| `/oil-reserve/` | 石油備蓄の現況ダッシュボード（資源エネルギー庁 `oil_daily.pdf` より自動生成） |
| `/oil-reserve/data.json` | フロントエンド描画用 JSON |
| `/oil-reserve/daily.csv` | スプレッドシート `IMPORTDATA` 連携用 CSV |

## 更新パイプライン

1. GitHub Actions（`.github/workflows/update-oil-reserve.yml`）が毎日 17:00 JST（`0 8 * * *` UTC）および手動実行時に `scripts/fetch_oil_reserve.py` を実行。
2. 資源エネルギー庁の公開 PDF（`oil_daily.pdf`）から日次の備蓄日数データを抽出・正規化し、`data/oil_daily.json`・`public/oil-reserve/data.json`・`public/oil-reserve/daily.csv` を更新。
3. 差分がある場合のみ自動コミット＆Push され、Cloudflare Pages（Git 自動連携）が `public/` を配信。

## ローカル実行

```bash
python scripts/fetch_oil_reserve.py
```

ローカルに保存した PDF を使う場合:

```bash
python scripts/fetch_oil_reserve.py --pdf path/to/oil_daily.pdf
```

共通税制・社会保険料計算エンジンの単体テスト（Node.js 標準テストランナー・外部依存なし）:

```bash
node --test tests/tax-engine.test.mjs
```

## ライセンス

**Copyright (c) 2026 Kozzy (sibw.dev) — All Rights Reserved.**

詳細は [LICENSE](./LICENSE) を参照してください。同梱ライブラリ（Chart.js）および外部データの出典については [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) を参照してください。
