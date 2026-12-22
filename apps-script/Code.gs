const SITE_ORIGIN = 'https://fly6722.github.io';
const PRODUCT_CATALOG = Object.freeze({
  'shrimp-roll': { name: '蝦捲飯', price: 100 },
  'spanish-mackerel': { name: '土魠魚飯', price: 95 },
  'taiwan-snapper': { name: '鯛魚飯', price: 95 },
  'fried-mackerel': { name: '鯖魚飯', price: 100 },
  salmon: { name: '鮭魚飯', price: 105 },
  cod: { name: '鱈魚飯', price: 105 },
  vegetarian: { name: '素鵝飯', price: 85 },
});

function doPost(event) {
  let requestId = '';

  try {
    const payload = JSON.parse(String(event && event.parameter && event.parameter.payload || '{}'));
    requestId = String(payload.requestId || '');
    if (!/^[\w-]{8,80}$/.test(requestId)) throw new Error('Invalid request ID');

    const order = validateOrder_(payload);
    const cache = CacheService.getScriptCache();
    const cacheKey = `sent-order-${requestId}`;
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      if (cache.get(cacheKey)) return resultPage_(requestId, true, '訂單確認信已寄出。');
      const emailCacheKey = emailThrottleKey_(order.email);
      if (cache.get(emailCacheKey)) return resultPage_(requestId, false, '此 Email 剛送出一筆訂單，請稍候一分鐘再送。');
      sendOrderEmail_(order);
      cache.put(cacheKey, 'sent', 21600);
      cache.put(emailCacheKey, 'sent', 60);
    } finally {
      lock.releaseLock();
    }

    return resultPage_(requestId, true, '訂單確認信已寄出。');
  } catch (error) {
    console.error(`Order email delivery failed: ${error && error.message || error}`);
    return resultPage_(requestId, false, '訂單郵件寄送失敗，請稍後再試或聯絡店家。');
  }
}

function validateOrder_(payload) {
  const order = {
    requestId: String(payload.requestId),
    customerName: cleanText_(payload.customerName, 100),
    email: String(payload.email || '').trim().toLowerCase(),
    phone: cleanText_(payload.phone, 30),
    method: String(payload.method || ''),
    pickupTime: String(payload.pickupTime || ''),
    payment: String(payload.payment || ''),
    address: cleanText_(payload.address, 500),
    notes: cleanText_(payload.notes, 1000),
    items: [],
  };

  if (!order.customerName) throw new Error('Missing customer name');
  if (order.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.email)) throw new Error('Invalid email');
  if (order.phone.length < 8) throw new Error('Invalid phone');
  if (!['自取', '外送'].includes(order.method)) throw new Error('Invalid pickup method');
  if (!['11:00 – 11:30', '11:30 – 12:00', '12:00 – 12:30', '12:30 – 13:00', '17:00 – 17:30', '17:30 – 18:00', '18:00 – 18:30'].includes(order.pickupTime)) throw new Error('Invalid pickup time');
  if (!['取餐時付款', '現金'].includes(order.payment)) throw new Error('Invalid payment method');
  if (order.method === '外送' && !order.address) throw new Error('Missing delivery address');
  if (!Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 20) throw new Error('Invalid order items');

  order.items = payload.items.map(line => {
    const productId = String(line.id || '');
    const product = Object.prototype.hasOwnProperty.call(PRODUCT_CATALOG, productId) ? PRODUCT_CATALOG[productId] : null;
    const quantity = Number(line.quantity);
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 30) throw new Error('Invalid order item');
    return { name: product.name, price: product.price, quantity };
  });
  order.amount = order.items.reduce((total, item) => total + item.price * item.quantity, 0);
  return order;
}

function sendOrderEmail_(order) {
  const ownerEmail = String(PropertiesService.getScriptProperties().getProperty('ORDER_OWNER_EMAIL') || Session.getEffectiveUser().getEmail() || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) throw new Error('Set ORDER_OWNER_EMAIL in Script Properties');

  const itemText = order.items.map(item => `${item.name} × ${item.quantity}　${money_(item.price * item.quantity)}`).join('\n');
  const detailsText = [
    `訂購人：${order.customerName}`,
    `Email：${order.email}`,
    `電話：${order.phone}`,
    `取餐方式：${order.method}`,
    order.method === '外送' ? `外送地址：${order.address}` : '',
    `希望取餐時間：${order.pickupTime}`,
    `付款方式：${order.payment}`,
    '',
    '餐點：',
    itemText,
    '',
    `合計：${money_(order.amount)}`,
    order.notes ? `備註：${order.notes}` : '',
    `訂單編號：${order.requestId}`,
  ].filter(Boolean).join('\n');

  const safeName = escapeHtml_(order.customerName);
  const itemRows = order.items.map(item => `<tr><td style="padding:8px;border-bottom:1px solid #eee">${escapeHtml_(item.name)}</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:center">${item.quantity}</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:right">${money_(item.price * item.quantity)}</td></tr>`).join('');
  const htmlBody = `
    <div style="font-family:Arial,'Noto Sans TC',sans-serif;color:#23352d;line-height:1.7;max-width:640px;margin:auto">
      <h2 style="color:#284b3d">池上木片便當｜訂單確認</h2>
      <p>${safeName} 您好，已收到您的訂單，取餐時段為 <strong>${escapeHtml_(order.pickupTime)}</strong>。</p>
      <table style="border-collapse:collapse;width:100%;margin:18px 0"><thead><tr><th style="text-align:left;padding:8px;border-bottom:2px solid #284b3d">餐點</th><th style="padding:8px;border-bottom:2px solid #284b3d">數量</th><th style="text-align:right;padding:8px;border-bottom:2px solid #284b3d">小計</th></tr></thead><tbody>${itemRows}</tbody></table>
      <p><strong>合計：${money_(order.amount)}</strong></p>
      <p>取餐方式：${escapeHtml_(order.method)}${order.method === '外送' ? `<br>外送地址：${escapeHtml_(order.address)}` : ''}<br>付款方式：${escapeHtml_(order.payment)}</p>
      ${order.notes ? `<p>備註：${escapeHtml_(order.notes)}</p>` : ''}
      <p style="color:#738078;font-size:12px">訂單編號：${escapeHtml_(order.requestId)}<br>聯絡電話：${escapeHtml_(order.phone)}<br>訂購 Email：${escapeHtml_(order.email)}</p>
    </div>`;

  GmailApp.sendEmail(order.email, `池上木片便當｜訂單確認 ${order.requestId}`, detailsText, {
    name: '池上木片便當',
    replyTo: ownerEmail,
    bcc: ownerEmail,
    htmlBody,
  });
}

function resultPage_(requestId, ok, message) {
  const result = JSON.stringify({ type: 'bento-order-result', requestId, ok, message }).replace(/</g, '\\u003c');
  const targetOrigin = JSON.stringify(SITE_ORIGIN);
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>window.parent.postMessage(${result}, ${targetOrigin});</script></body></html>`;
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function cleanText_(value, maxLength) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLength);
}

function escapeHtml_(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function money_(amount) {
  return `NT$ ${Number(amount).toLocaleString('zh-TW')}`;
}

function emailThrottleKey_(email) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, email, Utilities.Charset.UTF_8);
  const hash = digest.map(byte => (byte + 256).toString(16).slice(-2)).join('');
  return `order-email-${hash}`;
}

