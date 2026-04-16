# Changelog

所有版本的重要變更均記錄於此。

格式依據 [Keep a Changelog](https://keepachangelog.com/zh-TW/1.0.0/)，版本號遵循 [Semantic Versioning](https://semver.org/)。

---

## [Unreleased]

### Added

- **綠界 ECPay AIO 金流串接**（信用卡付款）
  - `src/utils/ecpay.js`：CheckMacValue SHA256 計算、timing-safe 驗證、QueryTradeInfo V5 API 呼叫（使用 Node.js 內建 `https` 模組，無需新增套件相依）
  - `src/routes/paymentRoutes.js`：三個新端點
    - `POST /api/payment/create`：組裝 ECPay AIO 表單參數（含 CheckMacValue），回傳給前端自動 submit
    - `GET /api/payment/verify/:orderId`：呼叫 QueryTradeInfo 驗證付款結果，依 TradeStatus 更新訂單狀態
    - `POST /api/payment/return`：ReturnURL 接收端點（本地端不會收到呼叫，預留供公開部署使用）
  - `app.js` 新增 `/api/payment` 路由掛載

- **orders 資料表新增兩個欄位**
  - `merchant_trade_no TEXT`：ECPay 特店交易編號（由 order_no 移除連字號產生，發起付款時寫入）
  - `ecpay_trade_no TEXT`：ECPay 交易流水號（付款成功後寫入，退款時使用）
  - 以 `ALTER TABLE ... ADD COLUMN` + try/catch 安全遷移，不破壞既有資料

### Changed

- **訂單詳情頁（`views/pages/order-detail.ejs` + `public/js/pages/order-detail.js`）**
  - 移除「付款成功」/「付款失敗」模擬按鈕，改為「前往綠界付款」單一按鈕
  - 新增 `goToEcpay()`：呼叫 `/api/payment/create` 後動態建立 `<form>` submit 至 ECPay
  - 新增 `verifyPayment()`：呼叫 `/api/payment/verify/:orderId`，依回傳狀態顯示付款結果
  - `onMounted` 自動偵測 URL `?ecpay=done`（ECPay 導回後的標記），觸發 `verifyPayment()`，並以 `history.replaceState` 清除 query string 避免重整重複查詢
  - 新增「正在確認付款結果」載入提示（verifying 狀態）

- **本地端架構說明**：因 localhost 無法接收 ECPay ReturnURL（Server-to-Server Notify），改以「前端主動查詢 QueryTradeInfo」取代伺服器回調驗證

---

## [1.0.0] - 2026-04-13

### 新增

**後端 API**
- `POST /api/auth/register`：用戶註冊，含 email 格式驗證、密碼長度驗證、重複 email 檢查，成功回傳 JWT
- `POST /api/auth/login`：用戶登入，回傳 JWT（HS256，7 天有效期）
- `GET /api/auth/profile`：查詢登入用戶資料（需 Bearer JWT）
- `GET /api/products`：公開商品列表，支援 `page` / `limit` 分頁（上限 100 筆/頁）
- `GET /api/products/:id`：公開商品詳情
- `GET /api/cart`：查看購物車（支援 JWT 或 X-Session-Id 雙模式認證）
- `POST /api/cart`：加入商品到購物車（重複商品自動累加數量，含庫存上限檢查）
- `PATCH /api/cart/:itemId`：修改購物車商品數量（含庫存上限檢查）
- `DELETE /api/cart/:itemId`：移除購物車項目
- `POST /api/orders`：從購物車建立訂單（transaction 原子操作：扣庫存 + 清購物車）
- `GET /api/orders`：查詢自己的訂單列表
- `GET /api/orders/:id`：查詢訂單詳情（含 order_items）
- `PATCH /api/orders/:id/pay`：模擬付款（action: success/fail，僅限 pending 訂單）
- `GET /api/admin/products`：後台商品列表（需 admin role）
- `POST /api/admin/products`：新增商品（需 admin role）
- `PUT /api/admin/products/:id`：編輯商品（需 admin role，partial update）
- `DELETE /api/admin/products/:id`：刪除商品（需 admin role，pending 訂單中的商品拒絕刪除）
- `GET /api/admin/orders`：後台訂單列表，支援分頁與 status 篩選（需 admin role）
- `GET /api/admin/orders/:id`：後台訂單詳情，含 user 資訊（需 admin role）

**頁面路由**
- `/`：商品首頁
- `/products/:id`：商品詳情頁
- `/cart`：購物車頁
- `/checkout`：結帳頁
- `/login`：登入頁
- `/orders`：我的訂單列表頁
- `/orders/:id`：訂單詳情頁
- `/admin/products`：後台商品管理頁
- `/admin/orders`：後台訂單管理頁

**Middleware**
- `authMiddleware`：Bearer JWT 驗證（含 DB 存在性查詢）
- `adminMiddleware`：role=admin 權限檢查
- `sessionMiddleware`：X-Session-Id header 解析
- `errorHandler`：全域錯誤捕獲，防止內部細節洩漏

**資料庫**
- SQLite（better-sqlite3）搭配 WAL 模式、外鍵約束啟用
- 5 張資料表：users, products, cart_items, orders, order_items
- 啟動自動 seed：管理員帳號（admin@hexschool.com）+ 8 件花卉商品

**前端**
- Tailwind CSS v4（input.css → output.css）
- EJS 雙 layout 系統（front.ejs, admin.ejs）
- pageScript 機制：各頁面獨立載入對應 JS

**測試**
- Vitest + supertest 整合測試，6 個測試檔案
- 強制依序執行（fileParallelism: false）
- 測試工具函式：getAdminToken(), registerUser()

**工具**
- `npm run openapi`：從 JSDoc 產生 openapi.json（swagger-jsdoc，OpenAPI 3.0.3）
- `npm run css:build`：Tailwind CSS 壓縮輸出
