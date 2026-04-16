# 功能清單

## 完成狀態總覽

| 功能模組 | 狀態 |
|---|---|
| 使用者認證（註冊/登入/查個人資料） | ✅ 已完成 |
| 商品列表與詳情（公開 API） | ✅ 已完成 |
| 購物車（訪客與登入雙模式） | ✅ 已完成 |
| 訂單建立（從購物車轉換） | ✅ 已完成 |
| 訂單查詢（列表與詳情） | ✅ 已完成 |
| 模擬付款流程（PATCH /api/orders/:id/pay） | ✅ 已完成 |
| **綠界 ECPay 金流串接（AIO 信用卡 + QueryTradeInfo 驗證）** | ✅ 已完成 |
| 後台商品管理（CRUD） | ✅ 已完成 |
| 後台訂單管理（列表/詳情/篩選） | ✅ 已完成 |
| 前台 EJS 頁面 | ✅ 已完成 |
| 後台 EJS 頁面 | ✅ 已完成 |
| OpenAPI 文件生成 | ✅ 已完成 |

---

## 1. 使用者認證

### 1.1 註冊（POST /api/auth/register）

**必填欄位**：`email`、`password`（最少 6 字元）、`name`

**業務邏輯**：
1. 驗證三個欄位皆存在
2. 以正規表達式驗證 email 格式（`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`）
3. 檢查密碼長度 ≥ 6
4. 查詢 DB 確認 email 未被使用
5. 以 `bcrypt.hashSync(password, 10)` 雜湊密碼（測試環境 saltRounds=1）
6. INSERT 新用戶，role 固定為 `'user'`
7. 簽發 JWT（HS256，7d），payload 包含 `userId`, `email`, `role`
8. 回傳 201，包含 `{ user: { id, email, name, role }, token }`

**錯誤碼**：

| HTTP | error | 觸發條件 |
|---|---|---|
| 400 | VALIDATION_ERROR | 缺少必填欄位 |
| 400 | VALIDATION_ERROR | email 格式不正確 |
| 400 | VALIDATION_ERROR | 密碼少於 6 字元 |
| 409 | CONFLICT | email 已被使用 |

### 1.2 登入（POST /api/auth/login）

**必填欄位**：`email`、`password`

**業務邏輯**：
1. 驗證兩個欄位皆存在
2. 查詢 DB 找 email 對應的用戶
3. `bcrypt.compareSync` 比對密碼雜湊
4. 成功則簽發新 JWT（7d）
5. 回傳 200，包含 `{ user: { id, email, name, role }, token }`

> 注意：email 不存在和密碼錯誤都回傳相同的錯誤訊息（`'Email 或密碼錯誤'`），不洩漏哪個欄位有誤。

**錯誤碼**：

| HTTP | error | 觸發條件 |
|---|---|---|
| 400 | VALIDATION_ERROR | 缺少 email 或 password |
| 401 | UNAUTHORIZED | email 不存在或密碼錯誤 |

### 1.3 查個人資料（GET /api/auth/profile）

**認證**：Bearer JWT（authMiddleware）

回傳 DB 中最新的用戶資料（`id`, `email`, `name`, `role`, `created_at`）；若 token 有效但用戶已被刪除，回 404。

---

## 2. 商品（公開，無需認證）

### 2.1 商品列表（GET /api/products）

**查詢參數**：

| 參數 | 型別 | 預設值 | 限制 |
|---|---|---|---|
| page | integer | 1 | 最小 1 |
| limit | integer | 10 | 最小 1，最大 100 |

**回傳**：
```json
{
  "data": {
    "products": [...],
    "pagination": {
      "total": 8,
      "page": 1,
      "limit": 10,
      "totalPages": 1
    }
  }
}
```

商品依 `created_at DESC` 排序（最新在前）。

### 2.2 商品詳情（GET /api/products/:id）

回傳完整商品資料（`id`, `name`, `description`, `price`, `stock`, `image_url`, `created_at`, `updated_at`）。

**錯誤碼**：404 NOT_FOUND（id 不存在）

---

## 3. 購物車（雙模式認證）

### 認證模式說明

購物車支援**兩種認證方式**，讓訪客不需要帳號也能加入商品：

- **登入模式**：帶 `Authorization: Bearer <JWT>`，商品存入 `cart_items.user_id`
- **訪客模式**：帶 `X-Session-Id: <任意字串>`，商品存入 `cart_items.session_id`

> **重要限制**：兩個模式的購物車是**完全隔離**的。用訪客 session 加入的商品，登入後不會自動合併到登入用戶的購物車。建立訂單時只能使用 **登入模式**（只讀取 `user_id` 的 cart_items）。

### 3.1 查看購物車（GET /api/cart）

回傳購物車所有項目及總金額：

```json
{
  "data": {
    "items": [
      {
        "id": "cart-item-uuid",
        "product_id": "product-uuid",
        "quantity": 2,
        "product": {
          "name": "粉色玫瑰花束",
          "price": 1680,
          "stock": 30,
          "image_url": "https://..."
        }
      }
    ],
    "total": 3360
  }
}
```

`total` 為即時計算：`Σ(product.price × quantity)`。

### 3.2 加入商品（POST /api/cart）

**必填欄位**：`productId`、`quantity`（選填，預設 1）

**累加邏輯**：若購物車中**已存在同一商品**，會將舊數量與新數量**相加**，而非覆蓋。庫存檢查基於相加後的總量。

**業務流程**：
1. 驗證 `productId` 存在
2. 驗證 `quantity` 為正整數
3. 查詢商品確認存在
4. 查詢此 session/user 的購物車是否已有此商品
5. 已有：新數量 = 舊 quantity + 新 quantity；若超庫存回 400
6. 未有：直接插入；若超庫存回 400

**錯誤碼**：

| HTTP | error | 觸發條件 |
|---|---|---|
| 400 | VALIDATION_ERROR | 缺少 productId |
| 400 | VALIDATION_ERROR | quantity 不是正整數 |
| 400 | STOCK_INSUFFICIENT | 要求數量（累加後）超過庫存 |
| 404 | NOT_FOUND | productId 不存在 |

### 3.3 修改數量（PATCH /api/cart/:itemId）

**必填欄位**：`quantity`（正整數）

修改為**指定數量**（不是累加），直接覆蓋舊值。同樣做庫存上限檢查。

**錯誤碼**：400 VALIDATION_ERROR / 400 STOCK_INSUFFICIENT / 404 NOT_FOUND（找不到此 session/user 的 cart item）

### 3.4 移除項目（DELETE /api/cart/:itemId）

只能刪除屬於自己 session 或 user 的 cart item，用其他人的 itemId 會回 404。

---

## 4. 訂單

### 4.1 建立訂單（POST /api/orders）

**認證**：Bearer JWT（必須已登入）

**必填欄位**：`recipientName`、`recipientEmail`（驗證格式）、`recipientAddress`

**完整事務流程（單一 SQLite transaction）**：
1. 讀取此 `user_id` 的所有 cart_items（JOIN products）
2. 若購物車為空，回 400 CART_EMPTY
3. 批次檢查所有商品庫存，若任一超出，回 400 STOCK_INSUFFICIENT（列出所有超出商品名稱）
4. 計算 `totalAmount = Σ(product_price × quantity)`
5. 在 transaction 中執行（原子性保證）：
   - INSERT orders（order_no 格式：`ORD-YYYYMMDD-XXXXX`，XXXXX 為 UUID 前 5 碼轉大寫）
   - INSERT order_items（快照 product_name, product_price, quantity）
   - `UPDATE products SET stock = stock - quantity`（逐一扣庫存）
   - `DELETE FROM cart_items WHERE user_id = ?`（清空整個登入購物車）
6. 回傳 201

> **此 transaction 是整個專案最關鍵的業務邏輯**，任一步驟失敗（如 SQLite 錯誤）皆自動回滾，不會出現「訂單建立但庫存未扣」的不一致狀態。

**order_no 格式範例**：`ORD-20260413-A1B2C`

**回傳範例**：
```json
{
  "data": {
    "id": "order-uuid",
    "order_no": "ORD-20260413-A1B2C",
    "total_amount": 1680,
    "status": "pending",
    "items": [
      { "product_name": "粉色玫瑰花束", "product_price": 1680, "quantity": 1 }
    ],
    "created_at": "2026-04-13T10:00:00"
  }
}
```

**錯誤碼**：

| HTTP | error | 觸發條件 |
|---|---|---|
| 400 | VALIDATION_ERROR | 缺少必填收件欄位 |
| 400 | VALIDATION_ERROR | recipientEmail 格式不正確 |
| 400 | CART_EMPTY | 購物車（登入模式）為空 |
| 400 | STOCK_INSUFFICIENT | 有商品庫存不足 |

### 4.2 訂單列表（GET /api/orders）

**認證**：Bearer JWT

只回傳**此登入用戶**的訂單，依 `created_at DESC` 排序。回傳 `{ orders: [...] }`，每筆包含 `id`, `order_no`, `total_amount`, `status`, `created_at`（不含 order_items）。

### 4.3 訂單詳情（GET /api/orders/:id）

**認證**：Bearer JWT

查詢條件為 `id = ? AND user_id = ?`，確保只能查看自己的訂單（其他人的訂單 ID 回 404）。

回傳完整訂單資料包含 `items` 陣列（含 `product_id`, `product_name`, `product_price`, `quantity`）。

### 4.4 模擬付款（PATCH /api/orders/:id/pay）

**認證**：Bearer JWT

**必填欄位**：`action`（`"success"` 或 `"fail"`）

**業務邏輯**：
- `action: "success"` → 訂單 status 更新為 `'paid'`
- `action: "fail"` → 訂單 status 更新為 `'failed'`
- 只有 status 為 `'pending'` 的訂單可操作；已付款或已失敗的訂單回 400 INVALID_STATUS

此端點保留作為測試與後台管理用途，前台使用者的付款流程已改為串接真實綠界 ECPay（見 4.5）。

**錯誤碼**：

| HTTP | error | 觸發條件 |
|---|---|---|
| 400 | VALIDATION_ERROR | action 不是 'success' 或 'fail' |
| 400 | INVALID_STATUS | 訂單 status 非 pending |
| 404 | NOT_FOUND | 訂單不存在或不屬於此用戶 |

---

### 4.5 綠界 ECPay 金流串接

本專案串接綠界 AIO 全方位金流（信用卡），採用「本地端主動查詢」架構：由於專案僅運行於本地端，無法接收綠界的 Server Notify（ReturnURL），因此付款結果改由前端導回後主動呼叫 QueryTradeInfo API 驗證。

#### 付款流程

```
[訂單詳情頁]
  ↓ 點「前往綠界付款」
POST /api/payment/create  →  回傳 ECPay form 參數（含 CheckMacValue）
  ↓ 前端自動 submit form
ECPay staging 付款頁（使用者刷卡）
  ↓ 付款完成，ECPay 以瀏覽器導回
GET /orders/:id?ecpay=done
  ↓ 前端偵測 ?ecpay=done，自動呼叫
GET /api/payment/verify/:orderId  →  後端呼叫 QueryTradeInfo → 更新訂單狀態
  ↓ 顯示付款結果
```

#### POST /api/payment/create（需登入）

**必填欄位**：`orderId`

**業務邏輯**：
1. 驗證訂單屬於當前登入用戶且 status 為 `pending`
2. 讀取 order_items，組成 `ItemName`（商品名稱 + 數量，多商品以 `#` 分隔，截至 400 字元）
3. 生成 `MerchantTradeNo`：取 `order_no` 移除所有連字號（`ORD-20260413-A1B2C` → `ORD20260413A1B2C`，16 碼，符合 ≤20 字元限制）
4. 計算 CheckMacValue（SHA256，演算法見 `src/utils/ecpay.js`）
5. 將 `merchant_trade_no` 寫入 orders 表（查詢時使用）
6. 回傳 `{ actionUrl, params }`，前端動態建立 `<form>` 並 submit 至 ECPay

**ECPay 表單固定參數**：
- `PaymentType: 'aio'`
- `ChoosePayment: 'Credit'`（僅開放信用卡）
- `EncryptType: '1'`（SHA256）
- `ReturnURL`：`{BASE_URL}/api/payment/return`（本地端為佔位，不會收到 Server Notify）
- `OrderResultURL`：`{BASE_URL}/orders/{orderId}?ecpay=done`（瀏覽器導回 URL）

**錯誤碼**：

| HTTP | error | 觸發條件 |
|---|---|---|
| 400 | VALIDATION_ERROR | 缺少 orderId |
| 400 | INVALID_STATUS | 訂單 status 非 pending |
| 404 | NOT_FOUND | 訂單不存在或不屬於此用戶 |

#### GET /api/payment/verify/:orderId（需登入）

**業務邏輯**：
1. 驗證訂單屬於當前用戶且 `merchant_trade_no` 已設定（表示曾發起付款）
2. 呼叫 ECPay QueryTradeInfo V5，帶入即時 `TimeStamp`（有效期 3 分鐘，每次重新取得）
3. 驗證回應中的 CheckMacValue（timing-safe 比較）
4. 依 `TradeStatus` 決定訂單狀態：
   - `'1'` → 更新為 `paid`，儲存 `ecpay_trade_no`（綠界交易流水號）
   - `'0'`、`'10200095'` → 維持 `pending`（尚未付款）
   - 其他 → 更新為 `failed`

**回傳**：
```json
{
  "data": {
    "status": "paid",
    "tradeStatus": "1",
    "paymentType": "Credit_CreditCard",
    "paymentDate": "2026/04/13 10:30:00"
  }
}
```

**錯誤碼**：

| HTTP | error | 觸發條件 |
|---|---|---|
| 400 | NOT_INITIATED | merchant_trade_no 尚未設定（未曾發起付款） |
| 404 | NOT_FOUND | 訂單不存在或不屬於此用戶 |
| 502 | ECPAY_ERROR | 呼叫 QueryTradeInfo 失敗（網路錯誤、CheckMacValue 驗證失敗等） |

#### POST /api/payment/return（無需認證）

**用途**：綠界 ReturnURL Server Notify 的接收端點，**本地端不會收到呼叫**，預留供未來部署至公開伺服器使用。

**業務邏輯**：
1. 驗證 POST body 中的 CheckMacValue
2. `RtnCode === '1'` → 更新訂單為 `paid`，儲存 `ecpay_trade_no`
3. 固定回應 `1|OK`（`text/plain`, HTTP 200）—— 無論成功或失敗，皆回此字串，否則綠界會重試

#### CheckMacValue 計算（`src/utils/ecpay.js`）

綠界 CheckMacValue 的計算步驟：
1. 排除 `CheckMacValue` 本身與值為 `null`/`undefined` 的欄位
2. Key 不區分大小寫字典序排序
3. 組合字串：`HashKey={key}&k1=v1&k2=v2&HashIV={iv}`
4. 套用 `ecpayUrlEncode`：`encodeURIComponent` → 空格用 `+` → 全部轉小寫 → .NET 特殊字元替換（`%2d` → `-` 等）
5. SHA256 雜湊 → 轉大寫

#### 環境設定

需在 `.env` 中設定以下變數（`.env.example` 已提供測試環境預設值）：

| 變數 | 測試環境值 |
|---|---|
| `ECPAY_MERCHANT_ID` | `3002607` |
| `ECPAY_HASH_KEY` | `pwFHCqoQZGmho4w6` |
| `ECPAY_HASH_IV` | `EkRm7iFT261dpevs` |
| `ECPAY_ENV` | `staging` |

測試刷卡卡號：`4311952222222222`，有效年月：任意未來日期，CVV：任意 3 碼。

---

## 5. 後台商品管理（需 admin role）

所有路由皆需通過 `authMiddleware` + `adminMiddleware`（401 或 403）。

### 5.1 後台商品列表（GET /api/admin/products）

與公開 `/api/products` 邏輯相同，支援 `page` / `limit` 查詢參數，分頁上限 100。

### 5.2 新增商品（POST /api/admin/products）

**必填欄位**：`name`、`price`（正整數）、`stock`（非負整數）

**選填欄位**：`description`（字串）、`image_url`（字串）

回傳 201 與完整商品資料。

### 5.3 編輯商品（PUT /api/admin/products/:id）

所有欄位皆為**選填**，只更新有傳入的欄位。未傳入欄位保留現有值。

**業務邏輯**：
1. 先查詢商品是否存在（404）
2. 合併傳入值與現有值
3. 執行 UPDATE，同時以 `datetime('now')` 更新 `updated_at`

### 5.4 刪除商品（DELETE /api/admin/products/:id）

**業務限制**：若此商品存在任何 status 為 `'pending'` 的 order_items，拒絕刪除（409 CONFLICT）。已付款（paid）或失敗（failed）的訂單中的商品可以刪除。

---

## 6. 後台訂單管理（需 admin role）

### 6.1 後台訂單列表（GET /api/admin/orders）

**查詢參數**：

| 參數 | 說明 | 可選值 |
|---|---|---|
| page | 頁碼（預設 1） | — |
| limit | 每頁筆數（預設 10，最大 100） | — |
| status | 篩選付款狀態（選填） | `pending` / `paid` / `failed` |

不傳 status 則查詢所有訂單。傳入無效的 status 值（不在三個選項內）會被忽略，等同查詢全部。

### 6.2 後台訂單詳情（GET /api/admin/orders/:id）

可查看**任意用戶**的訂單（不限於自己）。回傳訂單資料 + `items` 陣列 + `user` 物件（含 `name`, `email`）。

若用戶已被刪除，`user` 欄位為 `null`。

---

## 7. 錯誤處理

### 全域 errorHandler（`src/middleware/errorHandler.js`）

捕獲未被路由捕獲的例外，回傳統一格式。500 錯誤固定回傳 `'伺服器內部錯誤'`，不洩漏 stack trace 或內部細節。

`err.isOperational = true` 的錯誤可傳遞原始 message；一般例外只回傳安全的通用訊息。

### 404 Handler（`app.js`）

- API 路徑（`/api/*`）：回傳 JSON `{ data: null, error: 'NOT_FOUND', message: '找不到該路徑' }`
- 頁面路徑：渲染 `views/pages/404.ejs`，套用 front layout
