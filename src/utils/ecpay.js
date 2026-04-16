const crypto = require('crypto');
const https = require('https');
const querystring = require('querystring');

/**
 * ECPay 的 URL 編碼規則：
 * 1. encodeURIComponent（空格轉 +，不是 %20）
 * 2. 全部轉小寫
 * 3. 替換 .NET 特殊字元
 */
function ecpayUrlEncode(str) {
  let encoded = encodeURIComponent(str).replace(/%20/g, '+');
  encoded = encoded.toLowerCase();
  const replacements = [
    ['%2d', '-'],
    ['%5f', '_'],
    ['%2e', '.'],
    ['%21', '!'],
    ['%2a', '*'],
    ['%28', '('],
    ['%29', ')'],
  ];
  for (const [orig, repl] of replacements) {
    encoded = encoded.split(orig).join(repl);
  }
  return encoded;
}

/**
 * 計算 CheckMacValue（SHA256，大寫）
 * 演算法：
 * 1. 排除 CheckMacValue 與 null/undefined 欄位
 * 2. key 不區分大小寫字典序排序
 * 3. 組合：HashKey={key}&k1=v1&...&HashIV={iv}
 * 4. ecpayUrlEncode → SHA256 → 大寫
 */
function generateCheckMacValue(params, hashKey, hashIv) {
  const filtered = Object.entries(params).filter(
    ([k, v]) => k !== 'CheckMacValue' && v != null
  );
  filtered.sort(([k1], [k2]) => k1.toLowerCase().localeCompare(k2.toLowerCase()));
  const raw =
    'HashKey=' +
    hashKey +
    '&' +
    filtered.map(([k, v]) => `${k}=${v}`).join('&') +
    '&HashIV=' +
    hashIv;
  const encoded = ecpayUrlEncode(raw);
  return crypto.createHash('sha256').update(encoded).digest('hex').toUpperCase();
}

/**
 * timing-safe 驗證 CheckMacValue
 */
function verifyCheckMacValue(params, hashKey, hashIv) {
  const received = (params.CheckMacValue || '').toUpperCase();
  const computed = generateCheckMacValue(params, hashKey, hashIv);
  if (received.length !== computed.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(received));
  } catch (_) {
    return false;
  }
}

/**
 * 呼叫 ECPay QueryTradeInfo V5 查詢付款狀態
 * @param {string} merchantTradeNo - 特店交易編號
 * @returns {Promise<Object>} 解析後的回應物件
 */
function queryTradeInfo(merchantTradeNo) {
  const hashKey = process.env.ECPAY_HASH_KEY;
  const hashIv = process.env.ECPAY_HASH_IV;
  const merchantId = process.env.ECPAY_MERCHANT_ID;
  const isStaging = (process.env.ECPAY_ENV || 'staging') !== 'production';
  const hostname = isStaging
    ? 'payment-stage.ecpay.com.tw'
    : 'payment.ecpay.com.tw';

  const params = {
    MerchantID: merchantId,
    MerchantTradeNo: merchantTradeNo,
    TimeStamp: String(Math.floor(Date.now() / 1000)),
  };
  params.CheckMacValue = generateCheckMacValue(params, hashKey, hashIv);

  const postData = querystring.stringify(params);

  return new Promise((resolve, reject) => {
    const options = {
      hostname,
      path: '/Cashier/QueryTradeInfo/V5',
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        const result = querystring.parse(data);
        if (!verifyCheckMacValue(result, hashKey, hashIv)) {
          return reject(new Error('QueryTradeInfo CheckMacValue 驗證失敗'));
        }
        resolve(result);
      });
    });

    req.on('error', reject);
    req.setTimeout(15000, () => {
      req.destroy(new Error('QueryTradeInfo 請求逾時'));
    });
    req.write(postData);
    req.end();
  });
}

module.exports = { generateCheckMacValue, verifyCheckMacValue, queryTradeInfo };
