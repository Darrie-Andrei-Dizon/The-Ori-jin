/**
 * ORIJIN – Pastry shop backend (Google Apps Script)
 * ------------------------------------------------------------
 * Google Sheet = database + Jin's admin panel
 *   Products  – the menu (Jin edits prices, stock, photos here)
 *   Orders    – every order; Jin changes the Status dropdown
 *   Settings  – delivery fee, notification email, shop name
 *
 * API (Web app URL ending in /exec):
 *   GET  ?action=products                      -> menu
 *   GET  ?action=product&id=P001               -> one product
 *   GET  ?action=track&orderId=OJ00001&email=… -> order status timeline
 *   POST {action:'placeOrder', …}              -> creates order (send as text/plain)
 *
 * FIRST-TIME SETUP
 *   1. Open the Google Sheet > Extensions > Apps Script, paste this file.
 *   2. Select `setup` in the function dropdown > Run > authorize.
 *   3. Deploy > New deployment > Web app
 *        Execute as: Me    Who has access: Anyone
 *   4. Copy the /exec URL into api.js on the website.
 *   After ANY code change: Deploy > Manage deployments > Edit > Version: New version.
 */

// ===== Configuration =====================================================

const SHEETS = { PRODUCTS: 'Products', ORDERS: 'Orders', SETTINGS: 'Settings', DASHBOARD: 'Dashboard' };

// Column order is what Jin sees. The code finds columns by NAME, so columns can be moved.
const PRODUCT_HEADERS = ['ID', 'Name', 'Category', 'Price (PHP)', 'Stock', 'Quantity Available', 'Short Description',
  'Ingredients', 'Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)',
  'Photo 1', 'Photo 2', 'Photo 3', 'Featured on Home', 'Hidden'];

const PRODUCT_NOTES = {
  'ID': 'Filled in automatically when you type a Name. Do not change it after customers have ordered.',
  'Name': 'Product name as customers see it.',
  'Category': 'Pick from the list or type a new one (e.g. Bread, Cookies, Cakes, More). New categories appear as filter buttons on the menu.',
  'Price (PHP)': 'Price in pesos, numbers only (e.g. 85). Items with no price cannot be ordered.',
  'Stock': 'In stock / Low stock / Sold out. Set automatically from Quantity Available; without a quantity, set it yourself. Sold out items stay visible but cannot be ordered.',
  'Quantity Available': 'How many you can still sell. Goes down by itself with every order and back up when an order is Cancelled. 0 = Sold out. Leave blank for no limit.',
  'Short Description': 'One or two sentences shown on the product page.',
  'Ingredients': 'Comma-separated list, e.g. flour, butter, cream cheese, eggs.',
  'Calories': 'Per piece. Leave 0 if unknown.',
  'Photo 1': 'Main photo. Paste a Google Drive link (then use ORIJIN menu > Make product photos viewable) or a link like images/red-velvet.png.',
  'Photo 2': 'Optional extra photo.',
  'Photo 3': 'Optional extra photo.',
  'Featured on Home': 'Tick to show in "Fresh from the oven" on the home page (up to 3).',
  'Hidden': 'Tick to hide the product from the website without deleting it.'
};

const PRODUCTS_CACHE_KEY = 'products_v2';
const PRODUCTS_CACHE_SECONDS = 300; // cleared instantly whenever Products is edited

const ORDER_HEADERS = ['Order ID', 'Placed At', 'Name', 'Mobile', 'Email', 'Mode', 'Address',
  'Items', 'Subtotal (PHP)', 'Delivery Fee (PHP)', 'Total (PHP)', 'Status',
  'Paid At', 'Ready At', 'Completed At', 'Customer Notes', 'Internal Notes', 'Items JSON',
  'Stock Returned', 'Last Emailed Status', 'Last Emailed At',
  'Fulfillment Date', 'Payment Ref', 'Payment Proof', 'Payment Submitted At'];

const DEFAULT_SETTINGS = [
  ['SHOP_NAME', 'ORIJIN'],
  ['DELIVERY_FEE', 80],
  ['NOTIFY_EMAIL', ''],
  ['PAYMENT_INSTRUCTIONS', 'Send payment via GCash to 09XX XXX XXXX (Jin), then add your reference number and screenshot.'],
  ['LOW_STOCK_AT', 5],
  // Which dates customers can pick. Blank = every day for the next BOOKING_DAYS_AHEAD days.
  // Or list dates, e.g. 2026-12-10, 2026-12-12
  ['FULFILLMENT_DATES', ''],
  ['BOOKING_DAYS_AHEAD', 14],
  // Preorder cut-off: orders for a date close this many hours before that day starts
  ['CUTOFF_HOURS', 24]
];

const PAYMENT_FOLDER_NAME = 'ORIJIN Payment Proofs';
const MAX_PROOF_BYTES = 5 * 1024 * 1024;

const CATEGORIES = ['Bread', 'Cookies', 'Cakes', 'More'];
const STOCK = ['In stock', 'Low stock', 'Sold out'];

// Order flow — matches the 4 steps on tracking.html (+ Cancelled)
const STATUS = {
  PAYMENT: 'For Payment',
  BAKING: 'For Baking',
  READY: 'For Delivery / Ready for Pickup',
  DONE: 'Delivered / Picked Up',
  CANCELLED: 'Cancelled'
};
const STATUS_LIST = [STATUS.PAYMENT, STATUS.BAKING, STATUS.READY, STATUS.DONE, STATUS.CANCELLED];

const MAX_QTY_PER_ITEM = 50;

// ===== HTTP entry points =================================================

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    switch (p.action) {
      case 'products': return json_({ ok: true, products: getProducts_() });
      case 'product':  return json_(getProduct_(p.id));
      case 'track':    return json_(trackOrder_(p.orderId, p.email));
      case 'settings': return json_({ ok: true, settings: publicSettings_() });
      default:         return json_({ ok: true, message: 'ORIJIN API is running' });
    }
  } catch (err) {
    return json_({ ok: false, error: 'Server error: ' + err.message });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'placeOrder') return json_(placeOrder_(body));
    if (body.action === 'submitPayment') return json_(submitPayment_(body));
    return json_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return json_({ ok: false, error: 'Server error: ' + err.message });
  }
}

// ===== Products ==========================================================

// The website reads a cached copy (fast). Editing the Products tab clears the cache,
// so Jin's changes show on the next page load.
function getProducts_(opts) {
  const cache = CacheService.getScriptCache();
  if (!(opts && opts.fresh)) {
    const hit = cache.get(PRODUCTS_CACHE_KEY);
    if (hit) return JSON.parse(hit);
  }
  const lowAt = lowStockAt_();
  const list = readRows_(SHEETS.PRODUCTS)
    .filter(r => String(r['ID']).trim() && String(r['Name']).trim() && !isTrue_(r['Hidden']))
    .map(r => toProduct_(r, lowAt));
  try { cache.put(PRODUCTS_CACHE_KEY, JSON.stringify(list), PRODUCTS_CACHE_SECONDS); } catch (e) {}
  return list;
}

function getProduct_(id) {
  const p = getProducts_().find(x => x.id === String(id || '').trim());
  return p ? { ok: true, product: p } : { ok: false, error: 'Product not found' };
}

function toProduct_(r, lowAt) {
  const price = Number(r['Price (PHP)']) || 0;
  const quantity = quantityOf_(r['Quantity Available']);
  const stock = stockLabel_(r['Stock'], quantity, lowAt);
  return {
    id: String(r['ID']).trim(),
    name: String(r['Name']).trim(),
    category: String(r['Category'] || 'More').trim(),
    price: price,
    stock: stock,
    quantity: quantity,                                     // null = no limit
    maxQty: quantity === null ? MAX_QTY_PER_ITEM : Math.min(MAX_QTY_PER_ITEM, quantity),
    available: stock !== 'Sold out' && price > 0 && (quantity === null || quantity > 0),
    description: String(r['Short Description'] || '').trim(),
    ingredients: String(r['Ingredients'] || '').trim(),
    calories: Number(r['Calories']) || 0,
    protein: Number(r['Protein (g)']) || 0,
    carbs: Number(r['Carbs (g)']) || 0,
    fat: Number(r['Fat (g)']) || 0,
    featured: isTrue_(r['Featured on Home']),
    images: [r['Photo 1'], r['Photo 2'], r['Photo 3']].map(photoUrl_).filter(Boolean)
  };
}

// Blank = no limit; otherwise a whole number, never below 0
function quantityOf_(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Math.floor(Number(v));
  return isNaN(n) ? null : Math.max(0, n);
}

// With a quantity, the badge follows it. Jin's manual "Sold out" always wins.
function stockLabel_(manual, quantity, lowAt) {
  if (manual === 'Sold out') return 'Sold out';
  if (quantity === null) return STOCK.indexOf(manual) >= 0 ? manual : 'In stock';
  if (quantity <= 0) return 'Sold out';
  if (quantity <= lowAt) return 'Low stock';
  return 'In stock';
}

function lowStockAt_() {
  const n = Number(getSetting_('LOW_STOCK_AT'));
  return isNaN(n) || getSetting_('LOW_STOCK_AT') === '' ? 5 : n;
}

// Adds (+) or removes (-) stock for several products at once.
// deltas = { P001: -2, P003: 1 }. With allowShort=false, refuses if any would go below 0.
function adjustStock_(deltas, allowShort) {
  const sh = sheet_(SHEETS.PRODUCTS);
  const data = sh.getDataRange().getValues();
  const h = data[0];
  const idC = h.indexOf('ID'), qC = h.indexOf('Quantity Available'), sC = h.indexOf('Stock'), nC = h.indexOf('Name');
  if (qC < 0) return { ok: true };
  const lowAt = lowStockAt_();
  const rows = {};
  for (let i = 1; i < data.length; i++) rows[String(data[i][idC]).trim()] = i;
  const short = [];
  Object.keys(deltas).forEach(id => {
    const i = rows[id];
    if (i === undefined) return;
    const q = quantityOf_(data[i][qC]);
    if (q !== null && q + deltas[id] < 0) short.push({ id: id, name: data[i][nC], left: q });
  });
  if (short.length && !allowShort) return { ok: false, short: short };
  Object.keys(deltas).forEach(id => {
    const i = rows[id];
    if (i === undefined) return;
    const q = quantityOf_(data[i][qC]);
    if (q === null) return;                                  // unlimited: nothing to track
    const nq = Math.max(0, q + deltas[id]);
    sh.getRange(i + 1, qC + 1).setValue(nq);
    if (sC >= 0) sh.getRange(i + 1, sC + 1).setValue(stockLabel_(data[i][sC] === 'Sold out' && deltas[id] < 0 ? 'Sold out' : '', nq, lowAt));
  });
  clearProductCache_();
  return { ok: true };
}

// Turns a Google Drive share link into a direct image link the website can show.
// Other links (images/x.png, https://...) are used as they are.
function photoUrl_(v) {
  v = String(v || '').trim();
  if (!v) return '';
  const id = driveFileId_(v);
  return id ? 'https://lh3.googleusercontent.com/d/' + id + '=w1000' : v;
}

function driveFileId_(v) {
  if (!/(drive|docs)\.google\.com/.test(v)) return '';
  const m = v.match(/\/d\/([\w-]{20,})/) || v.match(/[?&]id=([\w-]{20,})/);
  return m ? m[1] : '';
}

function clearProductCache_() {
  CacheService.getScriptCache().remove(PRODUCTS_CACHE_KEY);
}

function nextProductId_(sh) {
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const col = h.indexOf('ID');
  let n = 0;
  sh.getDataRange().getValues().slice(1).forEach(r => {
    const m = /^P(\d+)$/.exec(String(r[col]).trim());
    if (m) n = Math.max(n, Number(m[1]));
  });
  return 'P' + String(n + 1).padStart(3, '0');
}

// ===== Orders ============================================================

function placeOrder_(b) {
  // ---- Validate customer details
  const name = clean_(b.name, 80);
  const mobile = clean_(b.mobile, 20).replace(/[\s-]/g, '');
  const email = clean_(b.email, 120).toLowerCase();
  const mode = b.mode === 'Pickup' || b.mode === 'Pick-up' ? 'Pick-up'
             : b.mode === 'Delivery' ? 'Delivery' : '';
  const address = clean_(b.address, 250);
  const notes = clean_(b.notes, 300);

  const errors = [];
  if (!name) errors.push('Full name is required.');
  if (!/^(09\d{9}|\+639\d{9})$/.test(mobile)) errors.push('Enter a valid mobile number (09XX XXX XXXX).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Enter a valid email address.');
  if (!mode) errors.push('Choose Delivery or Pick-up.');
  if (mode === 'Delivery' && !address) errors.push('Delivery address is required.');
  if (!Array.isArray(b.items) || b.items.length === 0) errors.push('Your cart is empty.');
  const fulfillmentDate = String(b.fulfillmentDate || '').trim();
  if (openFulfillmentDates_().indexOf(fulfillmentDate) < 0)
    errors.push(fulfillmentDate ? 'That date is no longer open for preorders. Please pick another date.' : 'Please pick a ' + (mode === 'Pick-up' ? 'pick-up' : 'delivery') + ' date.');
  const pay = checkPayment_(b.payment);
  if (pay.error) errors.push(pay.error);
  if (errors.length) return { ok: false, error: errors.join(' '), errors: errors };

  // ---- Price the cart on the SERVER (never trust prices sent by the browser)
  const catalog = {};
  getProducts_({ fresh: true }).forEach(p => catalog[p.id] = p);

  const merged = {};
  for (const it of b.items) {
    const id = String(it && it.id || '').trim();
    const qty = Math.floor(Number(it && it.qty));
    if (!catalog[id]) return { ok: false, error: 'An item in your cart is no longer available. Please refresh the menu.' };
    if (!catalog[id].available) return { ok: false, error: catalog[id].name + ' is sold out. Please remove it from your cart.' };
    if (!(qty >= 1)) return { ok: false, error: 'Invalid quantity for ' + catalog[id].name + '.' };
    merged[id] = (merged[id] || 0) + qty;
  }

  for (const id in merged) {
    const p = catalog[id];
    if (merged[id] > p.maxQty) {
      return { ok: false, error: p.quantity !== null && merged[id] > p.quantity
        ? 'Only ' + p.quantity + ' ' + p.name + ' left. Please lower the quantity.'
        : 'You can order up to ' + MAX_QTY_PER_ITEM + ' of ' + p.name + '.' };
    }
  }

  const lines = Object.keys(merged).map(id => {
    const p = catalog[id], qty = merged[id];
    return { id: id, name: p.name, qty: qty, price: p.price, lineTotal: p.price * qty, image: p.images[0] || '' };
  });

  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const deliveryFee = mode === 'Delivery' ? Number(getSetting_('DELIVERY_FEE')) || 0 : 0;
  const total = subtotal + deliveryFee;

  // ---- Reserve stock and write the order. The lock means two customers can never
  //      buy the last item twice or get the same order number.
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let orderId, placedAt;
  try {
    const deltas = {};
    lines.forEach(l => deltas[l.id] = -l.qty);
    const stock = adjustStock_(deltas, false);               // re-reads the latest quantities
    if (!stock.ok) {
      const s0 = stock.short[0];
      return { ok: false, error: s0.left > 0
        ? 'Only ' + s0.left + ' ' + s0.name + ' left. Please lower the quantity.'
        : s0.name + ' just sold out. Please remove it from your cart.' };
    }
    orderId = nextOrderId_();
    placedAt = new Date();
    appendByHeaders_(sheet_(SHEETS.ORDERS), {
      'Order ID': orderId, 'Placed At': placedAt, 'Name': safe_(name), 'Mobile': "'" + mobile,
      'Email': safe_(email), 'Mode': mode, 'Address': safe_(address),
      'Items': lines.map(l => l.qty + 'x ' + l.name).join(', '),
      'Subtotal (PHP)': subtotal, 'Delivery Fee (PHP)': deliveryFee, 'Total (PHP)': total,
      'Status': STATUS.PAYMENT, 'Customer Notes': safe_(notes), 'Items JSON': JSON.stringify(lines),
      'Fulfillment Date': "'" + fulfillmentDate
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  // Payment proof (optional at checkout; can also be sent later from the tracking page)
  let paymentSubmitted = false, paymentError = '';
  if (pay.ref) {
    try { savePayment_(orderId, pay); paymentSubmitted = true; }
    catch (err) { paymentError = 'Your order was placed, but the payment screenshot did not upload. Please send it from the tracking page.'; }
  }

  const order = { orderId, placedAt: placedAt.toISOString(), name, mobile, email, mode,
    address: mode === 'Delivery' ? address : '', items: lines, subtotal, deliveryFee, total,
    status: STATUS.PAYMENT, fulfillmentDate, paymentSubmitted, paymentError };
  try { refreshDashboard_(); } catch (err) { console.warn('Dashboard refresh failed: ' + err); }

  // Emails are best-effort: an email failure must never lose the order
  try { emailCustomer_(order); } catch (err) { console.warn('Customer email failed: ' + err); }
  try { emailShop_(order); } catch (err) { console.warn('Shop email failed: ' + err); }

  return { ok: true, order: order };
}

function nextOrderId_() {
  const props = PropertiesService.getScriptProperties();
  let n = Number(props.getProperty('ORDER_COUNTER')) || 0;
  if (!n) {   // first run or properties reset: continue after the highest existing ID
    readRows_(SHEETS.ORDERS).forEach(r => {
      const m = /^OJ(\d+)$/.exec(r['Order ID']);
      if (m) n = Math.max(n, Number(m[1]));
    });
  }
  n += 1;
  props.setProperty('ORDER_COUNTER', String(n));
  return 'OJ' + String(n).padStart(5, '0');
}

// ===== Fulfillment dates & preorder cut-off ==============================

function tz_() { return Session.getScriptTimeZone() || 'Asia/Manila'; }

// Dates (yyyy-MM-dd) a customer can still choose right now
function openFulfillmentDates_() {
  const cutoffH = Number(getSetting_('CUTOFF_HOURS'));
  const cutoffMs = (isNaN(cutoffH) ? 24 : cutoffH) * 3600 * 1000;
  // A date is open only if its start (midnight) is at least CUTOFF_HOURS away
  const earliest = Utilities.formatDate(new Date(Date.now() + cutoffMs - 1), tz_(), 'yyyy-MM-dd');
  const listed = String(getSetting_('FULFILLMENT_DATES') || '').split(/[,\n]/)
    .map(d => normDate_(d)).filter(Boolean);
  let dates;
  if (listed.length) {
    dates = listed;
  } else {
    const days = Number(getSetting_('BOOKING_DAYS_AHEAD')) || 14;
    dates = [];
    for (let i = 0; i <= days; i++) dates.push(Utilities.formatDate(new Date(Date.now() + i * 864e5), tz_(), 'yyyy-MM-dd'));
  }
  return dates.filter(d => d > earliest).filter((d, i, a) => a.indexOf(d) === i).sort();
}

function normDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  const m = String(v || '').trim().replace(/^'/, '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
}

// ===== Payment proof (GCash screenshot + reference number) ===============

// Both are needed together. Returns {} when nothing was sent, {error} when invalid.
function checkPayment_(p) {
  if (!p || (!p.ref && !p.image)) return {};
  const ref = String(p.ref || '').replace(/\s/g, '');
  if (!/^[A-Za-z0-9-]{4,30}$/.test(ref)) return { error: 'Enter the reference number from your GCash or bank receipt.' };
  const img = p.image || {};
  if (!img.data || !/^image\/(png|jpe?g|webp|heic|heif)$/i.test(img.type || '')) return { error: 'Attach a screenshot of your payment (a photo file).' };
  const bytes = Utilities.base64Decode(String(img.data).replace(/^data:[^,]+,/, ''));
  if (bytes.length > MAX_PROOF_BYTES) return { error: 'The screenshot is too large (max 5 MB).' };
  return { ref: ref, bytes: bytes, type: img.type };
}

// Saves the screenshot to Jin's private Drive folder and records it on the order
function savePayment_(orderId, pay) {
  const ext = /png/i.test(pay.type) ? 'png' : /webp/i.test(pay.type) ? 'webp' : 'jpg';
  const file = paymentFolder_().createFile(Utilities.newBlob(pay.bytes, pay.type, orderId + '-payment.' + ext));
  updateOrder_(orderId, {
    'Payment Ref': "'" + pay.ref,
    'Payment Proof': file.getUrl(),
    'Payment Submitted At': new Date()
  });
}

function paymentFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PAYMENT_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const it = DriveApp.getFoldersByName(PAYMENT_FOLDER_NAME);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(PAYMENT_FOLDER_NAME);
  props.setProperty('PAYMENT_FOLDER_ID', folder.getId());
  return folder;
}

// Customer sends proof after ordering (tracking page). Needs order number + email.
function submitPayment_(b) {
  const id = String(b.orderId || '').trim().toUpperCase().replace(/^#/, '');
  const em = String(b.email || '').trim().toLowerCase();
  const r = readRows_(SHEETS.ORDERS).find(x =>
    String(x['Order ID']).toUpperCase() === id && String(x['Email']).toLowerCase() === em);
  if (!r) return { ok: false, error: 'No order found with that order number and email.' };
  if (r['Status'] !== STATUS.PAYMENT) return { ok: false, error: 'This order is no longer waiting for payment.' };
  const pay = checkPayment_(b.payment);
  if (pay.error) return { ok: false, error: pay.error };
  if (!pay.ref) return { ok: false, error: 'Enter the reference number and attach the screenshot.' };
  savePayment_(r['Order ID'], pay);
  try { refreshDashboard_(); } catch (err) {}
  const to = getSetting_('NOTIFY_EMAIL');
  if (to) { try { MailApp.sendEmail(to, 'Payment proof for ' + r['Order ID'], 'Reference: ' + pay.ref + '\nTotal: PHP ' + r['Total (PHP)'] + '\nOpen the Orders tab to check it.'); } catch (err) {} }
  return { ok: true };
}

// Updates named columns on one order's row
function updateOrder_(orderId, obj) {
  const sh = sheet_(SHEETS.ORDERS);
  const data = sh.getDataRange().getValues();
  const h = data[0], idC = h.indexOf('Order ID');
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][idC]) === orderId) {
      Object.keys(obj).forEach(k => { const c = h.indexOf(k); if (c >= 0) sh.getRange(i + 1, c + 1).setValue(obj[k]); });
      return true;
    }
  }
  return false;
}

// ===== Dashboard tab: orders grouped by status + what to bake per date ====

function refreshDashboard_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const orders = readRows_(SHEETS.ORDERS).filter(r => r['Order ID']);
  const out = [];
  const stamp = Utilities.formatDate(new Date(), tz_(), 'MMM d, yyyy h:mm a');
  out.push(['ORIJIN Dashboard', 'Updated ' + stamp + ' (ORIJIN menu > Refresh dashboard)', '', '', '', '', '', '']);
  out.push(['', '', '', '', '', '', '', '']);
  out.push(['ORDERS BY STATUS', '', '', '', '', '', '', '']);
  out.push(['Order ID', 'Name', 'Items', 'Total (PHP)', 'Mode', 'Fulfillment Date', 'Payment', 'Placed At']);
  STATUS_LIST.forEach(st => {
    const list = orders.filter(r => (r['Status'] || STATUS.PAYMENT) === st);
    out.push([st + ' (' + list.length + ')', '', '', '', '', '', '', '']);
    list.sort((a, b) => String(normDate_(a['Fulfillment Date'])).localeCompare(String(normDate_(b['Fulfillment Date']))))
      .forEach(r => out.push([r['Order ID'], r['Name'], r['Items'], r['Total (PHP)'], r['Mode'],
        normDate_(r['Fulfillment Date']), r['Payment Proof'] ? 'Proof sent (' + String(r['Payment Ref']).replace(/^'/, '') + ')' : (st === STATUS.PAYMENT ? 'Waiting' : '\u2014'),
        r['Placed At'] instanceof Date ? Utilities.formatDate(r['Placed At'], tz_(), 'MMM d h:mm a') : r['Placed At']]));
  });
  out.push(['', '', '', '', '', '', '', '']);
  out.push(['TO BAKE BY DATE (open orders, not cancelled or completed)', '', '', '', '', '', '', '']);
  out.push(['Fulfillment Date', 'Product', 'Total Qty', 'Orders', '', '', '', '']);
  const byDate = {};
  orders.filter(r => [STATUS.CANCELLED, STATUS.DONE].indexOf(r['Status']) < 0).forEach(r => {
    const d = normDate_(r['Fulfillment Date']) || '(no date)';
    let lines = [];
    try { lines = JSON.parse(r['Items JSON'] || '[]'); } catch (e) {}
    byDate[d] = byDate[d] || {};
    lines.forEach(l => {
      const k = l.name;
      byDate[d][k] = byDate[d][k] || { qty: 0, orders: 0 };
      byDate[d][k].qty += l.qty; byDate[d][k].orders += 1;
    });
  });
  Object.keys(byDate).sort().forEach(d => {
    Object.keys(byDate[d]).sort().forEach(name => out.push([d, name, byDate[d][name].qty, byDate[d][name].orders, '', '', '', '']));
  });
  let sh = ss.getSheetByName(SHEETS.DASHBOARD);
  if (!sh) sh = ss.insertSheet(SHEETS.DASHBOARD, 1);
  sh.clear();
  sh.getRange(1, 1, out.length, 8).setValues(out);
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  sh.setFrozenRows(0);
  return out.length;
}

function menuRefreshDashboard() {
  refreshDashboard_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setActiveSheet(ss.getSheetByName(SHEETS.DASHBOARD));
  ss.toast('Dashboard updated.', 'ORIJIN', 4);
}

// ===== Tracking ==========================================================

function trackOrder_(orderId, email) {
  const id = String(orderId || '').trim().toUpperCase().replace(/^#/, '');
  const em = String(email || '').trim().toLowerCase();
  if (!id || !em) return { ok: false, error: 'Enter your order number and email.' };

  const r = readRows_(SHEETS.ORDERS).find(x =>
    String(x['Order ID']).toUpperCase() === id && String(x['Email']).toLowerCase() === em);
  // Same message whether the ID or the email is wrong, so IDs can't be probed
  if (!r) return { ok: false, error: 'No order found with that order number and email.' };

  let items = [];
  try { items = JSON.parse(r['Items JSON'] || '[]'); } catch (e) {}

  const status = r['Status'] || STATUS.PAYMENT;
  const idx = STATUS_LIST.indexOf(status);
  const stamp = d => (d instanceof Date ? d.toISOString() : (d || null));

  return {
    ok: true,
    order: {
      orderId: r['Order ID'],
      mode: r['Mode'],
      status: status,
      cancelled: status === STATUS.CANCELLED,
      fulfillmentDate: normDate_(r['Fulfillment Date']),
      paymentSubmitted: !!r['Payment Proof'],
      items: items.map(l => ({ name: l.name, qty: l.qty, price: l.price, image: l.image })),
      subtotal: Number(r['Subtotal (PHP)']) || 0,
      deliveryFee: Number(r['Delivery Fee (PHP)']) || 0,
      total: Number(r['Total (PHP)']) || 0,
      // One entry per step on tracking.html, in order
      steps: [
        { key: 'payment', label: STATUS.PAYMENT, done: idx >= 0 && idx <= 3, at: stamp(r['Placed At']) },
        { key: 'baking',  label: STATUS.BAKING,  done: idx >= 1 && idx <= 3, at: stamp(r['Paid At']) },
        { key: 'ready',   label: r['Mode'] === 'Delivery' ? 'For Delivery' : 'Ready for Pickup',
                          done: idx >= 2 && idx <= 3, at: stamp(r['Ready At']) },
        { key: 'done',    label: r['Mode'] === 'Delivery' ? 'Delivered' : 'Picked Up',
                          done: idx === 3, at: stamp(r['Completed At']) }
      ]
    }
  };
}

// ===== Runs automatically whenever someone edits the Sheet ==================
// (Simple trigger – no setup needed.)

function onEdit(e) {
  if (!e || !e.range) return;
  const sh = e.range.getSheet();
  if (e.range.getRow() < 2) return;
  if (sh.getName() === SHEETS.PRODUCTS) return onProductsEdit_(e, sh);
  if (sh.getName() === SHEETS.ORDERS) return onOrdersEdit_(e, sh);
}

// Products: give new rows an ID + default stock, and refresh the website's copy
function onProductsEdit_(e, sh) {
  clearProductCache_();
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const idCol = h.indexOf('ID') + 1, nameCol = h.indexOf('Name') + 1, stockCol = h.indexOf('Stock') + 1;
  if (!idCol || !nameCol) return;
  const qCol = h.indexOf('Quantity Available') + 1;
  const firstCol = e.range.getColumn(), lastCol = firstCol + e.range.getNumColumns() - 1;
  const qtyEdited = qCol && qCol >= firstCol && qCol <= lastCol;
  const lowAt = qtyEdited ? lowStockAt_() : 0;
  for (let i = 0; i < e.range.getNumRows(); i++) {
    const row = e.range.getRow() + i;
    if (qtyEdited && stockCol) {
      const q = quantityOf_(sh.getRange(row, qCol).getValue());
      if (q !== null) sh.getRange(row, stockCol).setValue(stockLabel_('', q, lowAt));
    }
    if (!String(sh.getRange(row, nameCol).getValue()).trim()) continue;
    const idCell = sh.getRange(row, idCol);
    if (!String(idCell.getValue()).trim()) {
      idCell.setValue(nextProductId_(sh));
      if (stockCol && !sh.getRange(row, stockCol).getValue()) sh.getRange(row, stockCol).setValue('In stock');
    }
  }
}

// Orders: when Jin changes Status, stamp the time for that step
function onOrdersEdit_(e, sh) {
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const statusCol = headers.indexOf('Status') + 1;
  if (e.range.getColumn() !== statusCol || e.range.getNumColumns() !== 1) return;

  const stampCol = {
    [STATUS.BAKING]: headers.indexOf('Paid At') + 1,
    [STATUS.READY]: headers.indexOf('Ready At') + 1,
    [STATUS.DONE]: headers.indexOf('Completed At') + 1
  };
  const now = new Date();
  const rows = e.range.getNumRows();
  let dashDirty = false;
  for (let i = 0; i < rows; i++) {
    const row = e.range.getRow() + i;
    const status = sh.getRange(row, statusCol).getValue();
    const idx = STATUS_LIST.indexOf(status);
    syncCancelledStock_(sh, headers, row, status);
    dashDirty = true;
    // Fill this step and any skipped earlier steps that are still blank
    [STATUS.BAKING, STATUS.READY, STATUS.DONE].forEach(s => {
      if (idx >= STATUS_LIST.indexOf(s) && idx <= 3) {
        const cell = sh.getRange(row, stampCol[s]);
        if (!cell.getValue()) cell.setValue(now);
      }
    });
  }
  if (dashDirty) { try { refreshDashboard_(); } catch (err) {} }
}

// Cancelled -> put the items back in stock (once). Un-cancelled -> take them out again.
function syncCancelledStock_(sh, headers, row, status) {
  const retC = headers.indexOf('Stock Returned') + 1, jsonC = headers.indexOf('Items JSON') + 1;
  if (!retC || !jsonC) return;
  const returned = sh.getRange(row, retC).getValue() === 'Yes';
  const cancelled = status === STATUS.CANCELLED;
  if (cancelled === returned) return;
  let lines = [];
  try { lines = JSON.parse(sh.getRange(row, jsonC).getValue() || '[]'); } catch (err) { return; }
  const deltas = {};
  lines.forEach(l => deltas[l.id] = (deltas[l.id] || 0) + (cancelled ? l.qty : -l.qty));
  adjustStock_(deltas, true);
  sh.getRange(row, retC).setValue(cancelled ? 'Yes' : '');
}

// ===== Emails ============================================================

function emailCustomer_(o) {
  const shop = getSetting_('SHOP_NAME') || 'ORIJIN';
  const payInfo = getSetting_('PAYMENT_INSTRUCTIONS');
  const lines = o.items.map(l => `  ${l.qty} x ${l.name}  -  PHP ${l.lineTotal}`).join('\n');
  MailApp.sendEmail({
    to: o.email,
    name: shop,
    subject: `${shop} order ${o.orderId} received`,
    body:
`Hi ${o.name},

Thank you for ordering from ${shop}! Your order number is ${o.orderId}.

${lines}

Subtotal: PHP ${o.subtotal}
Delivery fee: PHP ${o.deliveryFee}
Total: PHP ${o.total}

${o.mode}${o.mode === 'Delivery' ? ' to: ' + o.address : ''} on ${o.fulfillmentDate}
${o.paymentSubmitted ? '\nWe received your payment screenshot (ref ' + o.orderId + '). Jin will confirm it soon.\n' : (payInfo ? '\nPayment: ' + payInfo + '\nYou can upload your payment screenshot on the tracking page.\n' : '')}
Track your order with your order number and this email on our website.

${shop}`
  });
}

function emailShop_(o) {
  const to = getSetting_('NOTIFY_EMAIL');
  if (!to) return;
  MailApp.sendEmail(to, `New order ${o.orderId} – PHP ${o.total} (${o.mode})`,
`Order: ${o.orderId}
Name: ${o.name}
Mobile: ${o.mobile}
Email: ${o.email}
Mode: ${o.mode}${o.mode === 'Delivery' ? '\nAddress: ' + o.address : ''}
Date: ${o.fulfillmentDate}
Payment proof: ${o.paymentSubmitted ? 'received (see Orders tab)' : 'not yet'}

Items:
${o.items.map(l => `  ${l.qty} x ${l.name} = PHP ${l.lineTotal}`).join('\n')}

Total: PHP ${o.total}
Open the Orders sheet to update the status.`);
}

// ===== Settings ==========================================================

function getSetting_(key) {
  const row = readRows_(SHEETS.SETTINGS).find(r => r['Key'] === key);
  return row ? row['Value'] : '';
}

function publicSettings_() {
  return {
    shopName: getSetting_('SHOP_NAME') || 'ORIJIN',
    deliveryFee: Number(getSetting_('DELIVERY_FEE')) || 0,
    paymentInstructions: getSetting_('PAYMENT_INSTRUCTIONS') || '',
    fulfillmentDates: openFulfillmentDates_(),
    cutoffHours: Number(getSetting_('CUTOFF_HOURS')) || 0
  };
}

// ===== One-time setup: builds the three tabs =============================

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // Products
  let p = ss.getSheetByName(SHEETS.PRODUCTS);
  if (!p) {
    p = ss.insertSheet(SHEETS.PRODUCTS, 0);
    p.getRange(1, 1, 1, PRODUCT_HEADERS.length).setValues([PRODUCT_HEADERS]);
    // SAMPLE rows – Jin replaces prices, descriptions, ingredients and photos
    const sample = (id, name, cat, price, stock, photo, featured) => {
      const r = {};
      r['ID'] = id; r['Name'] = name; r['Category'] = cat; r['Price (PHP)'] = price; r['Stock'] = stock;
      r['Short Description'] = 'Replace with a short description.';
      r['Ingredients'] = 'Replace with ingredients, separated by commas';
      r['Photo 1'] = photo; r['Featured on Home'] = featured; r['Hidden'] = false;
      return PRODUCT_HEADERS.map(k => r[k] !== undefined ? r[k] : (/\(g\)|Calories/.test(k) ? 0 : ''));
    };
    p.getRange(2, 1, 3, PRODUCT_HEADERS.length).setValues([
      sample('P001', 'Red Velvet Cookie', 'Cookies', 85, 'In stock', 'images/red-velvet-cookie.png', true),
      sample('P002', 'Basque Cheesecake', 'Cakes', 650, 'Low stock', 'images/basque-cheesecake.png', true),
      sample('P003', 'New York Style Cookie', 'Cookies', 95, 'In stock', 'images/new-york-cookie.png', true)
    ]);
  }
  ensureHeaders_(p, PRODUCT_HEADERS);
  styleProducts_(p);

  // Orders
  let o = ss.getSheetByName(SHEETS.ORDERS);
  if (!o) {
    o = ss.insertSheet(SHEETS.ORDERS);
    o.getRange(1, 1, 1, ORDER_HEADERS.length).setValues([ORDER_HEADERS]);
  }
  ensureHeaders_(o, ORDER_HEADERS);
  o.setFrozenRows(1);
  o.getRange(1, 1, 1, o.getLastColumn()).setFontWeight('bold');
  productCol_(o, 'Status').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUS_LIST, true).build());
  ['Placed At', 'Paid At', 'Ready At', 'Completed At', 'Last Emailed At', 'Payment Submitted At'].forEach(k => productCol_(o, k).setNumberFormat('mmm d, yyyy h:mm am/pm'));
  o.hideColumns(o.getRange(1, 1, 1, o.getLastColumn()).getValues()[0].indexOf('Items JSON') + 1);

  // Settings
  let s = ss.getSheetByName(SHEETS.SETTINGS);
  if (!s) {
    s = ss.insertSheet(SHEETS.SETTINGS);
    s.getRange(1, 1, 1, 2).setValues([['Key', 'Value']]);
    s.getRange('A1:B1').setFontWeight('bold');
    s.setColumnWidth(2, 420);
  }
  // Adds any setting that's missing, keeping Jin's existing values
  const haveKeys = s.getDataRange().getValues().map(r => r[0]);
  DEFAULT_SETTINGS.forEach(kv => { if (haveKeys.indexOf(kv[0]) < 0) s.appendRow(kv); });

  refreshDashboard_();

  const def = ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  clearProductCache_();
}

// Adds any missing columns at the end (safe to run setup() again later)
function ensureHeaders_(sh, headers) {
  const have = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];
  headers.filter(h => have.indexOf(h) < 0).forEach(h => {
    sh.getRange(1, sh.getLastColumn() + 1).setValue(h);
  });
}

function productCol_(sh, header) {
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const c = h.indexOf(header) + 1;
  return c ? sh.getRange(2, c, sh.getMaxRows() - 1, 1) : null;
}

function styleProducts_(p) {
  const last = p.getLastColumn();
  p.setFrozenRows(1);
  p.setFrozenColumns(2);
  p.getRange(1, 1, 1, last).setFontWeight('bold').setBackground('#084BAC').setFontColor('#FFFFFF').setWrap(true);
  const h = p.getRange(1, 1, 1, last).getValues()[0];
  h.forEach((name, i) => { if (PRODUCT_NOTES[name]) p.getRange(1, i + 1).setNote(PRODUCT_NOTES[name]); });

  const dv = SpreadsheetApp.newDataValidation;
  productCol_(p, 'Category').setDataValidation(dv().requireValueInList(CATEGORIES, true).setAllowInvalid(true).build());
  productCol_(p, 'Stock').setDataValidation(dv().requireValueInList(STOCK, true).setAllowInvalid(false).build());
  productCol_(p, 'Price (PHP)').setDataValidation(dv().requireNumberGreaterThanOrEqualTo(0).setAllowInvalid(false)
    .setHelpText('Numbers only, e.g. 85').build()).setNumberFormat('"₱"#,##0.00');
  productCol_(p, 'Quantity Available').setDataValidation(dv().requireNumberGreaterThanOrEqualTo(0).setAllowInvalid(false)
    .setHelpText('A whole number, e.g. 12. Leave blank for no limit.').build());
  ['Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)'].forEach(k =>
    productCol_(p, k).setDataValidation(dv().requireNumberGreaterThanOrEqualTo(0).setAllowInvalid(false).build()));
  ['Featured on Home', 'Hidden'].forEach(k => productCol_(p, k).insertCheckboxes());
  ['Short Description', 'Ingredients'].forEach(k => productCol_(p, k).setWrap(true));

  const widths = { 'ID': 60, 'Name': 180, 'Category': 100, 'Price (PHP)': 90, 'Stock': 95,
    'Short Description': 280, 'Ingredients': 240, 'Photo 1': 200, 'Photo 2': 160, 'Photo 3': 160 };
  h.forEach((name, i) => { if (widths[name]) p.setColumnWidth(i + 1, widths[name]); });
  productCol_(p, 'ID').setFontColor('#777777');
}

// ===== ORIJIN menu in the Google Sheet (appears when the Sheet opens) =====

function onOpen() {
  SpreadsheetApp.getUi().createMenu('ORIJIN')
    .addItem('Add a new product', 'menuAddProduct')
    .addItem('Make product photos viewable on the website', 'menuSharePhotos')
    .addItem('Update the website now', 'menuRefreshSite')
    .addSeparator()
    .addItem('Email the customer of the selected order', 'menuEmailCustomer')
    .addItem('Refresh dashboard', 'menuRefreshDashboard')
    .addSeparator()
    .addItem('How to edit the menu', 'menuHelp')
    .addToUi();
}

function menuAddProduct() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = sheet_(SHEETS.PRODUCTS);
  const row = sh.getLastRow() + 1;
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  sh.getRange(row, h.indexOf('ID') + 1).setValue(nextProductId_(sh));
  sh.getRange(row, h.indexOf('Stock') + 1).setValue('In stock');
  ss.setActiveSheet(sh);
  sh.setActiveRange(sh.getRange(row, h.indexOf('Name') + 1));
  clearProductCache_();
  ss.toast('Type the product name, price and details in this row.', 'New product added', 6);
}

function menuSharePhotos() {
  const sh = sheet_(SHEETS.PRODUCTS);
  const ui = SpreadsheetApp.getUi();
  let done = 0;
  const failed = [];
  readRows_(SHEETS.PRODUCTS).forEach(r => {
    ['Photo 1', 'Photo 2', 'Photo 3'].forEach(k => {
      const id = driveFileId_(String(r[k] || ''));
      if (!id) return;
      try {
        DriveApp.getFileById(id).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        done++;
      } catch (err) {
        failed.push(r['Name'] + ' (' + k + ')');
      }
    });
  });
  clearProductCache_();
  ui.alert(done + ' photo(s) can now be seen on the website.' +
    (failed.length ? '\n\nCould not update: ' + failed.join(', ') +
      '\nOpen those photos in Google Drive > Share > "Anyone with the link".' : ''));
}

// Jin selects any cell in an order's row, then ORIJIN > Email the customer of the selected order.
// He sees who it goes to and the subject, and nothing is sent until he clicks Yes.
function menuEmailCustomer() {
  const ui = SpreadsheetApp.getUi();
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== SHEETS.ORDERS) { ui.alert('Open the Orders tab and click a cell in the order\'s row first.'); return; }
  const row = sh.getActiveRange().getRow();
  if (row < 2) { ui.alert('Click a cell in the order\'s row first (not the title row).'); return; }
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const vals = sh.getRange(row, 1, 1, headers.length).getValues()[0];
  const o = {};
  headers.forEach((k, i) => o[k] = vals[i]);
  if (!o['Order ID'] || !o['Email']) { ui.alert('This row has no order number or email.'); return; }

  const msg = customerEmail_(o);
  const ok = ui.alert('Send this email?', 'To: ' + o['Email'] + '\nSubject: ' + msg.subject +
    '\n\n' + msg.body.slice(0, 500), ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  MailApp.sendEmail({ to: String(o['Email']), name: getSetting_('SHOP_NAME') || 'ORIJIN', subject: msg.subject, body: msg.body });
  const sC = headers.indexOf('Last Emailed Status') + 1, tC = headers.indexOf('Last Emailed At') + 1;
  if (sC) sh.getRange(row, sC).setValue(o['Status']);
  if (tC) sh.getRange(row, tC).setValue(new Date());
  SpreadsheetApp.getActiveSpreadsheet().toast('Email sent to ' + o['Email'], 'Sent', 5);
}

// One message per status, always with the order details
function customerEmail_(o) {
  const shop = getSetting_('SHOP_NAME') || 'ORIJIN';
  const id = o['Order ID'], delivery = o['Mode'] === 'Delivery';
  const lines = {
    [STATUS.PAYMENT]: ['is waiting for payment', 'We have your order. ' + (getSetting_('PAYMENT_INSTRUCTIONS') || '')],
    [STATUS.BAKING]: ['is being baked', 'We received your payment and your order is now being baked!'],
    [STATUS.READY]: [delivery ? 'is out for delivery' : 'is ready for pick-up',
      delivery ? 'Your order is baked, packed and on its way to you.' : 'Your order is baked, packed and ready for pick-up.'],
    [STATUS.DONE]: [delivery ? 'was delivered' : 'was picked up', 'Thank you for ordering, and enjoy!'],
    [STATUS.CANCELLED]: ['was cancelled', 'Your order has been cancelled. If you have questions, just reply to this email.']
  }[o['Status']] || ['update', 'Here is an update on your order.'];
  return {
    subject: shop + ': order ' + id + ' ' + lines[0],
    body: 'Hi ' + o['Name'] + ',\n\n' + lines[1] + '\n\nOrder number: ' + id + '\nItems: ' + o['Items'] +
      '\nTotal: PHP ' + o['Total (PHP)'] + '\nStatus: ' + o['Status'] + '\n' + o['Mode'] +
      (delivery ? ' to: ' + o['Address'] : '') + (o['Fulfillment Date'] ? ' on ' + normDate_(o['Fulfillment Date']) : '') +
      '\n\nTrack your order on our website with your order number and this email.\n\n' + shop
  };
}

function menuRefreshSite() {
  clearProductCache_();
  SpreadsheetApp.getActiveSpreadsheet().toast('The website will show your latest changes on the next page load.', 'Website updated', 5);
}

function menuHelp() {
  SpreadsheetApp.getUi().alert('How to edit the ORIJIN menu',
    'CHANGE A PRICE, DESCRIPTION OR INGREDIENTS\n' +
    'Edit the cell in the Products tab. The website updates on the next page load.\n\n' +
    'ADD A PRODUCT\n' +
    'ORIJIN menu > Add a new product (or type a name in the next empty row).\n\n' +
    'ADD A PHOTO\n' +
    '1. Upload the photo to Google Drive.\n' +
    '2. Right-click it > Share > Copy link, and paste the link in Photo 1.\n' +
    '3. ORIJIN menu > Make product photos viewable on the website.\n\n' +
    'SOLD OUT\nSet Stock to "Sold out". It stays on the menu but cannot be ordered.\n\n' +
    'HIDE A PRODUCT\nTick Hidden. Untick to bring it back.\n\n' +
    'HOME PAGE\nTick "Featured on Home" for up to 3 products.\n\n' +
    'Hover over a column title to see what goes in it.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

// ===== Helpers ===========================================================

function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('Missing sheet "' + name + '". Run setup() first.');
  return sh;
}

function readRows_(name) {
  const values = sheet_(name).getDataRange().getValues();
  if (values.length < 2) return [];
  const h = values[0];
  return values.slice(1).map(row => {
    const o = {};
    h.forEach((k, i) => o[k] = row[i]);
    return o;
  });
}

// Writes a row by column NAME, so adding or moving columns never shifts the data
function appendByHeaders_(sh, obj) {
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  sh.appendRow(h.map(k => obj[k] !== undefined ? obj[k] : ''));
}

function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

// Stops "=HYPERLINK(...)"-style formula injection from customer input
function safe_(v) {
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function isTrue_(v) {
  return v === true || String(v).toLowerCase() === 'true' || v === 'Yes';
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ===== Tests you can run from the editor =================================

function testPlaceOrder() {
  const res = placeOrder_({
    name: 'Test Customer', mobile: '09171234567', email: 'test@example.com',
    mode: 'Delivery', address: '123 Sample St, Brgy. Uno, Manila',
    items: [{ id: 'P001', qty: 2 }, { id: 'P003', qty: 1 }], notes: 'test order',
    fulfillmentDate: openFulfillmentDates_()[0]
  });
  console.log(JSON.stringify(res, null, 2));
}

function testTrack() {
  console.log(JSON.stringify(trackOrder_('OJ00001', 'test@example.com'), null, 2));
}
