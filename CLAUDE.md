# CLAUDE.md

## 專案概述

**花卉電商網站後端** — Express 4 + SQLite (better-sqlite3) + EJS，提供 REST API 與伺服器渲染頁面。JWT (HS256) 認證，同步資料庫操作，無 ORM 層。

## 常用指令

```bash
# 啟動開發伺服器（需分兩個 terminal）
node server.js              # 啟動伺服器（port 3001）
npm run dev:css             # 監聽 Tailwind CSS 變更（輸出 public/css/output.css）

# 測試
npm test                    # 執行全部測試（依序，不可並行）
npx vitest run tests/auth.test.js   # 執行單一測試檔

# 建置 / 工具
npm run css:build           # Tailwind CSS 壓縮輸出（production）
npm run openapi             # 從 JSDoc 產生 openapi.json
```

**環境變數**：複製 `.env.example` 為 `.env`；`JWT_SECRET` 為必填，伺服器啟動時若缺少會直接 `process.exit(1)`。

## 關鍵規則

- **API 回應格式一律為** `{ data, error, message }`，不允許例外
- **測試必須依序執行**（`fileParallelism: false`），因為所有測試共用同一個 `database.sqlite`；不可加 `--parallel`
- **購物車雙重認證**：`dualAuth` middleware 優先驗證 `Authorization: Bearer <JWT>`，失敗則退回 `X-Session-Id` header；若兩者都無則回 401
- **建立訂單為 transaction 操作**：原子性地建立訂單、寫入 order_items、扣庫存、清空購物車，任一失敗皆回滾
- 功能開發使用 `docs/plans/` 記錄計畫；完成後移至 `docs/plans/archive/`

## 詳細文件

- [docs/README.md](./docs/README.md) — 項目介紹與快速開始
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — 架構、目錄結構、資料流
- [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) — 開發規範、命名規則
- [docs/FEATURES.md](./docs/FEATURES.md) — 功能列表與完成狀態
- [docs/TESTING.md](./docs/TESTING.md) — 測試規範與指南
- [docs/CHANGELOG.md](./docs/CHANGELOG.md) — 更新日誌
