// ORIJIN – renders products from Jin's Google Sheet (via api.js).
// Used by index.html, menu.html and product.html. Load AFTER api.js.
(function () {
  const CATEGORY_ORDER = ['Bread', 'Cookies', 'Cakes', 'More'];
  const CACHE_KEY = 'orijin_products';

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel) => document.querySelector(sel);
  const priceText = (p) => (p.price > 0 ? peso(p.price) : 'Price soon');
  const productUrl = (p) => 'product.html?id=' + encodeURIComponent(p.id);

  function badge(stock, size) {
    const pad = size === 'lg' ? 'px-3 py-1' : 'px-2 py-0.5';
    const look = stock === 'Sold out'
      ? 'bg-surface-variant text-primary border border-primary/40'
      : stock === 'Low stock'
        ? 'bg-secondary text-on-secondary border border-primary'
        : 'bg-primary text-on-primary';
    return `<span class="inline-block ${look} text-label-sm font-title ${pad} rounded-full mb-1">${esc(stock)}</span>`;
  }

  function photo(p, cls) {
    return p.images.length
      ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}" loading="lazy" class="${cls}">`
      : `<div class="w-full h-full flex items-center justify-center font-headline text-headline-sm text-primary/40">ORIJIN</div>`;
  }

  function message(el, text) {
    if (el) el.innerHTML = `<p class="col-span-full text-body-xs text-primary italic text-center py-6">${esc(text)}</p>`;
  }

  // Shows the last copy right away, then refreshes with Jin's latest data
  async function loadProducts(render, onFail) {
    let shown = false;
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      if (c) { render(c); shown = true; }
    } catch (e) {}
    if (!ORIJIN_API || ORIJIN_API.indexOf('PASTE_') === 0) {
      if (!shown) onFail('The menu is not connected yet (set ORIJIN_API in api.js).');
      return;
    }
    try {
      const res = await OrijinAPI.getProducts();
      if (!res.ok) throw new Error(res.error);
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(res.products)); } catch (e) {}
      render(res.products);
    } catch (err) {
      if (!shown) onFail('Could not load the menu. Please refresh the page.');
    }
  }

  function updateCartCount() {
    document.querySelectorAll('[data-cart-count]').forEach((el) => {
      el.textContent = `Cart (${Cart.count()})`;
    });
  }

  function categoriesOf(products) {
    const set = [...new Set(products.map((p) => p.category).filter(Boolean))];
    return set.sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a), ib = CATEGORY_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
  }

  // ---------- cards ----------
  function menuCard(p) {
    const btn = p.available
      ? `<button type="button" data-add="${esc(p.id)}" class="bg-primary text-on-primary px-3 py-1 rounded-full font-headline text-body-xs active:scale-95 transition-transform focus-visible:ring-2 focus-visible:ring-primary">Add to cart</button>`
      : `<button type="button" disabled class="border-2 border-primary/40 text-primary/50 px-3 py-1 rounded-full font-headline text-body-xs cursor-not-allowed">${p.stock === 'Sold out' ? 'Sold out' : 'Unavailable'}</button>`;
    return `
      <div class="bg-surface border-2 border-primary rounded-2xl p-3 flex flex-col justify-between">
        <a href="${productUrl(p)}" class="block w-full h-32 rounded-xl overflow-hidden mb-2 bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          ${photo(p, 'w-full h-full object-cover')}
        </a>
        <div>
          ${badge(p.stock)}
          <h2 class="font-headline text-headline-sm text-primary leading-tight"><a href="${productUrl(p)}" class="hover:underline">${esc(p.name)}</a></h2>
          <p class="text-body-xs text-primary font-medium italic mb-2">${p.calories ? p.calories + ' cal' : '&nbsp;'}</p>
        </div>
        <div class="flex items-center justify-between pt-1">
          <span class="font-title text-body-md text-primary font-semibold">${priceText(p)}</span>
          ${btn}
        </div>
      </div>`;
  }

  function homeCard(p) {
    return `
      <div class="bg-surface border-2 border-primary rounded-2xl p-3 flex flex-col justify-between">
        <div class="w-full h-28 rounded-xl overflow-hidden mb-2 bg-surface-variant">
          ${photo(p, 'w-full h-full object-cover')}
        </div>
        <div>
          ${badge(p.stock)}
          <h3 class="font-headline text-headline-sm text-primary leading-tight">${esc(p.name)}</h3>
          <p class="text-body-xs text-primary font-medium italic mb-2">${p.calories ? p.calories + ' cal' : '&nbsp;'}</p>
        </div>
        <div class="flex items-center justify-between pt-1">
          <span class="font-title text-body-md text-primary font-semibold">${priceText(p)}</span>
          <a href="${productUrl(p)}" class="bg-primary text-on-primary px-3 py-1 rounded-full font-headline text-body-xs active:scale-95 transition-transform focus-visible:ring-2 focus-visible:ring-primary">View</a>
        </div>
      </div>`;
  }

  // ---------- pages ----------
  function initHome() {
    const grid = $('#featuredGrid');
    if (!grid) return;
    loadProducts((products) => {
      let list = products.filter((p) => p.featured);
      if (!list.length) list = products;
      list = list.slice(0, 3);
      grid.innerHTML = list.length ? list.map(homeCard).join('') : '';
      if (!list.length) message(grid, 'New bakes coming soon!');
    }, (msg) => message(grid, msg));
  }

  function initMenu() {
    const grid = $('#productGrid'), pills = $('#categoryPills');
    if (!grid) return;
    let products = [];
    let active = new URLSearchParams(location.search).get('category') || 'All';

    const pillClass = (on) => on
      ? 'bg-primary text-on-primary px-4 py-1.5 rounded-full font-title text-body-xs active:scale-95 transition-transform focus-visible:ring-2 focus-visible:ring-primary'
      : 'border-2 border-primary text-primary px-3.5 py-1 rounded-full font-title text-body-xs bg-surface active:scale-95 transition-transform focus-visible:ring-2 focus-visible:ring-primary';

    function draw() {
      const cats = categoriesOf(products);
      if (active !== 'All' && cats.indexOf(active) < 0) active = 'All';
      if (pills) {
        pills.innerHTML = ['All', ...cats].map((c) =>
          `<button type="button" data-cat="${esc(c)}" aria-pressed="${c === active}" class="${pillClass(c === active)}">${esc(c)}</button>`).join('');
      }
      let list = active === 'All' ? products : products.filter((p) => p.category === active);
      if (filters.availableOnly) list = list.filter((p) => p.available);
      const byName = (a, b) => a.name.localeCompare(b.name);
      if (filters.sort === 'price-asc') list = list.slice().sort((a, b) => a.price - b.price || byName(a, b));
      else if (filters.sort === 'price-desc') list = list.slice().sort((a, b) => b.price - a.price || byName(a, b));
      else if (filters.sort === 'name') list = list.slice().sort(byName);
      else list = list.slice().sort((a, b) => (b.featured - a.featured) || (b.available - a.available)); // stable: keeps Sheet order
      grid.innerHTML = list.map(menuCard).join('');
      if (!list.length) message(grid, !products.length ? 'New bakes coming soon!'
        : filters.availableOnly ? 'Nothing available here right now. Untick "Hide sold-out items" to see everything.'
        : 'Nothing in this category yet.');
      const n = (filters.sort !== 'featured' ? 1 : 0) + (filters.availableOnly ? 1 : 0);
      const count = $('#filtersCount');
      if (count) { count.textContent = n; count.classList.toggle('hidden', !n); }
    }

    // ---- Filters dropdown: sort + hide sold-out (works with the category pills)
    const filters = { sort: 'featured', availableOnly: false };
    const fBtn = $('#filtersBtn'), fPanel = $('#filtersPanel');
    function setPanel(open) {
      if (!fBtn || !fPanel) return;
      fPanel.classList.toggle('hidden', !open);
      fBtn.setAttribute('aria-expanded', String(open));
      const arrow = $('#filtersArrow');
      if (arrow) arrow.style.transform = open ? 'rotate(180deg)' : '';
    }
    if (fBtn && fPanel) {
      fBtn.addEventListener('click', (e) => { e.stopPropagation(); setPanel(fPanel.classList.contains('hidden')); });
      fPanel.addEventListener('click', (e) => e.stopPropagation());
      document.addEventListener('click', () => setPanel(false));
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setPanel(false); fBtn.focus(); } });
      $('#sortSelect').addEventListener('change', (e) => { filters.sort = e.target.value; draw(); });
      $('#availableOnly').addEventListener('change', (e) => { filters.availableOnly = e.target.checked; draw(); });
      $('#filtersReset').addEventListener('click', () => {
        filters.sort = 'featured'; filters.availableOnly = false;
        $('#sortSelect').value = 'featured'; $('#availableOnly').checked = false;
        draw();
      });
      $('#filtersDone').addEventListener('click', () => { setPanel(false); fBtn.focus(); });
    }

    if (pills) pills.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      active = b.dataset.cat;
      const url = new URL(location.href);
      if (active === 'All') url.searchParams.delete('category'); else url.searchParams.set('category', active);
      history.replaceState(null, '', url);
      draw();
    });

    grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-add]');
      if (!b) return;
      const prod = products.find((x) => x.id === b.dataset.add);
      const inCart = (Cart.get().find((i) => i.id === b.dataset.add) || {}).qty || 0;
      if (prod && inCart >= (prod.maxQty || 50)) {
        b.textContent = 'Max in cart';
        setTimeout(() => { b.textContent = 'Add to cart'; }, 1500);
        return;
      }
      Cart.add(b.dataset.add, 1);
      updateCartCount();
      b.textContent = 'Added ✓';
      setTimeout(() => { b.textContent = 'Add to cart'; }, 1200);
    });

    loadProducts((list) => { products = list; draw(); }, (msg) => message(grid, msg));
  }

  function initProduct() {
    const root = $('#productRoot');
    if (!root) return;
    const id = new URLSearchParams(location.search).get('id');
    let qty = 1;

    loadProducts((products) => {
      const p = products.find((x) => x.id === id) || (!id && products[0]);
      if (!p) {
        root.innerHTML = `<p class="text-body-md text-primary text-center py-10">This product is not available.<br>
          <a href="menu.html" class="font-bold underline">Back to the catalog</a></p>`;
        return;
      }
      document.title = p.name + ' – ORIJIN';
      const tabs = p.images.length > 1 ? `
        <div class="grid grid-cols-3 gap-2" id="photoTabs">
          ${p.images.map((src, i) => `<button type="button" data-photo="${i}" class="py-2.5 rounded-2xl font-title text-body-xs text-primary text-center focus-visible:ring-2 focus-visible:ring-primary ${i === 0 ? 'border-2 border-primary bg-secondary/80 shadow-sm' : 'bg-secondary/40 border border-primary/20 hover:bg-secondary/60'}">Photo ${i + 1}</button>`).join('')}
        </div>` : '';
      const nut = (val, label, unit) =>
        `<div><span class="font-headline text-headline-md text-primary block leading-tight">${esc(val)}${unit}</span><span class="text-body-xs text-primary font-body">${label}</span></div>`;

      root.innerHTML = `
        <nav class="text-body-xs text-primary font-body flex items-center gap-1.5">
          <a href="menu.html" class="hover:underline focus-visible:ring-2 focus-visible:ring-primary rounded">Catalog</a>
          <span class="text-primary font-bold">/</span>
          <a href="menu.html?category=${encodeURIComponent(p.category)}" class="hover:underline focus-visible:ring-2 focus-visible:ring-primary rounded">${esc(p.category)}</a>
          <span class="text-primary font-bold">/</span>
          <span class="font-title text-primary">${esc(p.name)}</span>
        </nav>

        <div class="border-2 border-primary rounded-3xl overflow-hidden bg-surface-variant relative shadow-sm">
          ${p.images.length
            ? `<img id="mainPhoto" src="${esc(p.images[0])}" alt="${esc(p.name)}" class="w-full h-72 object-cover">`
            : `<div class="h-72 flex items-center justify-center font-headline text-headline-md text-primary/40">ORIJIN</div>`}
        </div>
        ${tabs}

        <div class="flex flex-col gap-3 pt-2">
          <div>
            ${badge(p.stock, 'lg')}
            <h1 class="font-headline text-display-lg-mobile text-primary leading-tight">${esc(p.name)}</h1>
            <p class="font-title text-title-lg text-primary mt-1 font-semibold">${priceText(p)}</p>
            ${p.available && p.quantity !== null && p.stock === 'Low stock' ? `<p class="text-body-xs text-primary font-bold mt-0.5">Only ${p.quantity} left</p>` : ''}
          </div>
          ${p.description ? `<p class="text-body-xs text-primary italic leading-relaxed">${esc(p.description)}</p>` : ''}
          ${p.ingredients ? `<p class="text-body-xs text-primary italic leading-relaxed"><span class="font-bold not-italic">Ingredients:</span> ${esc(p.ingredients)}</p>` : ''}

          <div class="border-2 border-primary rounded-3xl p-4 bg-surface mt-1">
            <h2 class="font-headline text-headline-sm text-primary mb-3">Nutritional Value</h2>
            <div class="grid grid-cols-4 text-center divide-x divide-primary/10">
              ${nut(p.calories, 'calories', '')}${nut(p.protein, 'Protein', 'g')}${nut(p.carbs, 'Carbs', 'g')}${nut(p.fat, 'Fat', 'g')}
            </div>
          </div>

          <div class="flex items-center gap-3 pt-2">
            <div class="flex items-center justify-between border-2 border-primary rounded-full px-4 py-2 w-32 bg-surface">
              <button type="button" id="qtyMinus" class="font-headline text-headline-sm text-primary leading-none active:scale-90 focus-visible:ring-2 focus-visible:ring-primary rounded-full" aria-label="Decrease quantity">-</button>
              <span id="qtyValue" class="font-headline text-title-md text-primary">${qty}</span>
              <button type="button" id="qtyPlus" class="font-headline text-headline-sm text-primary leading-none active:scale-90 focus-visible:ring-2 focus-visible:ring-primary rounded-full" aria-label="Increase quantity">+</button>
            </div>
            ${p.available
              ? `<button type="button" id="addToCart" class="flex-1 bg-primary text-on-primary py-3 rounded-full font-headline text-title-md text-center shadow-md active:scale-95 transition-transform focus-visible:ring-2 focus-visible:ring-primary">Add to cart</button>`
              : `<button type="button" disabled class="flex-1 border-2 border-primary/40 text-primary/50 py-3 rounded-full font-headline text-title-md text-center cursor-not-allowed">${p.stock === 'Sold out' ? 'Sold out' : 'Unavailable'}</button>`}
          </div>
        </div>`;

      // Can't add more than what's left, counting what's already in the cart
      const inCart = (Cart.get().find((i) => i.id === p.id) || {}).qty || 0;
      const room = Math.max(0, (p.maxQty || 50) - inCart);
      const setQty = (n) => { qty = Math.max(1, Math.min(Math.max(1, room), n)); $('#qtyValue').textContent = qty; };
      if (p.available && room === 0 && $('#addToCart')) {
        $('#addToCart').disabled = true;
        $('#addToCart').textContent = 'All available are in your cart';
      }
      $('#qtyMinus').onclick = () => setQty(qty - 1);
      $('#qtyPlus').onclick = () => setQty(qty + 1);
      const add = $('#addToCart');
      if (add) add.onclick = () => { Cart.add(p.id, qty); location.href = 'checkout.html'; };

      const tabsEl = $('#photoTabs');
      if (tabsEl) tabsEl.onclick = (e) => {
        const b = e.target.closest('[data-photo]');
        if (!b) return;
        $('#mainPhoto').src = p.images[Number(b.dataset.photo)];
        tabsEl.querySelectorAll('[data-photo]').forEach((x) => {
          const on = x === b;
          x.className = 'py-2.5 rounded-2xl font-title text-body-xs text-primary text-center focus-visible:ring-2 focus-visible:ring-primary ' +
            (on ? 'border-2 border-primary bg-secondary/80 shadow-sm' : 'bg-secondary/40 border border-primary/20 hover:bg-secondary/60');
        });
      };
    }, (msg) => { root.innerHTML = `<p class="text-body-md text-primary text-center py-10">${esc(msg)}</p>`; });
  }

  // ---------- checkout: order summary + delivery/pick-up ----------
  const SETTINGS_KEY = 'orijin_settings';
  const MODE_KEY = 'orijin_mode';

  // Settings (delivery fee, payment instructions). Cached for this tab; a new tab gets fresh values.
  async function loadSettings() {
    try {
      // Short-lived copy: dates close at the cut-off, and Jin may change Settings
      const c = JSON.parse(sessionStorage.getItem(SETTINGS_KEY) || 'null');
      if (c && c.settings && Array.isArray(c.settings.fulfillmentDates) &&
          Date.now() - c.at < 5 * 60 * 1000) return c.settings;
    } catch (e) {}
    try {
      const res = await OrijinAPI.getSettings();
      if (res.ok) {
        try { sessionStorage.setItem(SETTINGS_KEY, JSON.stringify({ at: Date.now(), settings: res.settings })); } catch (e) {}
        return res.settings;
      }
    } catch (e) {}
    return { deliveryFee: 0, paymentInstructions: '' };
  }

  // Same rules as the backend, so customers see problems before submitting
  const MOBILE_RE = /^(09\d{9}|\+639\d{9})$/;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const LAST_ORDER_KEY = 'orijin_last_order';
  const TRACK_KEY = 'orijin_track';

  // 'Thu, Dec 10' style label for a yyyy-MM-dd date (no time-zone surprises)
  function dateLabel(d) {
    const [y, m, day] = String(d).split('-').map(Number);
    if (!y) return d;
    const dt = new Date(Date.UTC(y, m - 1, day));
    return dt.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }

  // Shrinks a photo to at most 1600px (JPEG) so it uploads quickly on mobile data
  async function toUploadImage(file) {
    if (!file || !/^image\//.test(file.type)) throw new Error('The screenshot must be a photo file.');
    if (file.size > 15 * 1024 * 1024) throw new Error('That file is too large. Please use a screenshot under 15 MB.');
    const readRaw = () => new Promise((ok, bad) => {
      const r = new FileReader();
      r.onload = () => ok({ type: file.type, data: String(r.result).split(',')[1] });
      r.onerror = () => bad(new Error('Could not read the file.'));
      r.readAsDataURL(file);
    });
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const data = c.toDataURL('image/jpeg', 0.82).split(',')[1];
      if (data.length * 0.75 > 5 * 1024 * 1024) throw new Error('too big');
      return { type: 'image/jpeg', data: data };
    } catch (e) {
      if (file.size > 5 * 1024 * 1024) throw new Error('That screenshot is too large (max 5 MB).');
      return readRaw();
    }
  }

  function showFieldError(field, msg) {
    const el = document.querySelector(`[data-error-for="${field}"]`);
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('hidden', !msg);
  }

  function initCheckout() {
    const list = $('#summaryItems');
    if (!list) return;
    const modeButtons = document.querySelectorAll('[data-mode]');
    const addressField = $('#addressField');
    let products = [];
    let deliveryFee = 0;
    let mode = 'Delivery';
    try { mode = sessionStorage.getItem(MODE_KEY) === 'Pickup' ? 'Pickup' : 'Delivery'; } catch (e) {}

    const ON = 'bg-primary text-on-primary py-2 px-3 rounded-full font-headline text-body-md flex items-center justify-center gap-2 active:scale-95 transition-transform focus-visible:ring-2 focus-visible:ring-primary';
    const OFF = 'border-2 border-primary text-primary py-2 px-3 rounded-full font-headline text-body-md flex items-center justify-center gap-2 bg-surface active:scale-95 transition-transform focus-visible:ring-2 focus-visible:ring-primary';
    const DOT_ON = '<span class="w-3.5 h-3.5 rounded-full bg-white flex items-center justify-center"><span class="w-1.5 h-1.5 rounded-full bg-primary"></span></span>';
    const DOT_OFF = '<span class="w-3.5 h-3.5 rounded-full border-2 border-primary"></span>';

    function drawMode() {
      modeButtons.forEach((b) => {
        const on = b.dataset.mode === mode;
        b.className = on ? ON : OFF;
        b.setAttribute('aria-pressed', String(on));
        b.innerHTML = (on ? DOT_ON : DOT_OFF) + `<span>${b.dataset.mode === 'Pickup' ? 'Pick-up' : 'Delivery'}</span>`;
      });
      if (addressField) addressField.hidden = mode !== 'Delivery';
      const dl = $('#dateLabel');
      if (dl) dl.textContent = mode === 'Delivery' ? 'Delivery date' : 'Pick-up date';
    }

    function drawSummary() {
      const byId = {};
      products.forEach((p) => { byId[p.id] = p; });
      // Drop items that are no longer on the menu
      const cart = Cart.get().filter((i) => byId[i.id]);
      if (cart.length !== Cart.get().length) Cart.save(cart);

      if (!cart.length) {
        list.innerHTML = `<p class="text-body-md text-white/90 italic">Your cart is empty. <a href="menu.html" class="underline font-bold text-secondary">Browse the menu</a></p>`;
      } else {
        list.innerHTML = cart.map((i) => {
          const p = byId[i.id];
          const img = p.images.length
            ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}" class="w-14 h-14 rounded-2xl object-cover border border-white/20">`
            : `<div class="w-14 h-14 rounded-2xl border border-white/20"></div>`;
          return `
            <div class="flex items-center justify-between gap-3" data-line="${esc(p.id)}">
              <div class="flex items-center gap-3">
                ${img}
                <div>
                  <h3 class="font-headline text-title-md text-white leading-tight">${esc(p.name)}</h3>
                  <span class="text-body-xs text-secondary font-body">${peso(p.price)} each</span>
                  <div class="flex items-center gap-2 mt-1">
                    <button type="button" data-dec="${esc(p.id)}" aria-label="Fewer ${esc(p.name)}" class="w-6 h-6 rounded-full border border-white text-white leading-none focus-visible:ring-2 focus-visible:ring-secondary">-</button>
                    <span class="text-body-xs text-white font-bold min-w-[1.5rem] text-center" data-qty="${esc(p.id)}">${i.qty}</span>
                    <button type="button" data-inc="${esc(p.id)}" aria-label="More ${esc(p.name)}" ${i.qty >= (p.maxQty || 50) ? 'disabled' : ''} class="w-6 h-6 rounded-full border border-white text-white leading-none disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-secondary">+</button>
                    <button type="button" data-remove="${esc(p.id)}" class="text-body-xs text-secondary underline ml-1 focus-visible:ring-2 focus-visible:ring-secondary rounded">Remove</button>
                  </div>
                  ${!p.available ? '<span class="text-body-xs text-secondary font-bold">Sold out: please remove</span>' : ''}
                </div>
              </div>
              <span class="font-title text-title-md text-white font-semibold">${peso(p.price * i.qty)}</span>
            </div>`;
        }).join('');
      }

      const subtotal = cart.reduce((s, i) => s + byId[i.id].price * i.qty, 0);
      const fee = mode === 'Delivery' && cart.length ? deliveryFee : 0;
      $('#summarySubtotal').textContent = peso(subtotal);
      $('#summaryFee').textContent = peso(fee);
      $('#summaryTotal').textContent = peso(subtotal + fee);
    }

    // Edit or remove items right in the summary (never above what's available)
    list.addEventListener('click', (e) => {
      const t = e.target.closest('[data-inc],[data-dec],[data-remove]');
      if (!t) return;
      const id = t.dataset.inc || t.dataset.dec || t.dataset.remove;
      const line = Cart.get().find((i) => i.id === id);
      const p = products.find((x) => x.id === id);
      if (!line) return;
      if (t.dataset.remove) Cart.remove(id);
      else if (t.dataset.dec) Cart.setQty(id, line.qty - 1);
      else Cart.setQty(id, Math.min(line.qty + 1, (p && p.maxQty) || 50));
      drawSummary();
    });

    modeButtons.forEach((b) => b.addEventListener('click', () => {
      mode = b.dataset.mode;
      try { sessionStorage.setItem(MODE_KEY, mode); } catch (e) {}
      drawMode();
      drawSummary();
    }));
    drawMode();

    loadSettings().then((st) => {
      deliveryFee = Number(st.deliveryFee) || 0;
      const info = $('#paymentInfo');
      if (info) info.textContent = st.paymentInstructions || 'Payment instructions will be sent to your email.';
      const sel = $('#dateInput');
      if (sel) {
        const dates = st.fulfillmentDates || [];
        sel.innerHTML = dates.length
          ? '<option value="">Choose a date</option>' + dates.map((d) => `<option value="${esc(d)}">${esc(dateLabel(d))}</option>`).join('')
          : '<option value="">No dates open right now</option>';
        const note = $('#cutoffNote');
        if (note) note.textContent = st.cutoffHours ? `Preorders close ${st.cutoffHours} hours before the day.` : '';
      }
      if (products.length) drawSummary();
    });

    // ---- Place the order
    const btn = $('#placeOrderBtn');
    const formError = $('#formError');
    const fields = { name: $('#nameInput'), mobile: $('#mobileInput'), email: $('#emailInput'), address: $('#addressInput'),
      date: $('#dateInput'), consent: $('#consentInput'), payment: $('#payRef') };
    const payFile = $('#payFile');
    if (payFile) payFile.addEventListener('change', () => {
      showFieldError('payment', '');
      const prev = $('#payPreview'), f = payFile.files && payFile.files[0];
      if (prev) { prev.hidden = !f; if (f) prev.src = URL.createObjectURL(f); }
    });
    Object.keys(fields).forEach((k) => fields[k] && fields[k].addEventListener(k === 'consent' || k === 'date' ? 'change' : 'input', () => showFieldError(k, '')));

    function validate() {
      const v = {
        name: (fields.name.value || '').trim(),
        mobile: (fields.mobile.value || '').replace(/[\s-]/g, ''),
        email: (fields.email.value || '').trim(),
        address: fields.address ? (fields.address.value || '').trim() : '',
        date: fields.date ? fields.date.value : '',
        consent: !!(fields.consent && fields.consent.checked),
        ref: fields.payment ? (fields.payment.value || '').replace(/\s/g, '') : '',
        file: payFile && payFile.files ? payFile.files[0] : null
      };
      const errs = {};
      if (!v.name) errs.name = 'Please enter your full name.';
      if (!v.mobile) errs.mobile = 'Please enter your mobile number.';
      else if (!MOBILE_RE.test(v.mobile)) errs.mobile = 'Use an 11-digit number like 09171234567.';
      if (!v.email) errs.email = 'Please enter your email.';
      else if (!EMAIL_RE.test(v.email)) errs.email = 'Check your email, e.g. name@email.com.';
      if (mode === 'Delivery' && !v.address) errs.address = 'Please enter your delivery address, or switch to Pick-up.';
      if (!v.date) errs.date = 'Please choose a ' + (mode === 'Delivery' ? 'delivery' : 'pick-up') + ' date.';
      if (v.ref || v.file) {
        if (!/^[A-Za-z0-9-]{4,30}$/.test(v.ref)) errs.payment = 'Enter the reference number from your GCash or bank receipt.';
        else if (!v.file) errs.payment = 'Attach the screenshot of your payment.';
        else if (!/^image\//.test(v.file.type)) errs.payment = 'The screenshot must be a photo file.';
      }
      if (!v.consent) errs.consent = 'Please tick the box to agree to how we use your details.';
      ['name', 'mobile', 'email', 'address', 'date', 'payment', 'consent'].forEach((k) => showFieldError(k, errs[k]));
      return { v, errs };
    }

    function showFormError(msg) {
      if (!formError) return;
      formError.textContent = msg || '';
      formError.classList.toggle('hidden', !msg);
    }

    if (btn) btn.addEventListener('click', async () => {
      showFormError('');
      if (!Cart.get().length) { showFormError('Your cart is empty. Add something from the menu first.'); return; }
      const soldOut = Cart.get().map((i) => products.find((x) => x.id === i.id)).filter((p) => p && !p.available);
      if (soldOut.length) { showFormError(soldOut[0].name + ' is sold out. Please remove it from your cart.'); return; }
      const { v, errs } = validate();
      const firstBad = Object.keys(errs)[0];
      if (firstBad) { fields[firstBad] && fields[firstBad].focus(); showFormError('Please fix the highlighted fields.'); return; }

      btn.disabled = true;
      const label = btn.textContent;
      btn.textContent = 'Placing your order…';
      try {
        let payment;
        if (v.ref && v.file) {
          btn.textContent = 'Uploading your screenshot…';
          try { payment = { ref: v.ref, image: await toUploadImage(v.file) }; }
          catch (err) { showFieldError('payment', String(err.message || err)); showFormError('Please fix the highlighted fields.'); return; }
          btn.textContent = 'Placing your order…';
        }
        const res = await OrijinAPI.placeOrder({
          name: v.name, mobile: v.mobile, email: v.email, mode: mode,
          address: mode === 'Delivery' ? v.address : '', notes: '',
          fulfillmentDate: v.date, payment: payment
        }, Cart.get());
        if (!res.ok) { showFormError(res.error || 'Something went wrong. Please try again.'); return; } // cart is kept
        try { sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(res.order)); } catch (e) {}
        Cart.clear();
        location.href = 'confirmation.html';
      } catch (err) {
        showFormError('We could not reach the shop. Check your connection and try again. Your cart is saved.');
      } finally {
        btn.disabled = false;
        btn.textContent = label;
      }
    });
    loadProducts((p) => { products = p; drawSummary(); },
      (msg) => { list.innerHTML = `<p class="text-body-md text-white/90 italic">${esc(msg)}</p>`; });
  }

  // ---------- confirmation page ----------
  function goTrack(orderId, email) {
    try { sessionStorage.setItem(TRACK_KEY, JSON.stringify({ orderId, email })); } catch (e) {}
    location.href = 'tracking.html';
  }

  function initConfirmation() {
    const box = $('#confItems');
    if (!box) return;
    let o = null;
    try { o = JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY) || 'null'); } catch (e) {}
    if (!o) {
      box.innerHTML = '<p class="text-body-xs text-primary">No recent order found on this device. <a href="tracking.html" class="font-bold underline">Track an order</a></p>';
      $('#confOrderId').textContent = 'Order';
      return;
    }
    $('#confOrderId').textContent = 'Order #' + o.orderId;
    $('#confStatus').innerHTML = 'Status: <b>' + esc(o.status) + '</b>' +
      (o.fulfillmentDate ? ' · ' + (o.mode === 'Delivery' ? 'Delivery' : 'Pick-up') + ' on <b>' + esc(dateLabel(o.fulfillmentDate)) + '</b>' : '');
    box.innerHTML = o.items.map((l) => `
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3">
          ${l.image ? `<img src="${esc(l.image)}" alt="${esc(l.name)}" class="w-12 h-12 rounded-xl object-cover border border-primary/20">` : '<div class="w-12 h-12 rounded-xl border border-primary/20"></div>'}
          <div>
            <h3 class="font-headline text-title-md text-primary leading-tight">${esc(l.name)}</h3>
            <span class="text-body-xs text-primary font-body">Qty ${l.qty} × ${peso(l.price)}</span>
          </div>
        </div>
        <span class="font-title text-body-md text-primary font-semibold">${peso(l.lineTotal)}</span>
      </div>`).join('');
    $('#confSubtotal').textContent = peso(o.subtotal);
    $('#confFee').textContent = peso(o.deliveryFee);
    $('#confTotal').textContent = peso(o.total);
    const delivery = o.mode === 'Delivery';
    $('#confDetailsTitle').textContent = delivery ? 'Delivery Details' : 'Pick-up Details';
    const row = (k, v) => `<span class="font-title font-bold">${k}</span><span>${esc(v)}</span>`;
    $('#confDetails').innerHTML = row('Name', o.name) + row(delivery ? 'Address' : 'Mode', delivery ? o.address : 'Pick-up') +
      row('Phone', o.mobile) + row('Email', o.email);
    loadSettings().then((st) => {
      $('#confPayment').textContent = o.paymentSubmitted
        ? 'We received your payment screenshot. Jin will check it and start baking.'
        : (o.paymentError || st.paymentInstructions || 'Payment instructions were sent to your email.') +
          ' You can send your payment screenshot from the Track Order page.';
    });
    const t = $('#confTrack');
    if (t) t.addEventListener('click', (e) => { e.preventDefault(); goTrack(o.orderId, o.email); });
  }

  // ---------- tracking page ----------
  const STEP_ICON = { payment: 'credit_card', baking: 'microwave', ready: 'local_shipping', done: 'package_2' };

  function fmtTime(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' }) + '  |  ' +
      d.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' });
  }

  function initTracking() {
    const form = $('#trkForm');
    if (!form) return;
    const idIn = $('#trkIdInput'), emIn = $('#trkEmailInput'), err = $('#trkError'), result = $('#trkResult');
    const showErr = (m) => { err.textContent = m || ''; err.classList.toggle('hidden', !m); };

    async function lookup(orderId, email) {
      showErr('');
      if (!orderId || !email) { showErr('Enter your order number and email.'); return; }
      result.hidden = true;
      showErr('Looking up your order…');
      try {
        const res = await OrijinAPI.trackOrder(orderId, email);
        if (!res.ok) { showErr(res.error); return; }
        showErr('');
        render(res.order);
      } catch (e) {
        showErr('We could not reach the shop. Please try again.');
      }
    }

    function render(o) {
      $('#trkOrderId').textContent = 'Order #' + o.orderId;
      $('#trkCancelled').hidden = !o.cancelled;
      const dEl = $('#trkDate');
      if (dEl) dEl.innerHTML = o.fulfillmentDate ? (o.mode === 'Delivery' ? 'Delivery' : 'Pick-up') + ' on <b>' + esc(dateLabel(o.fulfillmentDate)) + '</b>' : '';
      drawPayBox(o);
      $('#trkItems').innerHTML = o.items.map((l) => `
        <div class="flex items-center gap-3">
          ${l.image ? `<img src="${esc(l.image)}" alt="${esc(l.name)}" class="w-14 h-14 rounded-2xl object-cover border border-primary/20">` : '<div class="w-14 h-14 rounded-2xl border border-primary/20"></div>'}
          <div>
            <h2 class="font-headline text-title-md text-primary leading-tight">${esc(l.name)}</h2>
            <span class="text-body-xs text-primary font-body">Qty ${l.qty}</span>
          </div>
        </div>`).join('');
      $('#trkSteps').innerHTML = o.steps.map((st, i) => {
        const line = i < o.steps.length - 1
          ? `<div class="absolute left-[27px] top-14 h-6 ${o.steps[i + 1].done ? 'w-0.5 bg-primary' : 'border-l-2 border-dashed border-primary'}"></div>` : '';
        const circle = st.done
          ? 'w-14 h-14 rounded-full bg-primary text-on-primary flex items-center justify-center shadow-sm shrink-0'
          : 'w-14 h-14 rounded-full border-2 border-primary bg-surface text-primary flex items-center justify-center shrink-0';
        const when = st.done && st.at ? fmtTime(st.at) : (st.done ? 'Done' : 'Not yet');
        return `
          <div class="flex items-center gap-4 relative z-10" data-step="${esc(st.key)}" data-done="${st.done}">
            ${line}
            <div class="${circle}"><span class="material-symbols-outlined text-headline-md">${STEP_ICON[st.key] || 'check'}</span></div>
            <div>
              <h3 class="font-headline text-headline-sm text-primary leading-tight">${esc(st.label)}</h3>
              <p class="text-body-xs text-primary font-body mt-0.5">${esc(when)}</p>
            </div>
          </div>`;
      }).join('');
      result.hidden = false;
    }

    // Payment proof upload for orders still waiting for payment
    function drawPayBox(o) {
      const box = $('#trkPay');
      if (!box) return;
      if (o.status !== 'For Payment') { box.hidden = true; return; }
      box.hidden = false;
      box.innerHTML = o.paymentSubmitted
        ? '<p class="text-body-xs text-primary text-center"><b>Payment screenshot received.</b> Jin will confirm it soon.</p>'
        : `<h2 class="font-headline text-headline-sm text-primary">Send your payment proof</h2>
           <input type="text" id="trkRef" maxlength="30" placeholder="GCash reference number" class="w-full px-3 py-1.5 rounded-full border-2 border-primary bg-white text-primary text-body-xs">
           <input type="file" id="trkFile" accept="image/*" class="w-full text-body-xs text-primary file:mr-2 file:px-3 file:py-1 file:rounded-full file:border-2 file:border-primary file:bg-white file:text-primary">
           <button type="button" id="trkPayBtn" class="self-center bg-primary text-on-primary px-6 py-1.5 rounded-full font-headline text-body-md disabled:opacity-60">Send</button>
           <p id="trkPayMsg" class="text-body-xs font-bold text-center" role="status"></p>`;
      const btnP = $('#trkPayBtn');
      if (!btnP) return;
      btnP.onclick = async () => {
        const msg = $('#trkPayMsg');
        const ref = ($('#trkRef').value || '').replace(/\s/g, '');
        const f = $('#trkFile').files[0];
        msg.className = 'text-body-xs font-bold text-center text-[#B3261E]';
        if (!/^[A-Za-z0-9-]{4,30}$/.test(ref)) { msg.textContent = 'Enter the reference number from your receipt.'; return; }
        if (!f) { msg.textContent = 'Attach the screenshot of your payment.'; return; }
        btnP.disabled = true; msg.className = 'text-body-xs font-bold text-center text-primary'; msg.textContent = 'Uploading…';
        try {
          const res = await OrijinAPI.submitPayment(o.orderId, emIn.value.trim(), { ref: ref, image: await toUploadImage(f) });
          if (!res.ok) { msg.className = 'text-body-xs font-bold text-center text-[#B3261E]'; msg.textContent = res.error; return; }
          o.paymentSubmitted = true; drawPayBox(o);
        } catch (err) {
          msg.className = 'text-body-xs font-bold text-center text-[#B3261E]';
          msg.textContent = err && err.message ? err.message : 'Upload failed. Please try again.';
        } finally { btnP.disabled = false; }
      };
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      lookup(idIn.value.trim(), emIn.value.trim());
    });

    // Arrived from the home page or confirmation page (kept out of the URL for privacy)
    let pre = null;
    try { pre = JSON.parse(sessionStorage.getItem(TRACK_KEY) || 'null'); sessionStorage.removeItem(TRACK_KEY); } catch (e) {}
    const q = new URLSearchParams(location.search);
    if (!pre && q.get('orderId')) pre = { orderId: q.get('orderId'), email: q.get('email') || '' };
    if (pre) { idIn.value = pre.orderId || ''; emIn.value = pre.email || ''; lookup(idIn.value.trim(), emIn.value.trim()); }
  }

  function initHomeTrackForm() {
    const f = $('#homeTrackForm');
    if (!f) return;
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      goTrack(f.orderId.value.trim(), f.email.value.trim());
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    updateCartCount();
    initHome();
    initMenu();
    initProduct();
    initCheckout();
    initConfirmation();
    initTracking();
    initHomeTrackForm();
  });
})();
