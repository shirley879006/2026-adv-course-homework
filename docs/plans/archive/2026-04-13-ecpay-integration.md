# 綠界 ECPay 金流串接計畫

## Context

專案目前在訂單詳情頁有「模擬付款」按鈕（PATCH /api/orders/:id/pay），直接呼叫本地 API 切換狀態。  
目標是改為串接真實的綠界 ECPay AIO 付款，讓使用者能在 staging 環境完成刷卡流程。

**本地端限制**：ECPay 的 ReturnURL（Server-to-Server Notify）需要可公開訪問的 URL，localhost 無法接收。  
**解法**：付款完成後由前端主動呼叫 **GET /api/payment/verify/:orderId**，後端再呼叫 ECPay **QueryTradeInfo** API 驗證付款狀態，並更新訂單。

---

## 整合架構

```
[Checkout 填表] → POST /api/orders → 訂單建立 (pending)
→ 跳轉 /orders/:id
→ 點「前往付款」→ POST /api/payment/create → 回傳 ECPay form params
→ 前端自動 submit form 至 ECPay staging 付款頁
→ 使用者刷卡完成
→ ECPay 以瀏覽器導向 OrderResultURL (localhost:3001/orders/:id?ecpay=done)
→ 前端偵測 ?ecpay=done → 呼叫 GET /api/payment/verify/:orderId
→ 後端呼叫 ECPay QueryTradeInfo → 驗證 CheckMacValue → 更新訂單狀態
→ 前端顯示付款結果
```

---

## 實作步驟

### Step 1：資料庫欄位擴充
**檔案**：`src/database.js`

在 orders 表建立時加入兩個欄位（或用 ALTER TABLE IF NOT EXISTS）：
```sql
merchant_trade_no TEXT,    -- ECPay 用的交易編號（取自 order_no 去掉連字號）
ecpay_trade_no TEXT        -- ECPay 回傳的交易流水號（TradeNo）
```

使用安全的遷移方式（try/catch `ALTER TABLE`），不破壞現有資料。

### Step 2：ECPay 工具函式
**新增**：`src/utils/ecpay.js`

包含：
- `ecpayUrlEncode(str)` — URL 編碼加上 .NET 字元替換
- `generateCheckMacValue(params, hashKey, hashIv)` — SHA256 排序計算
- `verifyCheckMacValue(params, hashKey, hashIv)` — timing-safe 驗證
- `queryTradeInfo(merchantTradeNo)` — 呼叫 QueryTradeInfo V5，回傳解析後的物件
  - endpoint：`https://payment-stage.ecpay.com.tw/Cashier/QueryTradeInfo/V5`
  - 使用 Node.js 內建 `https` 模組（無需安裝新套件）
  - 回傳格式：`{ TradeStatus, TradeNo, PaymentType, PaymentDate, ... }`

**MerchantTradeNo 生成規則**：
- 取 `order_no`，移除所有 `-` → `ORD20260413A1B2C`（16 碼，符合 ≤20 上限）

### Step 3：付款 API 路由
**新增**：`src/routes/paymentRoutes.js`

#### POST /api/payment/create（需登入）
- 驗證訂單屬於當前用戶且狀態為 `pending`
- 組裝 ECPay AIO 必填參數
- 計算 CheckMacValue
- 將 `merchant_trade_no` 存入 orders 表
- 回傳 `{ data: { actionUrl, params } }`

#### GET /api/payment/verify/:orderId（需登入）
- 驗證訂單屬於當前用戶且 `merchant_trade_no` 已設定
- 呼叫 `queryTradeInfo(merchantTradeNo)`
- TradeStatus === '1' → 更新 order 狀態為 `paid`，儲存 `ecpay_trade_no`
- 回傳 `{ data: { status, tradeStatus, paymentType } }`

#### POST /api/payment/return（無需認證，綠界 Notify）
- 預留 endpoint，用於未來部署至公開 server
- 驗證 CheckMacValue，RtnCode === '1' → 更新訂單為 `paid`
- 固定回應 `1|OK`（text/plain, HTTP 200）

### Step 4：註冊路由
**修改**：`app.js`

### Step 5：更新訂單詳情前端
**修改**：`views/pages/order-detail.ejs` — 換成「前往 ECPay 付款」按鈕  
**修改**：`public/js/pages/order-detail.js` — goToEcpay()、verifyPayment()

---

## 驗證方式

1. **CheckMacValue 測試向量**：
   - Expected: `291CBA324D31FB5A4BBBFDF2CFE5D32598524753AFD4959C3BF590C5B2F57FB2`

2. **端對端流程**：
   ```
   1. node server.js 啟動伺服器
   2. 登入 → 加商品至購物車 → 前往結帳 → 建立訂單
   3. 訂單詳情頁點「前往 ECPay 付款」
   4. ECPay staging 信用卡（測試卡號 4311952222222222，有效月年 YY+1，CVV 任意 3 碼）
   5. 付款完成 → ECPay 導回 /orders/:id?ecpay=done
   6. 頁面自動驗證 → 顯示「付款成功」，訂單狀態更新為 paid
   ```

3. **回歸測試**：`npm test`

---

## 新增/修改的檔案清單

| 動作 | 檔案 |
|------|------|
| 新增 | `src/utils/ecpay.js` |
| 新增 | `src/routes/paymentRoutes.js` |
| 修改 | `src/database.js`（ALTER TABLE orders） |
| 修改 | `app.js`（註冊 paymentRoutes） |
| 修改 | `views/pages/order-detail.ejs` |
| 修改 | `public/js/pages/order-detail.js` |
