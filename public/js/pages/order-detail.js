const { createApp, ref, onMounted } = Vue;

createApp({
  setup() {
    if (!Auth.requireAuth()) return {};

    const el = document.getElementById('app');
    const orderId = el.dataset.orderId;

    const order = ref(null);
    const loading = ref(true);
    const paying = ref(false);
    const verifying = ref(false);
    const paymentAlert = ref(null);

    const statusMap = {
      pending: { label: '待付款', cls: 'bg-apricot/20 text-apricot' },
      paid: { label: '已付款', cls: 'bg-sage/20 text-sage' },
      failed: { label: '付款失敗', cls: 'bg-red-100 text-red-600' },
    };

    const alertStyles = {
      success: { text: '付款成功！感謝您的購買。', cls: 'bg-sage/10 text-sage border border-sage/20' },
      failed: { text: '付款失敗，請重新嘗試或聯絡客服。', cls: 'bg-red-50 text-red-600 border border-red-100' },
      pending: { text: '付款尚未完成，請完成付款後再試。', cls: 'bg-apricot/10 text-apricot border border-apricot/20' },
    };

    /**
     * 呼叫 /api/payment/create，取得 ECPay form 參數後自動 submit
     */
    async function goToEcpay() {
      if (paying.value) return;
      paying.value = true;
      try {
        const res = await apiFetch('/api/payment/create', {
          method: 'POST',
          body: JSON.stringify({ orderId }),
        });
        const { actionUrl, params } = res.data;

        // 動態建立 form 並 submit 至綠界
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = actionUrl;
        form.style.display = 'none';

        for (const [key, value] of Object.entries(params)) {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = key;
          input.value = value;
          form.appendChild(input);
        }

        document.body.appendChild(form);
        form.submit();
      } catch (e) {
        paying.value = false;
        Notification.show('建立付款資訊失敗：' + (e.message || '請稍後再試'), 'error');
      }
    }

    /**
     * 呼叫 /api/payment/verify/:orderId，向綠界查詢付款結果
     */
    async function verifyPayment() {
      verifying.value = true;
      try {
        const res = await apiFetch('/api/payment/verify/' + orderId);
        const { status, tradeStatus } = res.data;

        // 更新訂單狀態顯示
        if (order.value) order.value.status = status;

        if (status === 'paid') {
          paymentAlert.value = alertStyles.success;
        } else if (status === 'failed') {
          paymentAlert.value = alertStyles.failed;
        } else {
          // 仍為 pending
          paymentAlert.value = alertStyles.pending;
        }
      } catch (e) {
        Notification.show('查詢付款狀態失敗：' + (e.message || '請稍後再試'), 'error');
      } finally {
        verifying.value = false;
      }
    }

    onMounted(async function () {
      try {
        const res = await apiFetch('/api/orders/' + orderId);
        order.value = res.data;
      } catch (e) {
        Notification.show('載入訂單失敗', 'error');
      } finally {
        loading.value = false;
      }

      // 綠界付款完成後以 ?ecpay=done 導回，自動查詢驗證
      const params = new URLSearchParams(window.location.search);
      if (params.get('ecpay') === 'done') {
        // 清除 URL query string，避免重整時重複查詢
        history.replaceState(null, '', window.location.pathname);
        await verifyPayment();
      }
    });

    return {
      order,
      loading,
      paying,
      verifying,
      paymentAlert,
      statusMap,
      goToEcpay,
    };
  },
}).mount('#app');
