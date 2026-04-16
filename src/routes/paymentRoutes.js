const express = require('express');
const db = require('../database');
const authMiddleware = require('../middleware/authMiddleware');
const { generateCheckMacValue, verifyCheckMacValue, queryTradeInfo } = require('../utils/ecpay');

const router = express.Router();

/**
 * POST /api/payment/create
 * 建立 ECPay AIO 付款表單參數，由前端 submit form 至綠界
 */
router.post('/create', authMiddleware, (req, res) => {
  const { orderId } = req.body;
  const userId = req.user.userId;

  if (!orderId) {
    return res.status(400).json({ data: null, error: 'VALIDATION_ERROR', message: '缺少 orderId' });
  }

  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(orderId, userId);

  if (!order) {
    return res.status(404).json({ data: null, error: 'NOT_FOUND', message: '訂單不存在' });
  }
  if (order.status !== 'pending') {
    return res.status(400).json({
      data: null,
      error: 'INVALID_STATUS',
      message: '訂單狀態不是 pending，無法發起付款',
    });
  }

  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);

  const merchantId = process.env.ECPAY_MERCHANT_ID;
  const hashKey = process.env.ECPAY_HASH_KEY;
  const hashIv = process.env.ECPAY_HASH_IV;
  const baseUrl = process.env.BASE_URL || 'http://localhost:3001';
  const isStaging = (process.env.ECPAY_ENV || 'staging') !== 'production';
  const actionUrl = isStaging
    ? 'https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5'
    : 'https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5';

  // 特店交易編號：移除 order_no 的連字號，最長 20 碼
  const merchantTradeNo = order.order_no.replace(/-/g, '');

  // 交易時間格式：YYYY/MM/DD HH:mm:ss
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const merchantTradeDate = `${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  // 商品名稱（多商品用 # 分隔，總長不超過 400 字元）
  const itemName = items
    .map((i) => `${i.product_name} x${i.quantity}`)
    .join('#')
    .slice(0, 400);

  const ecpayParams = {
    MerchantID: merchantId,
    MerchantTradeNo: merchantTradeNo,
    MerchantTradeDate: merchantTradeDate,
    PaymentType: 'aio',
    TotalAmount: String(order.total_amount),
    TradeDesc: '花卉電商訂單',
    ItemName: itemName,
    ReturnURL: `${baseUrl}/api/payment/return`,
    OrderResultURL: `${baseUrl}/orders/${orderId}?ecpay=done`,
    ChoosePayment: 'Credit',
    EncryptType: '1',
  };

  ecpayParams.CheckMacValue = generateCheckMacValue(ecpayParams, hashKey, hashIv);

  // 儲存 merchant_trade_no 以便後續查詢
  db.prepare('UPDATE orders SET merchant_trade_no = ? WHERE id = ?').run(merchantTradeNo, orderId);

  res.json({
    data: { actionUrl, params: ecpayParams },
    error: null,
    message: '付款表單建立成功',
  });
});

/**
 * GET /api/payment/verify/:orderId
 * 呼叫 ECPay QueryTradeInfo 驗證付款狀態，更新訂單
 */
router.get('/verify/:orderId', authMiddleware, async (req, res) => {
  const { orderId } = req.params;
  const userId = req.user.userId;

  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(orderId, userId);

  if (!order) {
    return res.status(404).json({ data: null, error: 'NOT_FOUND', message: '訂單不存在' });
  }
  if (!order.merchant_trade_no) {
    return res.status(400).json({
      data: null,
      error: 'NOT_INITIATED',
      message: '尚未發起 ECPay 付款',
    });
  }

  try {
    const result = await queryTradeInfo(order.merchant_trade_no);
    const tradeStatus = result.TradeStatus;
    let newStatus = order.status;

    if (tradeStatus === '1') {
      newStatus = 'paid';
      db.prepare('UPDATE orders SET status = ?, ecpay_trade_no = ? WHERE id = ?').run(
        'paid',
        result.TradeNo,
        orderId
      );
    } else if (tradeStatus !== '0' && tradeStatus !== '10200095') {
      // 非「未付款」也非「交易未成立」的其他狀態視為失敗
      newStatus = 'failed';
      db.prepare('UPDATE orders SET status = ? WHERE id = ?').run('failed', orderId);
    }

    const message =
      tradeStatus === '1' ? '付款成功' : tradeStatus === '0' ? '尚未付款' : '付款失敗';

    res.json({
      data: {
        status: newStatus,
        tradeStatus,
        paymentType: result.PaymentType || null,
        paymentDate: result.PaymentDate || null,
      },
      error: null,
      message,
    });
  } catch (err) {
    res.status(502).json({
      data: null,
      error: 'ECPAY_ERROR',
      message: '查詢付款狀態失敗：' + err.message,
    });
  }
});

/**
 * POST /api/payment/return
 * 綠界 ReturnURL（Server Notify）
 * 本地端無法接收，預留供未來部署至公開 server 使用
 * 回應必須為 1|OK（HTTP 200, text/plain）
 */
router.post('/return', (req, res) => {
  const params = req.body;
  const hashKey = process.env.ECPAY_HASH_KEY;
  const hashIv = process.env.ECPAY_HASH_IV;

  if (!verifyCheckMacValue(params, hashKey, hashIv)) {
    // CheckMacValue 驗證失敗，仍回 1|OK 避免綠界持續重試
    return res.status(200).type('text/plain').send('1|OK');
  }

  if (params.RtnCode === '1') {
    const order = db
      .prepare('SELECT id FROM orders WHERE merchant_trade_no = ?')
      .get(params.MerchantTradeNo);
    if (order) {
      db.prepare('UPDATE orders SET status = ?, ecpay_trade_no = ? WHERE id = ?').run(
        'paid',
        params.TradeNo,
        order.id
      );
    }
  }

  res.status(200).type('text/plain').send('1|OK');
});

module.exports = router;
