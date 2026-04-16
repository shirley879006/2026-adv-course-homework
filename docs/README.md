# 花卉電商網站後端

台灣花卉電商平台的後端服務，提供完整的商品瀏覽、購物車、訂單管理 REST API，以及 EJS 伺服器渲染的消費者與後台管理介面。

## 技術棧

| 類別 | 技術 |
|---|---|
| 執行環境 | Node.js |
| Web 框架 | Express 4 |
| 資料庫 | SQLite（透過 better-sqlite3 同步 API） |
| 模板引擎 | EJS 5 |
| 認證 | JSON Web Token（HS256，有效期 7 天） |
| 密碼雜湊 | bcrypt |
| CSS | Tailwind CSS v4 |
| 測試 | Vitest + supertest |
| API 文件 | swagger-jsdoc（OpenAPI 3.0.3） |

## 快速開始

### 1. 安裝相依套件

```bash
npm install
```

### 2. 設定環境變數

```bash
cp .env.example .env
# 編輯 .env，至少填入 JWT_SECRET
```

### 3. 編譯 CSS

```bash
npm run css:build
```

### 4. 啟動伺服器

```bash
node server.js
# 伺服器啟動於 http://localhost:3001
```

開發時如需即時編譯 CSS，請在另一個 terminal 執行：

```bash
npm run dev:css
```

> **注意**：第一次啟動時 `src/database.js` 會自動建立 `database.sqlite`、建表、並 seed 管理員帳號（`admin@hexschool.com` / `12345678`）與 8 件花卉商品。

### 預設帳號

| 角色 | Email | 密碼 |
|---|---|---|
| 管理員 | admin@hexschool.com | 12345678 |

## 常用指令表

| 指令 | 說明 |
|---|---|
| `node server.js` | 啟動伺服器（port 3001） |
| `npm run dev:css` | 監聽 Tailwind CSS 變更 |
| `npm run css:build` | Tailwind CSS 壓縮輸出（production） |
| `npm test` | 執行全部測試（依序） |
| `npx vitest run tests/auth.test.js` | 執行單一測試檔 |
| `npm run openapi` | 從 JSDoc 產生 `openapi.json` |

## 文件索引

| 文件 | 說明 |
|---|---|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | 目錄結構、啟動流程、API 路由總覽、資料庫 Schema |
| [DEVELOPMENT.md](./DEVELOPMENT.md) | 開發規範、命名規則、新增 API 步驟、環境變數說明 |
| [FEATURES.md](./FEATURES.md) | 完整功能清單、行為描述、錯誤碼說明 |
| [TESTING.md](./TESTING.md) | 測試規範、執行順序、撰寫新測試指南 |
| [CHANGELOG.md](./CHANGELOG.md) | 版本更新日誌 |
| [plans/](./plans/) | 開發計畫（進行中） |
| [plans/archive/](./plans/archive/) | 已完成計畫歸檔 |

## 頁面路由

| 路徑 | 說明 |
|---|---|
| `/` | 商品首頁 |
| `/products/:id` | 商品詳情 |
| `/cart` | 購物車 |
| `/checkout` | 結帳 |
| `/login` | 登入 |
| `/orders` | 我的訂單列表 |
| `/orders/:id` | 訂單詳情 |
| `/admin/products` | 後台商品管理 |
| `/admin/orders` | 後台訂單管理 |
