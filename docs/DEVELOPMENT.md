# 開發規範

## 命名規則對照表

| 類別 | 規則 | 範例 |
|---|---|---|
| 檔案名稱（路由） | camelCase + Routes 後綴 | `cartRoutes.js`, `adminOrderRoutes.js` |
| 檔案名稱（middleware） | camelCase + Middleware 後綴 | `authMiddleware.js`, `sessionMiddleware.js` |
| 檔案名稱（前端 JS 頁面） | kebab-case | `product-detail.js`, `admin-orders.js` |
| 資料庫欄位 | snake_case | `user_id`, `product_name`, `created_at` |
| API request body | camelCase | `productId`, `recipientName` |
| API response body | snake_case | `order_no`, `image_url`, `total_amount` |
| JS 變數/函式 | camelCase | `authMiddleware`, `getOwnerCondition` |
| 環境變數 | UPPER_SNAKE_CASE | `JWT_SECRET`, `ADMIN_EMAIL` |
| 錯誤碼字串 | UPPER_SNAKE_CASE | `VALIDATION_ERROR`, `STOCK_INSUFFICIENT` |

> **重要**：request body 用 camelCase（如 `productId`），response body 用 snake_case（如 `product_id`）。這是現有程式碼的一貫模式，新增 API 時務必遵循。

## 模組系統

本專案使用 **CommonJS**（`require` / `module.exports`），不使用 ES modules。

- 資料庫實例 `db` 是**模組單例**：`src/database.js` 在第一次被 `require` 時執行初始化並 export db 實例，之後所有模組 `require('../database')` 取得同一個實例
- `app.js` 與 `server.js` 分離是為了讓測試能 `require('../app')` 而不觸發 `listen()`

## 環境變數說明

| 變數 | 用途 | 必要性 | 預設值 |
|---|---|---|---|
| `JWT_SECRET` | JWT 簽名/驗證 secret | **必填**（缺少時 server.js 直接 exit） | 無 |
| `PORT` | 伺服器監聽 port | 選填 | `3001` |
| `FRONTEND_URL` | CORS 允許的 origin | 選填 | `http://localhost:3001` |
| `BASE_URL` | 伺服器對外 URL（OpenAPI 用） | 選填 | — |
| `ADMIN_EMAIL` | Seed 管理員 email | 選填 | `admin@hexschool.com` |
| `ADMIN_PASSWORD` | Seed 管理員密碼 | 選填 | `12345678` |
| `ECPAY_MERCHANT_ID` | 綠界特店編號 | 選填 | `3002607`（測試帳號） |
| `ECPAY_HASH_KEY` | 綠界 HashKey | 選填 | `pwFHCqoQZGmho4w6`（測試用） |
| `ECPAY_HASH_IV` | 綠界 HashIV | 選填 | `EkRm7iFT261dpevs`（測試用） |
| `ECPAY_ENV` | 綠界環境 | 選填 | `staging`（切換為 `production` 時改用正式 endpoint） |

> **ECPay 變數**由 `src/utils/ecpay.js` 與 `src/routes/paymentRoutes.js` 使用，`ECPAY_ENV=staging` 時連線至 `payment-stage.ecpay.com.tw`，`production` 時連線至 `payment.ecpay.com.tw`。

## 新增 API 端點的步驟

1. **選擇或建立路由檔案**：功能屬於哪個模組就在對應的 `src/routes/*.js` 中新增

2. **撰寫 JSDoc OpenAPI 標記**（緊接在 `router.method(...)` 之前）：
   ```javascript
   /**
    * @openapi
    * /api/your-path:
    *   post:
    *     summary: 說明
    *     tags: [TagName]
    *     security:
    *       - bearerAuth: []
    *     requestBody:
    *       required: true
    *       content:
    *         application/json:
    *           schema:
    *             type: object
    *             required: [field1]
    *             properties:
    *               field1:
    *                 type: string
    *     responses:
    *       200:
    *         description: 成功
    */
   router.post('/your-path', authMiddleware, (req, res) => {
     // ...
   });
   ```

3. **回應格式必須使用統一格式**：
   ```javascript
   // 成功
   res.status(200).json({
     data: result,
     error: null,
     message: '成功'
   });

   // 失敗
   res.status(400).json({
     data: null,
     error: 'VALIDATION_ERROR',
     message: '說明'
   });
   ```

4. **認證 middleware 的掛載方式**：
   - 單一路由掛載：`router.get('/', authMiddleware, handler)`
   - 整個路由模組統一掛載：`router.use(authMiddleware, adminMiddleware)`（adminProductRoutes.js 和 adminOrderRoutes.js 的方式）

5. **若需要新 middleware**：建立 `src/middleware/<name>Middleware.js`，export 單一函式

6. **更新文件**：
   - `docs/FEATURES.md`：新增功能描述、請求格式、錯誤碼
   - `docs/ARCHITECTURE.md`：更新 API 路由總覽表
   - `docs/CHANGELOG.md`：記錄變更

## 新增 Middleware 的步驟

1. 在 `src/middleware/` 建立 `<name>Middleware.js`
2. 實作 `function middleware(req, res, next)` 並 `module.exports = middleware`
3. 在 `app.js`（全域）或特定路由檔案中掛載

## 修改資料庫 Schema 的步驟

> **注意**：`better-sqlite3` 使用 `CREATE TABLE IF NOT EXISTS`，對已存在的 table 不執行任何變更。如需修改現有 schema，有兩種方式：
> - **新增欄位**：在 `src/database.js` 末端以 `try/catch` 包裹 `ALTER TABLE ... ADD COLUMN` 語句（見現有的 ECPay 欄位 migration 範例）
> - **修改欄位型別或約束**：需刪除 `database.sqlite` 讓資料庫重建（開發環境），生產環境需撰寫完整 migration 腳本

1. 修改 `src/database.js` 中的 `CREATE TABLE` 語句（新資料庫適用）
2. 若需相容既有資料庫，在檔案末端加入 `try { db.exec('ALTER TABLE ... ADD COLUMN ...') } catch(_) {}` migration
3. 更新 `docs/ARCHITECTURE.md` 中的 Schema 表格

## JSDoc 格式說明

本專案使用 `swagger-jsdoc` 從路由的 JSDoc 標記自動產生 OpenAPI 規格檔。執行 `npm run openapi` 後輸出 `openapi.json`。

**必填標記**：
- `@openapi`（啟動解析）
- `/{path}:` → `{method}:` → `summary:` / `tags:` / `responses:`

**安全性標記**（有認證的路由必加）：
```yaml
security:
  - bearerAuth: []       # JWT 認證
  - sessionId: []        # X-Session-Id（購物車用）
```

這兩個 scheme 定義在 `swagger-config.js` 的 `components.securitySchemes` 中。

## 計畫歸檔流程

### 新功能開發前

在 `docs/plans/` 建立計畫檔案，命名格式：`YYYY-MM-DD-<feature-name>.md`

計畫文件結構：
```markdown
# 功能名稱

## User Story
身為 <角色>，我希望 <功能>，以便 <價值>

## Spec
- 端點：METHOD /path
- 認證：...
- Request：...
- Response：...
- 錯誤情境：...

## Tasks
- [ ] 新增路由 handler
- [ ] 新增 middleware（若需要）
- [ ] 撰寫測試
- [ ] 更新 FEATURES.md
- [ ] 更新 CHANGELOG.md
```

### 功能完成後

1. 確認所有 tasks 皆完成，測試通過
2. 將計畫檔案移至 `docs/plans/archive/`
3. 更新 `docs/FEATURES.md`（標記完成狀態）
4. 更新 `docs/CHANGELOG.md`（記錄版本變更）
