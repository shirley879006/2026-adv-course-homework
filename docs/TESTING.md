# 測試規範與指南

## 測試框架

- **Vitest**：測試框架（`describe`, `it`, `expect`, `beforeAll`）
- **supertest**：HTTP 請求模擬，直接測試 Express app
- 不使用 mock，所有測試操作**真實的 SQLite 資料庫**（`database.sqlite`）

## 測試檔案總覽

| 檔案 | 測試對象 | 說明 |
|---|---|---|
| `tests/auth.test.js` | `/api/auth/*` | 註冊、登入、個人資料 |
| `tests/products.test.js` | `/api/products/*` | 商品列表、詳情、分頁 |
| `tests/cart.test.js` | `/api/cart/*` | 訪客模式、登入模式、CRUD |
| `tests/orders.test.js` | `/api/orders/*` | 建立訂單、查詢、模擬付款 |
| `tests/adminProducts.test.js` | `/api/admin/products/*` | 後台商品 CRUD、權限驗證 |
| `tests/adminOrders.test.js` | `/api/admin/orders/*` | 後台訂單列表、篩選、詳情 |

## 執行順序與依賴關係

**測試必須依序執行**（`vitest.config.js` 中 `fileParallelism: false`），原因是所有測試共用同一個 `database.sqlite`，且存在跨檔案依賴：

```
auth.test.js
  └─ 建立測試用戶（email 存入 DB）
products.test.js
  └─ 讀取 seed 商品（依賴 database.js seed）
cart.test.js
  └─ 需要有效的 productId（先呼叫 GET /api/products 取得）
     └─ 登入模式測試會呼叫 registerUser()
orders.test.js
  └─ 需要登入用戶 + 購物車有商品（在 beforeAll 中 registerUser + 加購物車）
     └─ 訂單建立後購物車被清空（影響同 test suite 後續的空購物車測試）
adminProducts.test.js
  └─ 需要 admin token（getAdminToken()）
     └─ 建立商品後刪除，測試完不殘留
adminOrders.test.js
  └─ 需要 admin token + 有一筆訂單（beforeAll 中建立）
     └─ 依賴 orders.test.js 之後商品庫存仍足夠
```

> **不可加 `--parallel` 或調整 `fileParallelism` 為 true**，否則測試會因 DB 狀態競爭而隨機失敗。

## 輔助函式（tests/setup.js）

```javascript
// 取得 admin JWT token（使用 seed 管理員帳號登入）
async function getAdminToken()
// 回傳：string（JWT token）

// 註冊新用戶並取得 token
async function registerUser(overrides = {})
// overrides 可傳：{ email, password, name }
// email 若未傳，自動生成唯一值：`test-${Date.now()}-${random}@example.com`
// 回傳：{ token: string, user: object }
```

`setup.js` 也 re-export `app` 和 `request`（supertest），讓測試檔案只需 `require('./setup')` 即可。

## 撰寫新測試的步驟

### 1. 選擇或建立測試檔案

新功能選擇對應的現有測試檔，或建立 `tests/<feature>.test.js`。

### 2. 在 vitest.config.js 加入執行順序

```javascript
sequence: {
  files: [
    'tests/auth.test.js',
    'tests/products.test.js',
    'tests/cart.test.js',
    'tests/orders.test.js',
    'tests/adminProducts.test.js',
    'tests/adminOrders.test.js',
    'tests/yourFeature.test.js',  // 加入此行，放在適當位置
  ],
},
```

### 3. 基本測試結構

```javascript
const { app, request, getAdminToken, registerUser } = require('./setup');

describe('Feature Name API', () => {
  let userToken;
  let createdId;

  beforeAll(async () => {
    // 準備測試前置條件
    const { token } = await registerUser();
    userToken = token;
  });

  it('should do something successfully', async () => {
    const res = await request(app)
      .post('/api/your-endpoint')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ field: 'value' });

    // 驗證統一回應格式
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body).toHaveProperty('message');
    expect(res.body.data).toHaveProperty('id');

    createdId = res.body.data.id;
  });

  it('should return error for invalid input', async () => {
    const res = await request(app)
      .post('/api/your-endpoint')
      .set('Authorization', `Bearer ${userToken}`)
      .send({});  // 缺少必填欄位

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).not.toBeNull();
  });
});
```

### 4. 測試認證保護的端點

```javascript
// 測試無 token 時應回 401
it('should require authentication', async () => {
  const res = await request(app).get('/api/protected');
  expect(res.status).toBe(401);
  expect(res.body.error).not.toBeNull();
});

// 測試一般用戶嘗試存取 admin 路由應回 403
it('should deny non-admin users', async () => {
  const { token } = await registerUser();
  const res = await request(app)
    .get('/api/admin/something')
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(403);
});
```

### 5. 測試購物車（dualAuth）

```javascript
const sessionId = 'test-session-' + Date.now();

// 訪客模式
const res = await request(app)
  .post('/api/cart')
  .set('X-Session-Id', sessionId)
  .send({ productId, quantity: 1 });

// 登入模式
const res = await request(app)
  .post('/api/cart')
  .set('Authorization', `Bearer ${userToken}`)
  .send({ productId, quantity: 1 });
```

## 常見陷阱

### 1. 購物車的訪客 session 與登入 session 隔離

訪客 session 加的商品，用 JWT 認證後查不到（因為 DB 查詢條件不同）。orders.test.js 中建立訂單時，必須先用**登入模式**把商品加入購物車，不能用訪客 session。

### 2. 建立訂單會清空購物車

`POST /api/orders` 成功後，該用戶的整個購物車（所有 `user_id` 的 cart_items）會被清空。若在 `describe` 同一個測試套件中，之後的測試不能假設購物車還有東西。`orders.test.js` 中第二個 `should fail to create order with empty cart` 就利用了這個特性。

### 3. 庫存會被扣除

建立訂單時會真正扣庫存，若多個測試都在搶購同一件商品，後面的測試可能因庫存不足而失敗。`registerUser()` 每次產生唯一 email，但商品是共用 seed 資料，要注意初始庫存（粉色玫瑰 30 件）是否足夠所有測試消耗。

### 4. 測試用 bcrypt saltRounds=1

`database.js` 在 `NODE_ENV === 'test'` 時 seed 管理員帳號使用 `saltRounds=1`，讓測試執行更快。但新用戶透過 `registerUser()` → `POST /api/auth/register` 仍使用 `saltRounds=10`，因為 `authRoutes.js` 沒有針對測試環境特判。

### 5. 不可並行執行

```bash
# 錯誤！不要這樣用
npx vitest run --reporter=verbose --parallel

# 正確
npm test
# 或
npx vitest run
```

### 6. 測試檔案順序調整後需重建 DB

若因測試順序調整導致 DB 狀態不如預期，刪除 `database.sqlite` 重跑即可完全重置。
