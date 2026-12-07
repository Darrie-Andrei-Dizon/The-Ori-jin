// ORIJIN – shared page chrome and interactions. Load after api.js and before shop.js.
// Draws the header, footer, cart drawer and toasts, so every page stays in step.
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const LINKS = {
    instagram: 'https://www.instagram.com/the.orijin_?bqrl=MTVsNXp2aXJyb3Bucg%3D%3D&utm_source=qr',
    facebook: 'https://www.facebook.com/the.orijinbakes'
  };
  const TZ = 'Asia/Manila';

  // ---------- settings (shared cache with shop.js) ----------
  const SETTINGS_KEY = 'orijin_settings';
  let settingsPromise = null;
  function getSettings() {
    if (settingsPromise) return settingsPromise;
    settingsPromise = (async () => {
      try {
        const c = JSON.parse(sessionStorage.getItem(SETTINGS_KEY) || 'null');
        if (c && c.settings && Array.isArray(c.settings.fulfillmentDates) && Date.now() - c.at < 5 * 60 * 1000) return c.settings;
      } catch (e) {}
      try {
        const res = await OrijinAPI.getSettings();
        if (res.ok) {
          try { sessionStorage.setItem(SETTINGS_KEY, JSON.stringify({ at: Date.now(), settings: res.settings })); } catch (e) {}
          return res.settings;
        }
      } catch (e) {}
      return { deliveryFee: 0, paymentInstructions: '', fulfillmentDates: [], cutoffHours: 0 };
    })();
    return settingsPromise;
  }

  // ---------- products (shared cache with shop.js) ----------
  async function getProducts() {
    try { const c = JSON.parse(sessionStorage.getItem('orijin_products') || 'null'); if (c) return c; } catch (e) {}
    try {
      const res = await OrijinAPI.getProducts();
      if (res.ok) { try { sessionStorage.setItem('orijin_products', JSON.stringify(res.products)); } catch (e) {} return res.products; }
    } catch (e) {}
    return [];
  }

  // ---------- dates ----------
  function dayStart(d) { // midnight in Manila of a yyyy-MM-dd date, as a timestamp
    const [y, m, day] = String(d).split('-').map(Number);
    return Date.UTC(y, m - 1, day) - 8 * 3600 * 1000;
  }
  const fmt = (ts, opts) => new Date(ts).toLocaleString('en-PH', Object.assign({ timeZone: TZ }, opts));
  function dateLabel(d, long) {
    return fmt(dayStart(d) + 12 * 3600 * 1000, long
      ? { weekday: 'long', month: 'long', day: 'numeric' }
      : { weekday: 'short', month: 'short', day: 'numeric' });
  }
  // Next open date and when its preorders close
  function nextBake(st) {
    const dates = (st && st.fulfillmentDates) || [];
    if (!dates.length) return null;
    const d = dates[0];
    const closes = dayStart(d) - (Number(st.cutoffHours) || 0) * 3600 * 1000;
    return { date: d, closes: closes, left: closes - Date.now() };
  }
  function countdown(ms) {
    const m = Math.max(0, Math.floor(ms / 60000)), h = Math.floor(m / 60), dd = Math.floor(h / 24);
    if (dd >= 2) return dd + ' days';
    if (h >= 1) return h + 'h ' + (m % 60) + 'm';
    return m + ' min';
  }

  // ---------- header ----------
  function navLink(href, label, key) {
    const on = page === key;
    return `<a href="${href}" ${on ? 'aria-current="page"' : ''} class="relative font-title text-body-sm text-primary px-1 py-1 ${on ? 'font-bold' : 'hover:text-primary-deep'}">
      ${label}${on ? '<span class="absolute left-1 right-1 -bottom-0.5 h-[3px] rounded-full bg-primary"></span>' : ''}</a>`;
  }
  function drawHeader() {
    const slot = $('[data-site-header]');
    if (!slot) return;
    slot.outerHTML = `
      <div id="bakeBar" class="on-blue bg-primary text-on-primary text-body-xs font-title">
        <div class="max-w-shop mx-auto px-4 py-2 flex items-center justify-center gap-2 text-center">
          <span class="material-symbols-outlined text-[16px] text-secondary icon-fill" aria-hidden="true">bakery_dining</span>
          <span id="bakeText">Baked fresh, made to order. Delivery or pick-up.</span>
        </div>
      </div>
      <header class="sticky top-0 z-40 bg-surface/90 backdrop-blur border-b-2 border-primary/10">
        <div class="max-w-shop mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <a href="index.html" class="font-headline text-[34px] leading-none tracking-wide text-primary" aria-label="ORIJIN home">ORIJIN</a>
          <nav class="flex items-center gap-1 sm:gap-4" aria-label="Main">
            ${navLink('menu.html', 'Shop', 'menu.html')}
            <span class="hidden md:inline">${navLink('index.html#how-it-works', 'How it works', '')}</span>
            ${navLink('tracking.html', '<span class="hidden sm:inline">Track order</span><span class="sm:hidden">Track</span>', 'tracking.html')}
            <button type="button" id="cartBtn" class="btn-solid ml-1 bg-primary text-on-primary rounded-full pl-3 pr-2 h-10 inline-flex items-center gap-1.5 font-title text-body-sm"
              aria-label="Open cart" aria-haspopup="dialog" aria-controls="cartDrawer">
              <span class="material-symbols-outlined text-[20px]" aria-hidden="true">shopping_bag</span>
              <span class="hidden sm:inline">Cart</span>
              <span data-cart-bubble class="min-w-[22px] h-[22px] px-1.5 rounded-full bg-secondary text-primary text-label-sm inline-flex items-center justify-center">0</span>
            </button>
          </nav>
        </div>
      </header>`;
    $('#cartBtn').addEventListener('click', () => (page === 'checkout.html' ? null : openCart()));
    if (page === 'checkout.html') $('#cartBtn').addEventListener('click', () => {
      const s = $('#summaryCard'); if (s) s.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    });
    drawBakeBar();
  }

  let bakeTimer = null;
  async function drawBakeBar() {
    const el = $('#bakeText');
    if (!el) return;
    const st = await getSettings();
    const update = () => {
      const nb = nextBake(st);
      if (!nb) { el.textContent = 'Baked fresh, made to order. Delivery or pick-up.'; return; }
      const soon = nb.left < 24 * 3600 * 1000;
      el.innerHTML = `Now baking for <b>${esc(dateLabel(nb.date))}</b>. ` + (soon
        ? `Orders close in <b class="text-secondary">${countdown(nb.left)}</b>.`
        : `Order by ${esc(fmt(nb.closes - 60000, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}.`);
    };
    update();
    clearInterval(bakeTimer);
    bakeTimer = setInterval(update, 30000);
  }

  // ---------- footer ----------
  function drawFooter() {
    const slot = $('[data-site-footer]');
    if (!slot) return;
    slot.outerHTML = `
      <footer class="on-blue mt-auto text-on-primary">
        <div class="scallop-edge-cream bg-primary" aria-hidden="true"></div>
        <div class="bg-primary">
          <div class="max-w-shop mx-auto px-5 pt-8 pb-10 grid gap-8 md:grid-cols-[1.3fr_1fr_1fr]">
            <div>
              <p class="font-headline text-[44px] leading-none text-secondary">ORIJIN</p>
              <p class="mt-3 text-body-sm text-on-primary/85 max-w-xs">Small-batch bread, cookies and cakes, baked to order by Jin.</p>
            </div>
            <nav aria-label="Footer" class="flex flex-col gap-2 text-body-sm">
              <a href="menu.html" class="hover:underline w-fit">Shop the menu</a>
              <a href="tracking.html" class="hover:underline w-fit">Track an order</a>
              <a href="index.html#how-it-works" class="hover:underline w-fit">How ordering works</a>
            </nav>
            <div class="flex flex-col gap-3">
              <p class="text-body-sm text-on-primary/85">Questions or custom orders? Send us a message.</p>
              <div class="flex items-center gap-2">
                <a href="${LINKS.instagram}" target="_blank" rel="noopener noreferrer" aria-label="ORIJIN on Instagram"
                   class="w-11 h-11 rounded-full bg-secondary text-primary flex items-center justify-center hover:-translate-y-0.5 transition-transform">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2A3.2 3.2 0 1 1 12 8.8a3.2 3.2 0 0 1 0 6.4zM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM21.9 7.6c-.1-1.6-.4-3-1.6-4.2S17.7 1.9 16.1 1.8C14.4 1.7 9.6 1.7 7.9 1.8 6.3 1.9 4.9 2.2 3.7 3.4S2.2 6 2.1 7.6C2 9.3 2 14.7 2.1 16.4c.1 1.6.4 3 1.6 4.2s2.6 1.5 4.2 1.6c1.7.1 6.5.1 8.2 0 1.6-.1 3-.4 4.2-1.6s1.5-2.6 1.6-4.2c.1-1.7.1-7.1 0-8.8zM19.8 18.6a3.3 3.3 0 0 1-1.9 1.9c-1.3.5-4.4.4-5.9.4s-4.6.1-5.9-.4a3.3 3.3 0 0 1-1.9-1.9c-.5-1.3-.4-4.4-.4-5.9s-.1-4.6.4-5.9a3.3 3.3 0 0 1 1.9-1.9c1.3-.5 4.4-.4 5.9-.4s4.6-.1 5.9.4a3.3 3.3 0 0 1 1.9 1.9c.5 1.3.4 4.4.4 5.9s.1 4.6-.4 5.9z"/></svg>
                </a>
                <a href="${LINKS.facebook}" target="_blank" rel="noopener noreferrer" aria-label="ORIJIN on Facebook"
                   class="w-11 h-11 rounded-full bg-secondary text-primary flex items-center justify-center hover:-translate-y-0.5 transition-transform">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 8H6v4h3v12h5V12h3.6L18 8h-4V6.3c0-1 .5-1.3 1.5-1.3H18V0h-3.8C10.6 0 9 1.6 9 4.6V8z"/></svg>
                </a>
              </div>
            </div>
          </div>
          <div class="border-t border-on-primary/15">
            <p class="max-w-shop mx-auto px-5 py-4 text-body-xs text-on-primary/70">© ${new Date().getFullYear()} ORIJIN. Prices in Philippine pesos.</p>
          </div>
        </div>
      </footer>`;
  }

  // ---------- cart bubble ----------
  let lastCount = null;
  function drawBubble() {
    const n = Cart.count();
    document.querySelectorAll('[data-cart-bubble]').forEach((el) => {
      el.textContent = n;
      if (lastCount !== null && n !== lastCount && !reduced) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    });
    document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = `Cart (${n})`; });
    lastCount = n;
  }

  // ---------- toasts ----------
  function toast(msg, opts) {
    opts = opts || {};
    let wrap = $('#toasts');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'toasts';
      wrap.className = 'fixed z-[70] bottom-4 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-sm flex flex-col gap-2 pointer-events-none';
      wrap.setAttribute('role', 'status'); wrap.setAttribute('aria-live', 'polite');
      document.body.appendChild(wrap);
    }
    const t = document.createElement('div');
    t.className = 'toast pointer-events-auto on-blue bg-primary text-on-primary rounded-2xl px-4 py-3 flex items-center gap-3 shadow-lift';
    t.innerHTML = `${opts.image ? `<img src="${esc(opts.image)}" alt="" class="w-10 h-10 rounded-xl object-cover border-2 border-secondary">`
      : `<span class="material-symbols-outlined text-secondary icon-fill" aria-hidden="true">${esc(opts.icon || 'check_circle')}</span>`}
      <p class="flex-1 text-body-sm">${msg}</p>
      ${opts.action ? `<button type="button" class="shrink-0 font-title text-body-sm text-secondary underline underline-offset-2">${esc(opts.action.label)}</button>` : ''}`;
    if (opts.action) t.querySelector('button').onclick = () => { opts.action.onClick(); hide(); };
    wrap.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    let gone = false;
    function hide() { if (gone) return; gone = true; t.classList.remove('show'); setTimeout(() => t.remove(), 300); }
    setTimeout(hide, opts.ms || 3200);
  }

  // ---------- cart drawer ----------
  let lastFocus = null;
  function ensureDrawer() {
    if ($('#cartDrawer')) return;
    const d = document.createElement('div');
    d.id = 'cartDrawer';
    d.className = 'fixed inset-0 z-[60] hidden';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'cartTitle');
    d.innerHTML = `
      <div class="drawer-backdrop absolute inset-0 bg-primary/40" data-close></div>
      <aside class="drawer-panel absolute right-0 top-0 h-full w-full max-w-[420px] bg-surface flex flex-col border-l-2 border-primary">
        <div class="flex items-center justify-between px-5 h-16 border-b-2 border-primary/10">
          <h2 id="cartTitle" class="font-headline text-headline-lg text-primary">Your cart</h2>
          <button type="button" data-close class="w-10 h-10 rounded-full border-2 border-primary text-primary flex items-center justify-center hover:bg-secondary" aria-label="Close cart">
            <span class="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>
        <div id="drawerItems" class="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-4"></div>
        <div id="drawerFoot" class="border-t-2 border-primary/10 px-5 py-4 bg-surface-variant"></div>
      </aside>`;
    document.body.appendChild(d);
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return closeCart();
      const b = e.target.closest('[data-d-inc],[data-d-dec],[data-d-rm]');
      if (!b) return;
      const id = b.dataset.dInc || b.dataset.dDec || b.dataset.dRm;
      const line = Cart.get().find((i) => i.id === id);
      if (!line) return;
      if (b.dataset.dRm) Cart.remove(id);
      else if (b.dataset.dDec) Cart.setQty(id, line.qty - 1);
      else Cart.setQty(id, Math.min(line.qty + 1, Number(b.dataset.max) || 50));
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCart(); });
    d.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') { // keep focus inside the drawer
        const f = [...d.querySelectorAll('a[href],button:not([disabled])')];
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
  }

  async function drawDrawer() {
    const box = $('#drawerItems'), foot = $('#drawerFoot');
    if (!box) return;
    const cart = Cart.get();
    if (!cart.length) {
      box.innerHTML = `
        <div class="flex-1 flex flex-col items-center justify-center text-center gap-3 py-16">
          <div class="w-24 h-24 rounded-full halftone opacity-30"></div>
          <p class="font-headline text-headline-md text-primary">Nothing in here yet</p>
          <p class="text-body-sm text-primary/80 max-w-[240px]">Pick a few bakes from the menu and they'll wait for you here.</p>
          <a href="menu.html" class="btn-solid mt-2 bg-primary text-on-primary rounded-full px-6 py-3 font-title text-body-md">Browse the menu</a>
        </div>`;
      foot.innerHTML = '';
      return;
    }
    const products = await getProducts();
    const byId = {}; products.forEach((p) => { byId[p.id] = p; });
    let sub = 0;
    box.innerHTML = cart.map((i) => {
      const p = byId[i.id];
      if (!p) return '';
      sub += p.price * i.qty;
      const max = p.maxQty || 50;
      return `
        <div class="flex gap-3 items-center">
          <a href="product.html?id=${encodeURIComponent(p.id)}" class="shrink-0 w-[72px] h-[72px] rounded-2xl overflow-hidden border-2 border-primary bg-surface-variant">
            ${p.images[0] ? `<img src="${esc(p.images[0])}" alt="" class="w-full h-full object-cover">` : ''}
          </a>
          <div class="flex-1 min-w-0">
            <p class="font-headline text-headline-sm text-primary leading-tight truncate">${esc(p.name)}</p>
            <p class="text-body-xs text-primary/75">${peso(p.price)} each</p>
            <div class="mt-1.5 flex items-center gap-2">
              <div class="flex items-center border-2 border-primary rounded-full h-8">
                <button type="button" data-d-dec="${esc(p.id)}" class="w-8 h-full text-primary font-headline text-headline-sm" aria-label="One less ${esc(p.name)}">−</button>
                <span class="w-6 text-center font-title text-body-sm text-primary">${i.qty}</span>
                <button type="button" data-d-inc="${esc(p.id)}" data-max="${max}" ${i.qty >= max ? 'disabled' : ''} class="w-8 h-full text-primary font-headline text-headline-sm disabled:opacity-30" aria-label="One more ${esc(p.name)}">+</button>
              </div>
              <button type="button" data-d-rm="${esc(p.id)}" class="text-body-xs text-primary underline underline-offset-2">Remove</button>
            </div>
            ${!p.available ? '<p class="text-body-xs text-danger font-bold mt-1">Sold out. Please remove it.</p>' : ''}
          </div>
          <p class="font-title text-body-md text-primary font-semibold">${peso(p.price * i.qty)}</p>
        </div>`;
    }).join('');
    foot.innerHTML = `
      <div class="flex items-baseline justify-between text-primary">
        <span class="font-title text-body-md">Subtotal</span>
        <span class="font-headline text-headline-lg">${peso(sub)}</span>
      </div>
      <p class="text-body-xs text-primary/75 mt-1">Delivery fee and date are chosen at checkout.</p>
      <a href="checkout.html" class="btn-solid mt-4 w-full bg-primary text-on-primary rounded-full py-3.5 font-headline text-headline-sm flex items-center justify-center gap-2">
        Check out <span class="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_forward</span>
      </a>
      <button type="button" data-close class="mt-2 w-full text-center text-body-sm text-primary underline underline-offset-2 py-1">Keep shopping</button>`;
  }

  function openCart() {
    ensureDrawer();
    const d = $('#cartDrawer');
    lastFocus = document.activeElement;
    d.classList.remove('hidden');
    document.documentElement.style.overflow = 'hidden';
    drawDrawer();
    requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add('drawer-open')));
    setTimeout(() => { const c = d.querySelector('[data-close].w-10'); if (c) c.focus(); }, 50);
  }
  function closeCart() {
    const d = $('#cartDrawer');
    if (!d || d.classList.contains('hidden')) return;
    d.classList.remove('drawer-open');
    document.documentElement.style.overflow = '';
    setTimeout(() => d.classList.add('hidden'), reduced ? 0 : 300);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // ---------- copy buttons: <button data-copy="text"> ----------
  function copyText(text, label) {
    const done = () => toast(`${esc(label || 'Copied')}`, { icon: 'content_copy', ms: 1800 });
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => fallback());
    else fallback();
    function fallback() {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) {} ta.remove();
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-copy]');
    if (b) copyText(b.dataset.copy, b.dataset.copyLabel);
  });
  // Finds a PH mobile number (e.g. a GCash number) in Jin's payment instructions
  function payNumber(text) {
    const m = String(text || '').match(/(\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}/);
    return m ? m[0].replace(/[\s-]/g, '') : '';
  }

  // ---------- images fade in when ready ----------
  function sweep(root) {
    (root || document).querySelectorAll('img.fade:not(.is-loaded)').forEach((img) => {
      if (img.complete && img.naturalWidth) img.classList.add('is-loaded');
    });
  }
  document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('is-loaded'); }, true);
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (t.tagName === 'IMG' && !t.dataset.broken) { t.dataset.broken = '1'; t.classList.add('is-loaded'); t.style.visibility = 'hidden'; }
  }, true);

  // ---------- wire up ----------
  window.addEventListener('orijin:cart', () => { drawBubble(); if ($('#cartDrawer') && !$('#cartDrawer').classList.contains('hidden')) drawDrawer(); });
  window.addEventListener('storage', (e) => { if (e.key === 'orijin_cart') { drawBubble(); drawDrawer(); } });

  window.OrijinUI = { toast, openCart, closeCart, getSettings, getProducts, dateLabel, nextBake, countdown, payNumber, copyText, sweep, esc };

  function boot() {
    drawHeader();
    drawFooter();
    drawBubble();
    new MutationObserver(() => sweep()).observe(document.body, { childList: true, subtree: true });
    sweep();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
