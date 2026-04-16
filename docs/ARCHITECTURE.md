# 架構說明

## 目錄結構

```
.
├── app.js                        # Express app 建立、middleware 掛載、路由掛載（供測試 import）
├── server.js                     # 監聽 port；驗證 JWT_SECRET 後才啟動（不直接被測試 import）
├── generate-openapi.js           # 讀取所有路由 JSDoc，輸出 openapi.json
├── swagger-config.js             # swagger-jsdoc 設定（API title、servers、securitySchemes）
├── vitest.config.js              # 測試設定：強制依序執行、指定檔案順序
├── package.json
├── .env.example                  # 環境變數範本
├── database.sqlite               # SQLite 資料庫檔案（執行時自動建立，不進 git）
│
├── src/
│   ├── database.js               # 初始化 SQLite；建表 + seed；export db 實例（模組單例）
│   ├── middleware/
│   │   ├── authMiddleware.js     # 驗證 Bearer JWT，掛載 req.user = { userId, email, role }
│   │   ├── adminMiddleware.js    # 檢查 req.user.role === 'admin'，必須在 authMiddleware 之後
│   │   ├── sessionMiddleware.js  # 讀取 X-Session-Id header，掛載 req.sessionId
│   │   └── errorHandler.js      # 全域錯誤處理，防止洩漏 500 錯誤細節
│   ├── utils/
│   │   └── ecpay.js              # ECPay 工具函式：CheckMacValue 計算/驗證、QueryTradeInfo API 呼叫
│   └── routes/
│       ├── authRoutes.js         # POST /register、POST /login、GET /profile
│       ├── productRoutes.js      # GET /（分頁列表）、GET /:id（詳情）；公開，無需認證
│       ├── cartRoutes.js         # 購物車 CRUD；dualAuth（JWT 或 X-Session-Id）
│       ├── orderRoutes.js        # 建立訂單、查訂單列表/詳情、模擬付款；需 JWT
│       ├── paymentRoutes.js      # ECPay 金流：建立表單、驗證付款、ReturnURL 接收；需 JWT
│       ├── adminProductRoutes.js # 後台商品 CRUD；需 JWT + admin role
│       ├── adminOrderRoutes.js   # 後台訂單列表/詳情；需 JWT + admin role
│       └── pageRoutes.js         # EJS 頁面渲染路由（前台 + 後台）
│
├── views/
│   ├── layouts/
│   │   ├── front.ejs             # 消費者端 layout（header、footer、pageScript 注入）
│   │   └── admin.ejs             # 後台 layout（sidebar、admin-header）
│   ├── pages/
│   │   ├── index.ejs             # 首頁（pageScript: 'index'）
│   │   ├── product-detail.ejs    # 商品詳情（pageScript: 'product-detail'）
│   │   ├── cart.ejs              # 購物車（pageScript: 'cart'）
│   │   ├── checkout.ejs          # 結帳（pageScript: 'checkout'）
│   │   ├── login.ejs             # 登入（pageScript: 'login'）
│   │   ├── orders.ejs            # 訂單列表（pageScript: 'orders'）
│   │   ├── order-detail.ejs      # 訂單詳情（pageScript: 'order-detail'）
│   │   ├── 404.ejs               # 404 頁面
│   │   └── admin/
│   │       ├── products.ejs      # 後台商品管理（pageScript: 'admin-products'）
│   │       └── orders.ejs        # 後台訂單管理（pageScript: 'admin-orders'）
│   └── partials/
│       ├── head.ejs              # <head> 標籤（CSS 引用）
│       ├── header.ejs            # 前台導覽列
│       ├── footer.ejs            # 頁腳
│       ├── admin-header.ejs      # 後台頂部列
│       ├── admin-sidebar.ejs     # 後台側邊欄
│       └── notification.ejs      # Toast 通知容器
│
├── public/
│   ├── css/
│   │   ├── input.css             # Tailwind CSS 輸入檔
│   │   └── output.css            # 編譯後輸出（不進 git，需執行 css:build）
│   ├── js/
│   │   ├── api.js                # 共用 fetch 封裝（自動帶 JWT header）
│   │   ├── auth.js               # 登入/登出狀態管理
│   │   ├── header-init.js        # header 初始化（登入狀態 UI）
│   │   ├── notification.js       # Toast 通知邏輯
│   │   └── pages/                # 各頁面的 JavaScript（對應 pageScript 名稱）
│       ├── index.js
│       ├── product-detail.js
│       ├── cart.js
│       ├── checkout.js
│       ├── login.js
│       ├── orders.js
│       ├── order-detail.js
│       ├── admin-products.js
│       └── admin-orders.js
│
└── tests/
    ├── setup.js                  # getAdminToken()、registerUser() 共用工具
    ├── auth.test.js
    ├── products.test.js
    ├── cart.test.js
    ├── orders.test.js
    ├── adminProducts.test.js
    └── adminOrders.test.js
```

## 啟動流程

```
node server.js
  │
  ├─ 驗證 JWT_SECRET 存在（否則 process.exit(1)）
  ├─ require('./app')
  │    ├─ dotenv.config()
  │    ├─ require('./src/database')  ← 初始化 SQLite（建表 + seed）
  │    ├─ 建立 Express app
  │    ├─ 掛載 middleware（cors, json, urlencoded, sessionMiddleware）
  │    ├─ 掛載 API 路由（/api/auth, /api/admin/*, /api/products, /api/cart, /api/orders, /api/payment）
  │    ├─ 掛載 Page 路由（/）
  │    └─ 掛載 404 handler、errorHandler
  └─ app.listen(PORT)
```

**重要**：`app.js` 刻意獨立於 `server.js`，目的是讓測試可以直接 `require('./app')` 而不觸發 `listen()`，避免 port 衝突。

## API 路由總覽

| 方法 | 路徑 | 認證 | 說明 |
|---|---|---|---|
| POST | /api/auth/register | 無 | 註冊帳號，回傳 JWT |
| POST | /api/auth/login | 無 | 登入，回傳 JWT |
| GET | /api/auth/profile | Bearer JWT | 取得登入者資料 |
| GET | /api/products | 無 | 商品列表（分頁） |
| GET | /api/products/:id | 無 | 商品詳情 |
| GET | /api/cart | Bearer JWT 或 X-Session-Id | 查看購物車 |
| POST | /api/cart | Bearer JWT 或 X-Session-Id | 加入商品 |
| PATCH | /api/cart/:itemId | Bearer JWT 或 X-Session-Id | 修改數量 |
| DELETE | /api/cart/:itemId | Bearer JWT 或 X-Session-Id | 移除項目 |
| POST | /api/orders | Bearer JWT | 從購物車建立訂單 |
| GET | /api/orders | Bearer JWT | 自己的訂單列表 |
| GET | /api/orders/:id | Bearer JWT | 訂單詳情 |
| PATCH | /api/orders/:id/pay | Bearer JWT | 模擬付款（success/fail） |
| POST | /api/payment/create | Bearer JWT | 建立 ECPay AIO 付款表單參數 |
| GET | /api/payment/verify/:orderId | Bearer JWT | 向 ECPay 查詢並驗證付款狀態 |
| POST | /api/payment/return | 無（ECPay Server Notify） | 接收綠界付款結果通知（ReturnURL） |
| GET | /api/admin/products | Bearer JWT（admin） | 後台商品列表 |
| POST | /api/admin/products | Bearer JWT（admin） | 新增商品 |
| PUT | /api/admin/products/:id | Bearer JWT（admin） | 編輯商品 |
| DELETE | /api/admin/products/:id | Bearer JWT（admin） | 刪除商品 |
| GET | /api/admin/orders | Bearer JWT（admin） | 後台訂單列表（可篩狀態） |
| GET | /api/admin/orders/:id | Bearer JWT（admin） | 後台訂單詳情（含 user 資料） |

## 統一 API 回應格式

**所有 API 端點**一律回傳此結構，不允許直接回傳裸資料：

```json
{
  "data": <任意型別，錯誤時為 null>,
  "error": "<ERROR_CODE 字串，成功時為 null>",
  "message": "<說明文字>"
}
```

範例（成功）：
```json
{
  "data": { "id": "abc123", "name": "粉色玫瑰花束", "price": 1680 },
  "error": null,
  "message": "成功"
}
```

範例（失敗）：
```json
{
  "data": null,
  "error": "VALIDATION_ERROR",
  "message": "email、password、name 為必填欄位"
}
```

## 認證與授權機制

### authMiddleware（`src/middleware/authMiddleware.js`）

1. 讀取 `Authorization` header，要求格式為 `Bearer <token>`
2. 以 `jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] })` 驗證
3. **額外做一次 DB 查詢**：確認 `users` 表中此 userId 仍存在（防止已刪帳號的 token 繼續有效）
4. 驗證通過後掛載 `req.user = { userId, email, role }` 並呼叫 `next()`
5. 任何驗證失敗均回 `401 UNAUTHORIZED`

### adminMiddleware（`src/middleware/adminMiddleware.js`）

- 直接檢查 `req.user.role === 'admin'`
- **必須接在 authMiddleware 之後**，因為需要 `req.user` 存在
- 失敗回 `403 FORBIDDEN`

### dualAuth（`src/routes/cartRoutes.js`，購物車專用）

購物車允許未登入訪客操作，因此有特殊的雙模式認證邏輯：

```
請求進來
  ├─ 有 Authorization: Bearer <token>？
  │    ├─ 驗證成功 → req.user = {...}，繼續
  │    └─ 驗證失敗 → 立即回 401（不 fallback 到 session）
  └─ 無 Authorization header？
       ├─ req.sessionId 存在（來自 X-Session-Id header）→ 繼續
       └─ 兩者皆無 → 回 401
```

> **關鍵**：若 Authorization header 存在但 token 無效，dualAuth 不會 fallback 到 session，直接回 401。只有完全沒有 Authorization header 時才使用 session。

### JWT 規格

| 屬性 | 值 |
|---|---|
| 演算法 | HS256 |
| 有效期 | 7d（7 天） |
| Payload | `{ userId, email, role }` |
| Secret | 環境變數 `JWT_SECRET`（必填） |

### sessionMiddleware（`src/middleware/sessionMiddleware.js`）

- 全域掛載，讀取 `X-Session-Id` request header
- 有值則掛載 `req.sessionId`（字串）
- 不驗證格式或長度，前端自行管理 session ID 值

## 資料庫 Schema

### users

| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | TEXT | PRIMARY KEY | UUID v4 |
| email | TEXT | UNIQUE NOT NULL | 登入用 email |
| password_hash | TEXT | NOT NULL | bcrypt 雜湊（saltRounds=10，測試環境=1） |
| name | TEXT | NOT NULL | 顯示名稱 |
| role | TEXT | NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')) | 角色 |
| created_at | TEXT | NOT NULL DEFAULT datetime('now') | ISO 8601 字串 |

### products

| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | TEXT | PRIMARY KEY | UUID v4 |
| name | TEXT | NOT NULL | 商品名稱 |
| description | TEXT | — | 商品描述（可 NULL） |
| price | INTEGER | NOT NULL CHECK(price > 0) | 價格（新台幣整數） |
| stock | INTEGER | NOT NULL DEFAULT 0 CHECK(stock >= 0) | 庫存數量 |
| image_url | TEXT | — | 圖片 URL（可 NULL） |
| created_at | TEXT | NOT NULL DEFAULT datetime('now') | — |
| updated_at | TEXT | NOT NULL DEFAULT datetime('now') | PUT 時由程式碼更新 |

> `updated_at` 無 DB trigger，由 `adminProductRoutes.js` 的 PUT 路由使用 `datetime('now')` 手動更新。

### cart_items

| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | TEXT | PRIMARY KEY | UUID v4 |
| session_id | TEXT | — | 訪客模式的 session 識別碼（可 NULL） |
| user_id | TEXT | FK → users(id) | 登入用戶的 ID（可 NULL） |
| product_id | TEXT | NOT NULL, FK → products(id) | 商品 ID |
| quantity | INTEGER | NOT NULL DEFAULT 1 CHECK(quantity > 0) | 數量 |

> `session_id` 與 `user_id` 互斥：登入用戶使用 `user_id`，訪客使用 `session_id`。兩者皆可為 NULL（DB schema 不強制），由應用層程式碼控制。

### orders

| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | TEXT | PRIMARY KEY | UUID v4 |
| order_no | TEXT | UNIQUE NOT NULL | 格式：`ORD-YYYYMMDD-XXXXX`（5 碼大寫 UUID 前綴） |
| user_id | TEXT | NOT NULL, FK → users(id) | 訂購人 |
| recipient_name | TEXT | NOT NULL | 收件人姓名 |
| recipient_email | TEXT | NOT NULL | 收件人 Email |
| recipient_address | TEXT | NOT NULL | 收件地址 |
| total_amount | INTEGER | NOT NULL | 訂單總金額（新台幣） |
| status | TEXT | NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','failed')) | 付款狀態 |
| merchant_trade_no | TEXT | — | ECPay 特店交易編號（order_no 去連字號，發起付款時寫入） |
| ecpay_trade_no | TEXT | — | ECPay 交易流水號（TradeNo，付款成功後寫入，退款時使用） |
| created_at | TEXT | NOT NULL DEFAULT datetime('now') | — |

### order_items

| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | TEXT | PRIMARY KEY | UUID v4 |
| order_id | TEXT | NOT NULL, FK → orders(id) | 所屬訂單 |
| product_id | TEXT | NOT NULL | 商品 ID（快照用，未做 FK 約束） |
| product_name | TEXT | NOT NULL | 下單時的商品名稱快照 |
| product_price | INTEGER | NOT NULL | 下單時的商品價格快照 |
| quantity | INTEGER | NOT NULL | 數量 |

> `order_items` 儲存的是**下單當時**的商品名稱與價格快照，即使後來商品被修改或刪除，歷史訂單資料仍保持正確。

## 資料庫設定

```javascript
db.pragma('journal_mode = WAL');   // 提升讀取並行效能
db.pragma('foreign_keys = ON');    // 啟用外鍵約束
```

`better-sqlite3` 使用同步 API，無 Promise/callback，所有 DB 操作直接在路由 handler 中執行，無 ORM 層。

## EJS 頁面渲染機制

### layout 渲染流程

EJS 本身不支援 layout，本專案透過兩步驟手動實作：

```javascript
// pageRoutes.js 中的模式
res.render('pages/index', { title: '首頁', pageScript: 'index' }, (err, body) => {
  // body = 渲染後的頁面 HTML 片段
  res.render('layouts/front', { body, title: '首頁', pageScript: 'index' });
});
```

1. 先渲染 `pages/<page>.ejs` 得到 `body` 字串
2. 再以 `body` 作為變數傳入 `layouts/front.ejs`，layout 中以 `<%- body %>` 插入

### pageScript 機制

每個頁面傳入 `pageScript` 字串，layout 在 `</body>` 前插入對應的 JS 檔案：

```html
<!-- layouts/front.ejs 中 -->
<script src="/js/pages/<%= pageScript %>.js"></script>
```

這讓每個頁面只載入自己需要的 JavaScript，不做 bundle。

## Seed 資料

首次啟動（tables 為空時）自動 seed：

- **管理員帳號**：email 從 `ADMIN_EMAIL` 環境變數讀取（預設 `admin@hexschool.com`），密碼從 `ADMIN_PASSWORD` 讀取（預設 `12345678`）；只有 email 不存在時才新增
- **8 件花卉商品**：只有 products 表完全為空時才 seed（部分有商品時不補齊）
