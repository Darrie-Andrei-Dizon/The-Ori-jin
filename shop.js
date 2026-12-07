// ORIJIN – renders products from Jin's Google Sheet (via api.js).
// Used by index.html, menu.html and product.html. Load AFTER api.js.
(function () {
  const CATEGORY_ORDER = ['Bread', 'Cookies', 'Cakes', 'More'];
  const CACHE_KEY = 'orijin_products';

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel) => document.querySelector(sel);
  const UI = window.OrijinUI || { toast() {}, openCart() {} };
  const priceText = (p) => (p.price > 0 ? peso(p.price) : 'Price soon');
  const productUrl = (p) => 'product.html?id=' + encodeURIComponent(p.id);
  const inCartQty = (id) => (Cart.get().find((i) => i.id === id) || {}).qty || 0;
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function badge(stock, size) {
    const pad = size === 'lg' ? 'px-3 py-1 text-body-xs' : 'px-2.5 py-0.5 text-label-sm';
    const look = stock === 'Sold out'
      ? 'bg-surface text-primary border-2 border-primary/50'
      : stock === 'Low stock'
        ? 'bg-secondary text-primary border-2 border-primary'
        : 'bg-primary text-on-primary border-2 border-primary';
    return `<span class="inline-block ${look} font-title ${pad} rounded-full">${esc(stock)}</span>`;
  }

  function photo(p, cls) {
    return p.images.length
      ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}" loading="lazy" class="fade ph ${cls}">`
      : `<div class="w-full h-full flex items-center justify-center halftone opacity-20"></div>`;
  }

  function message(el, text, action) {
    if (el) el.innerHTML = `
      <div class="col-span-full flex flex-col items-center text-center gap-3 py-14">
        <div class="w-20 h-20 rounded-full halftone opacity-25"></div>
        <p class="font-headline text-headline-md text-primary max-w-sm">${esc(text)}</p>
        ${action || ''}
      </div>`;
  }

  function skeletons(el, n) {
    if (!el) return;
    el.innerHTML = Array.from({ length: n }, () => `
      <div class="rounded-2xl border-2 border-primary/15 p-2.5" aria-hidden="true">
        <div class="skel aspect-square"></div>
        <div class="skel h-4 w-3/4 mt-3"></div>
        <div class="skel h-4 w-1/3 mt-2"></div>
      </div>`).join('');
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
      if (!shown) onFail('We couldn\'t load the menu. Check your connection and refresh.');
    }
  }

  function updateCartCount() {
    document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = `Cart (${Cart.count()})`; });
  }

  function categoriesOf(products) {
    const set = [...new Set(products.map((p) => p.category).filter(Boolean))];
    return set.sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a), ib = CATEGORY_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
  }

  // ---------- product card (menu, home, "you might also like") ----------
  // When the item is already in the cart, the button turns into a − qty + stepper.
  function cardAction(p) {
    if (!p.available) {
      return `<span class="h-10 px-3 rounded-full border-2 border-primary/30 text-primary/50 font-title text-label-sm whitespace-nowrap inline-flex items-center">${p.stock === 'Sold out' ? 'Sold out' : 'Unavailable'}</span>`;
    }
    const q = inCartQty(p.id), max = p.maxQty || 50;
    if (!q) {
      return `<button type="button" data-add="${esc(p.id)}" class="btn-solid h-10 w-10 sm:w-auto sm:px-4 rounded-full bg-primary text-on-primary font-title text-body-sm inline-flex items-center justify-center gap-1" aria-label="Add ${esc(p.name)} to cart">
        <span class="material-symbols-outlined text-[20px]" aria-hidden="true">add</span><span class="hidden sm:inline">Add</span></button>`;
    }
    return `<div class="h-10 rounded-full bg-primary text-on-primary inline-flex items-center" role="group" aria-label="${esc(p.name)} in cart">
        <button type="button" data-card-dec="${esc(p.id)}" class="w-9 h-full font-headline text-headline-md" aria-label="One less ${esc(p.name)}">−</button>
        <span class="min-w-[1.5rem] text-center font-title text-body-sm"><span class="${reduced ? '' : 'tick'}">${q}</span></span>
        <button type="button" data-card-inc="${esc(p.id)}" ${q >= max ? 'disabled' : ''} class="w-9 h-full font-headline text-headline-md disabled:opacity-40" aria-label="One more ${esc(p.name)}">+</button>
      </div>`;
  }

  function productCard(p) {
    const few = p.available && p.quantity !== null && p.quantity !== undefined && p.quantity <= 5;
    return `
      <article class="card relative rounded-2xl border-2 border-primary bg-surface p-2.5 flex flex-col" data-card="${esc(p.id)}">
        <a href="${productUrl(p)}" class="relative block aspect-square rounded-xl overflow-hidden bg-surface-variant" tabindex="-1" aria-hidden="true">
          ${photo(p, 'w-full h-full object-cover')}
          <span class="absolute left-2 top-2">${badge(p.stock)}</span>
          ${p.available ? '' : '<span class="absolute inset-0 bg-surface/50"></span>'}
        </a>
        <div class="px-1 pt-3 flex-1 flex flex-col">
          <h3 class="font-headline text-headline-sm md:text-headline-md text-primary leading-tight">
            <a href="${productUrl(p)}" class="hover:underline underline-offset-2">${esc(p.name)}</a></h3>
          <p class="text-body-xs text-primary/70 mt-0.5">${few ? `<b class="text-primary">Only ${p.quantity} left</b>` : p.calories ? p.calories + ' cal per piece' : esc(p.category)}</p>
          <div class="mt-auto pt-3 flex items-center justify-between gap-2">
            <span class="font-headline text-headline-md text-primary whitespace-nowrap">${priceText(p)}</span>
            <span data-action class="shrink-0">${cardAction(p)}</span>
          </div>
        </div>
      </article>`;
  }

  // Add / − / + on any grid of product cards
  function bindCardActions(grid, getList) {
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-add],[data-card-inc],[data-card-dec]');
      if (!b) return;
      const id = b.dataset.add || b.dataset.cardInc || b.dataset.cardDec;
      const p = getList().find((x) => x.id === id);
      if (!p) return;
      const q = inCartQty(id), max = p.maxQty || 50;
      if (b.dataset.cardDec) { Cart.setQty(id, q - 1); return; }
      if (q >= max) { UI.toast(`That's all the ${esc(p.name)} we have right now.`, { icon: 'info' }); return; }
      Cart.add(id, 1);
      if (b.dataset.add) {
        UI.toast(`<b>${esc(p.name)}</b> added to your cart.`, { image: p.images[0], action: { label: 'View cart', onClick: UI.openCart } });
        const card = grid.querySelector(`[data-card="${CSS.escape(id)}"] [data-action] button`);
        if (card) card.focus();
      }
    });
    // Keep the card buttons in step with the cart (drawer edits, other tabs)
    window.addEventListener('orijin:cart', () => {
      const list = getList();
      grid.querySelectorAll('[data-card]').forEach((el) => {
        const p = list.find((x) => x.id === el.dataset.card);
        const slot = el.querySelector('[data-action]');
        if (!p || !slot) return;
        const had = document.activeElement && slot.contains(document.activeElement);
        const kind = had ? (document.activeElement.dataset.cardInc ? 'inc' : document.activeElement.dataset.cardDec ? 'dec' : 'add') : '';
        slot.innerHTML = cardAction(p);
        if (had) { // keep keyboard focus on the control the person was using
          const t = slot.querySelector(kind === 'dec' ? '[data-card-dec]' : kind === 'inc' ? '[data-card-inc]' : 'button') || slot.querySelector('button');
          if (t) t.focus();
        }
      });
    });
  }

  // ---------- pages ----------
  function initHome() {
    const grid = $('#featuredGrid');
    if (!grid) return;
    let list = [];
    skeletons(grid, 3);
    bindCardActions(grid, () => list);
    loadProducts((products) => {
      list = products.filter((p) => p.featured);
      if (!list.length) list = products.filter((p) => p.available);
      list = list.slice(0, 3);
      grid.innerHTML = list.map(productCard).join('');
      if (!list.length) message(grid, 'New bakes are coming soon.');
    }, (msg) => message(grid, msg));

    // Next bake day card in the hero
    if (UI.getSettings) UI.getSettings().then((st) => {
      const nb = UI.nextBake(st), card = $('#nextBakeCard');
      if (!nb || !card) return;
      $('#nextBakeDate').textContent = UI.dateLabel(nb.date, true);
      const draw = () => {
        const left = nb.closes - Date.now();
        $('#nextBakeClose').textContent = left > 0 ? 'Orders close in ' + UI.countdown(left) : 'Orders for this day are closed';
      };
      draw(); setInterval(draw, 30000);
      card.hidden = false;
    });
  }

  function initMenu() {
    const grid = $('#productGrid'), pills = $('#categoryPills'), search = $('#menuSearch'), count = $('#resultCount');
    if (!grid) return;
    let products = [];
    let active = new URLSearchParams(location.search).get('category') || 'All';
    let query = '';
    skeletons(grid, 8);

    const pillClass = (on) => 'shrink-0 h-10 px-4 rounded-full font-title text-body-sm border-2 border-primary transition-colors ' +
      (on ? 'bg-primary text-on-primary' : 'bg-surface text-primary hover:bg-secondary');

    function draw() {
      const cats = categoriesOf(products);
      if (active !== 'All' && cats.indexOf(active) < 0) active = 'All';
      if (pills) {
        pills.innerHTML = ['All', ...cats].map((c) =>
          `<button type="button" data-cat="${esc(c)}" aria-pressed="${c === active}" class="${pillClass(c === active)}">${esc(c)}</button>`).join('');
      }
      let list = active === 'All' ? products : products.filter((p) => p.category === active);
      if (query) {
        const q = query.toLowerCase();
        list = list.filter((p) => [p.name, p.description, p.ingredients, p.category].join(' ').toLowerCase().includes(q));
      }
      if (filters.availableOnly) list = list.filter((p) => p.available);
      const byName = (a, b) => a.name.localeCompare(b.name);
      if (filters.sort === 'price-asc') list = list.slice().sort((a, b) => a.price - b.price || byName(a, b));
      else if (filters.sort === 'price-desc') list = list.slice().sort((a, b) => b.price - a.price || byName(a, b));
      else if (filters.sort === 'name') list = list.slice().sort(byName);
      else list = list.slice().sort((a, b) => (b.featured - a.featured) || (b.available - a.available)); // stable: keeps Sheet order
      shown = list;
      grid.innerHTML = list.map(productCard).join('');
      if (count) count.textContent = products.length
        ? `${list.length} ${list.length === 1 ? 'bake' : 'bakes'}${active !== 'All' ? ' in ' + active : ''}${query ? ` matching "${query}"` : ''}`
        : '';
      if (!list.length) {
        const reset = '<button type="button" data-clear class="btn-pop border-2 border-primary rounded-full px-5 py-2 font-title text-body-sm bg-surface">Show everything</button>';
        message(grid, !products.length ? 'New bakes are coming soon.'
          : query ? `Nothing matches "${query}".`
          : filters.availableOnly ? 'Everything here is sold out right now.'
          : 'Nothing in this category yet.', products.length ? reset : '');
      }
      const n = (filters.sort !== 'featured' ? 1 : 0) + (filters.availableOnly ? 1 : 0);
      const fc = $('#filtersCount');
      if (fc) { fc.textContent = n; fc.classList.toggle('hidden', !n); fc.classList.toggle('inline-flex', !!n); }
    }
    let shown = [];

    // ---- Filters dropdown: sort + hide sold-out (works with the category pills and search)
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
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !fPanel.classList.contains('hidden')) { setPanel(false); fBtn.focus(); } });
      $('#sortSelect').addEventListener('change', (e) => { filters.sort = e.target.value; draw(); });
      $('#availableOnly').addEventListener('change', (e) => { filters.availableOnly = e.target.checked; draw(); });
      $('#filtersReset').addEventListener('click', () => {
        filters.sort = 'featured'; filters.availableOnly = false;
        $('#sortSelect').value = 'featured'; $('#availableOnly').checked = false;
        draw();
      });
      $('#filtersDone').addEventListener('click', () => { setPanel(false); fBtn.focus(); });
    }

    if (search) {
      let t = null;
      search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { query = search.value.trim(); draw(); }, 120); });
    }

    if (pills) pills.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      active = b.dataset.cat;
      const url = new URL(location.href);
      if (active === 'All') url.searchParams.delete('category'); else url.searchParams.set('category', active);
      history.replaceState(null, '', url);
      draw();
      const on = pills.querySelector(`[data-cat="${CSS.escape(active)}"]`);
      if (on) { on.focus(); on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }); }
    });

    grid.addEventListener('click', (e) => {
      if (!e.target.closest('[data-clear]')) return;
      active = 'All'; query = ''; if (search) search.value = '';
      filters.availableOnly = false; $('#availableOnly').checked = false;
      history.replaceState(null, '', location.pathname);
      draw();
    });
    bindCardActions(grid, () => shown);

    loadProducts((list) => { products = list; draw(); }, (msg) => message(grid, msg));
  }

  function initProduct() {
    const root = $('#productRoot');
    if (!root) return;
    const id = new URLSearchParams(location.search).get('id');
    let qty = 1;
    root.innerHTML = `
      <div class="grid md:grid-cols-2 gap-8" aria-hidden="true">
        <div class="skel aspect-square rounded-3xl"></div>
        <div><div class="skel h-6 w-24"></div><div class="skel h-12 w-3/4 mt-4"></div><div class="skel h-6 w-32 mt-4"></div><div class="skel h-24 mt-6"></div></div>
      </div>`;

    loadProducts((products) => {
      const p = products.find((x) => x.id === id) || (!id && products[0]);
      if (!p) {
        message(root, 'This product isn\'t on the menu anymore.',
          '<a href="menu.html" class="btn-solid bg-primary text-on-primary rounded-full px-6 py-3 font-title">Back to the menu</a>');
        return;
      }
      document.title = p.name + ' – ORIJIN';
      const thumbs = p.images.length > 1 ? `
        <div class="mt-3 flex gap-2" id="photoTabs" role="group" aria-label="Photos">
          ${p.images.map((src, i) => `<button type="button" data-photo="${i}" aria-pressed="${i === 0}" aria-label="Photo ${i + 1}"
            class="w-20 h-20 rounded-2xl overflow-hidden border-2 ${i === 0 ? 'border-primary' : 'border-primary/25'} bg-surface-variant">
            <img src="${esc(src)}" alt="" class="fade w-full h-full object-cover"></button>`).join('')}
        </div>` : '';
      const nut = (val, label, unit) =>
        `<div class="py-1"><span class="font-headline text-headline-lg text-primary block leading-none">${esc(val || 0)}${unit}</span><span class="text-body-xs text-primary/75">${label}</span></div>`;
      const few = p.available && p.quantity !== null && p.quantity !== undefined && p.quantity <= 5;
      const ingredients = String(p.ingredients || '').split(',').map((x) => x.trim()).filter(Boolean);

      root.innerHTML = `
        <nav class="text-body-sm text-primary/80 flex flex-wrap items-center gap-1.5" aria-label="Breadcrumb">
          <a href="menu.html" class="underline-offset-2 hover:underline">Menu</a>
          <span aria-hidden="true">/</span>
          <a href="menu.html?category=${encodeURIComponent(p.category)}" class="underline-offset-2 hover:underline">${esc(p.category)}</a>
          <span aria-hidden="true">/</span>
          <span class="font-title text-primary" aria-current="page">${esc(p.name)}</span>
        </nav>

        <div class="mt-5 grid md:grid-cols-2 gap-8 lg:gap-14 items-start">
          <div class="md:sticky md:top-24">
            <div class="relative rounded-3xl border-[3px] border-primary bg-surface-variant overflow-hidden shadow-pop-lg aspect-square">
              ${p.images.length
                ? `<img id="mainPhoto" src="${esc(p.images[0])}" alt="${esc(p.name)}" class="fade w-full h-full object-cover">`
                : '<div class="w-full h-full halftone opacity-20"></div>'}
              <span class="absolute left-3 top-3">${badge(p.stock, 'lg')}</span>
            </div>
            ${thumbs}
          </div>

          <div>
            <h1 class="font-display text-display-lg md:text-[58px] md:leading-[58px] text-primary">${esc(p.name)}</h1>
            <div class="mt-3 flex items-center gap-3 flex-wrap">
              <span class="font-headline text-display-md text-primary">${priceText(p)}</span>
              ${few ? `<span class="rounded-full bg-secondary border-2 border-primary px-3 py-1 font-title text-body-xs">Only ${p.quantity} left</span>` : ''}
            </div>
            ${p.description ? `<p class="mt-4 text-body-lg text-primary/90 max-w-prose">${esc(p.description)}</p>` : ''}

            <div id="buyRow" class="mt-6 flex items-center gap-3">
              <div class="h-14 flex items-center border-2 border-primary rounded-full bg-surface" role="group" aria-label="Quantity">
                <button type="button" id="qtyMinus" class="w-12 h-full font-headline text-headline-lg text-primary disabled:opacity-30" aria-label="Decrease quantity">−</button>
                <span id="qtyValue" class="w-8 text-center font-headline text-headline-md text-primary" aria-live="polite">${qty}</span>
                <button type="button" id="qtyPlus" class="w-12 h-full font-headline text-headline-lg text-primary disabled:opacity-30" aria-label="Increase quantity">+</button>
              </div>
              ${p.available
                ? `<button type="button" id="addToCart" class="btn-solid flex-1 h-14 rounded-full bg-primary text-on-primary font-headline text-headline-md inline-flex items-center justify-center gap-2 disabled:opacity-60">
                     <span class="material-symbols-outlined" aria-hidden="true">shopping_bag</span><span id="addLabel">Add to cart</span></button>`
                : `<button type="button" disabled class="flex-1 h-14 rounded-full border-2 border-primary/40 text-primary/50 font-headline text-headline-md cursor-not-allowed">${p.stock === 'Sold out' ? 'Sold out' : 'Unavailable'}</button>`}
            </div>
            <p id="inCartNote" class="mt-2 text-body-sm text-primary/80"></p>

            ${ingredients.length ? `
              <h2 class="mt-8 font-headline text-headline-md text-primary">Ingredients</h2>
              <ul class="mt-3 flex flex-wrap gap-2">${ingredients.map((x) => `<li class="rounded-full bg-tint px-3 py-1 text-body-sm">${esc(x)}</li>`).join('')}</ul>` : ''}

            <h2 class="mt-8 font-headline text-headline-md text-primary">Nutrition per piece</h2>
            <div class="mt-3 grid grid-cols-4 text-center rounded-2xl border-2 border-primary divide-x-2 divide-primary/10 bg-surface">
              ${nut(p.calories, 'calories', '')}${nut(p.protein, 'protein', 'g')}${nut(p.carbs, 'carbs', 'g')}${nut(p.fat, 'fat', 'g')}
            </div>

            <div class="mt-8 flex flex-wrap gap-3">
              <button type="button" id="shareBtn" class="btn-pop h-11 px-5 rounded-full border-2 border-primary bg-surface font-title text-body-sm inline-flex items-center gap-2">
                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">ios_share</span>Share</button>
              <a href="https://www.facebook.com/the.orijinbakes" target="_blank" rel="noopener noreferrer" class="btn-pop h-11 px-5 rounded-full border-2 border-primary bg-surface font-title text-body-sm inline-flex items-center gap-2">
                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chat</span>Ask about this bake</a>
            </div>
          </div>
        </div>

        ${p.available ? `
        <div id="stickyBuy" class="md:hidden fixed inset-x-0 bottom-0 z-30 translate-y-full transition-transform duration-300 bg-surface/95 backdrop-blur border-t-2 border-primary px-4 py-3 flex items-center gap-3">
          <div class="flex-1 min-w-0"><p class="font-headline text-headline-sm text-primary truncate">${esc(p.name)}</p><p class="text-body-sm text-primary/80">${priceText(p)}</p></div>
          <button type="button" id="stickyAdd" class="btn-solid h-12 px-6 rounded-full bg-primary text-on-primary font-headline text-headline-sm">Add to cart</button>
        </div>` : ''}`;

      // Can't add more than what's left, counting what's already in the cart
      const max = p.maxQty || 50;
      const room = () => Math.max(0, max - inCartQty(p.id));
      const setQty = (n) => {
        qty = Math.max(1, Math.min(Math.max(1, room()), n));
        $('#qtyValue').innerHTML = `<span class="${reduced ? '' : 'tick'}">${qty}</span>`;
        $('#qtyMinus').disabled = qty <= 1;
        $('#qtyPlus').disabled = qty >= room();
      };
      const syncCart = () => {
        const inCart = inCartQty(p.id), add = $('#addToCart');
        $('#inCartNote').innerHTML = inCart ? `${inCart} in your cart. <button type="button" class="underline underline-offset-2" id="openCartLink">View cart</button>` : '';
        const l = $('#openCartLink'); if (l) l.onclick = UI.openCart;
        if (add && p.available) {
          const full = room() === 0;
          add.disabled = full;
          $('#addLabel').textContent = full ? 'All we have is in your cart' : inCart ? 'Add more' : 'Add to cart';
          const s = $('#stickyAdd'); if (s) { s.disabled = full; s.textContent = full ? 'In your cart' : 'Add to cart'; }
        }
        setQty(qty);
      };
      $('#qtyMinus').onclick = () => setQty(qty - 1);
      $('#qtyPlus').onclick = () => setQty(qty + 1);
      const doAdd = () => {
        const n = Math.min(qty, room());
        if (!n) return;
        Cart.add(p.id, n);
        UI.toast(`<b>${n} × ${esc(p.name)}</b> added to your cart.`, { image: p.images[0], action: { label: 'View cart', onClick: UI.openCart } });
        qty = 1;
      };
      const add = $('#addToCart');
      if (add) add.onclick = doAdd;
      const sAdd = $('#stickyAdd');
      if (sAdd) sAdd.onclick = doAdd;
      if (window.__orijinSync) window.removeEventListener('orijin:cart', window.__orijinSync);
      window.__orijinSync = syncCart;
      window.addEventListener('orijin:cart', syncCart);
      syncCart();

      // Sticky add bar on phones once the main button scrolls away
      const bar = $('#stickyBuy');
      if (bar && 'IntersectionObserver' in window) {
        new IntersectionObserver(([en]) => bar.classList.toggle('translate-y-full', en.isIntersecting || en.boundingClientRect.top > 0))
          .observe($('#buyRow'));
      }

      $('#shareBtn').onclick = async () => {
        const data = { title: p.name + ' – ORIJIN', text: `${p.name} from ORIJIN`, url: location.href };
        if (navigator.share) { try { await navigator.share(data); } catch (e) {} }
        else UI.copyText(location.href, 'Link copied');
      };

      const tabsEl = $('#photoTabs');
      if (tabsEl) tabsEl.onclick = (e) => {
        const b = e.target.closest('[data-photo]');
        if (!b) return;
        const img = $('#mainPhoto');
        img.classList.remove('is-loaded');
        img.src = p.images[Number(b.dataset.photo)];
        tabsEl.querySelectorAll('[data-photo]').forEach((x) => {
          const on = x === b;
          x.setAttribute('aria-pressed', String(on));
          x.classList.toggle('border-primary', on);
          x.classList.toggle('border-primary/25', !on);
        });
      };

      // You might also like: same category first, then other bakes that are available
      const wrap = $('#relatedWrap'), rel = $('#relatedGrid');
      if (wrap && rel) {
        const others = products.filter((x) => x.id !== p.id && x.available);
        const list = others.filter((x) => x.category === p.category).concat(others.filter((x) => x.category !== p.category)).slice(0, 4);
        if (list.length) {
          rel.innerHTML = list.map(productCard).join('');
          wrap.hidden = false;
          if (!rel.dataset.bound) { rel.dataset.bound = '1'; bindCardActions(rel, () => products); }
        }
      }
    }, (msg) => message(root, msg));
  }

  // ---------- checkout: order summary + delivery/pick-up ----------
  const SETTINGS_KEY = 'orijin_settings';
  const MODE_KEY = 'orijin_mode';

  // Settings (delivery fee, payment instructions). Cached for this tab; a new tab gets fresh values.
  async function loadSettings() {
    if (window.OrijinUI && OrijinUI.getSettings) return OrijinUI.getSettings();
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

  const FIELD_INPUT = { name: 'nameInput', mobile: 'mobileInput', email: 'emailInput', address: 'addressInput',
    date: 'dateInput', payment: 'payRef', consent: 'consentInput' };
  function showFieldError(field, msg) {
    const input = document.getElementById(FIELD_INPUT[field] || '');
    if (input) { if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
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

    const BASE = 'h-16 rounded-2xl border-2 border-primary px-4 flex items-center gap-3 text-left transition-colors ';
    const ON = BASE + 'bg-primary text-on-primary shadow-pop';
    const OFF = BASE + 'bg-surface text-primary hover:bg-secondary/60';
    const ICON = { Delivery: 'local_shipping', Pickup: 'storefront' };

    function drawMode() {
      modeButtons.forEach((b) => {
        const on = b.dataset.mode === mode;
        b.className = on ? ON : OFF;
        b.setAttribute('aria-pressed', String(on));
        const pick = b.dataset.mode === 'Pickup';
        b.innerHTML = `<span class="material-symbols-outlined ${on ? 'text-secondary icon-fill' : ''}" aria-hidden="true">${ICON[b.dataset.mode]}</span>
          <span><span class="block font-headline text-headline-sm">${pick ? 'Pick-up' : 'Delivery'}</span>
          <span class="block text-body-xs ${on ? 'text-on-primary/85' : 'text-primary/70'}">${pick ? 'Free' : deliveryFee ? '+ ' + peso(deliveryFee) : 'Courier fee'}</span></span>`;
      });
      if (addressField) addressField.hidden = mode !== 'Delivery';
      const dl = $('#dateLabel');
      if (dl) dl.textContent = mode === 'Delivery' ? 'Delivery date' : 'Pick-up date';
      const mn = $('#modeNote');
      if (mn) mn.textContent = mode === 'Delivery'
        ? 'We book a courier to your address on the day you choose. Prefer not to pay the fee? Switch to pick-up.'
        : 'No delivery fee. Jin will message you with the pick-up spot and time.';
      const fl = $('#feeLabel');
      if (fl) fl.textContent = mode === 'Delivery' ? 'Delivery fee' : 'Pick-up';
    }

    function drawSummary() {
      const byId = {};
      products.forEach((p) => { byId[p.id] = p; });
      // Drop items that are no longer on the menu
      const cart = Cart.get().filter((i) => byId[i.id]);
      if (cart.length !== Cart.get().length) Cart.save(cart);

      if (!cart.length) {
        list.innerHTML = `<div class="rounded-2xl bg-on-primary/10 p-4 text-body-sm">Your cart is empty. <a href="menu.html" class="underline font-bold text-secondary">Browse the menu</a></div>`;
      } else {
        list.innerHTML = cart.map((i) => {
          const p = byId[i.id];
          const img = p.images.length
            ? `<img src="${esc(p.images[0])}" alt="" class="w-16 h-16 rounded-2xl object-cover border-2 border-secondary">`
            : `<div class="w-16 h-16 rounded-2xl border-2 border-secondary"></div>`;
          return `
            <div class="flex items-center gap-3" data-line="${esc(p.id)}">
              ${img}
              <div class="flex-1 min-w-0">
                <h3 class="font-headline text-headline-sm leading-tight truncate">${esc(p.name)}</h3>
                <span class="text-body-xs text-on-primary/80">${peso(p.price)} each</span>
                <div class="flex items-center gap-2 mt-1.5">
                  <div class="flex items-center h-8 rounded-full border-2 border-on-primary/60">
                    <button type="button" data-dec="${esc(p.id)}" aria-label="One less ${esc(p.name)}" class="w-8 h-full font-headline text-headline-sm">−</button>
                    <span class="w-6 text-center text-body-sm font-bold" data-qty="${esc(p.id)}">${i.qty}</span>
                    <button type="button" data-inc="${esc(p.id)}" aria-label="One more ${esc(p.name)}" ${i.qty >= (p.maxQty || 50) ? 'disabled' : ''} class="w-8 h-full font-headline text-headline-sm disabled:opacity-30">+</button>
                  </div>
                  <button type="button" data-remove="${esc(p.id)}" class="text-body-xs text-secondary underline underline-offset-2">Remove</button>
                </div>
                ${!p.available ? '<span class="block mt-1 text-body-xs text-secondary font-bold">Sold out. Please remove it.</span>' : ''}
              </div>
              <span class="font-title text-body-md font-semibold">${peso(p.price * i.qty)}</span>
            </div>`;
        }).join('');
      }

      const subtotal = cart.reduce((s, i) => s + byId[i.id].price * i.qty, 0);
      const fee = mode === 'Delivery' && cart.length ? deliveryFee : 0;
      $('#summarySubtotal').textContent = peso(subtotal);
      $('#summaryFee').textContent = peso(fee);
      $('#summaryTotal').textContent = peso(subtotal + fee);
      const ct = $('#copyTotal');
      if (ct) { ct.dataset.copy = String(subtotal + fee); ct.hidden = !cart.length; }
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
      const pc = $('#payCopy'), num = window.OrijinUI ? OrijinUI.payNumber(st.paymentInstructions) : '';
      if (pc) pc.innerHTML = (num ? `<button type="button" data-copy="${esc(num)}" data-copy-label="GCash number copied" class="btn-pop h-10 px-4 rounded-full border-2 border-primary bg-surface font-title text-body-sm inline-flex items-center gap-1.5">
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">content_copy</span>Copy GCash number</button>` : '') +
        `<button type="button" id="copyTotal" data-copy="0" data-copy-label="Amount copied" hidden class="btn-pop h-10 px-4 rounded-full border-2 border-primary bg-surface font-title text-body-sm inline-flex items-center gap-1.5">
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">content_copy</span>Copy amount</button>`;
      drawMode();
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
      const fn = $('#payFileName'); if (fn) fn.textContent = f ? f.name : 'Choose a photo';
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
          address: mode === 'Delivery' ? v.address : '', notes: ($('#notesInput') ? $('#notesInput').value.trim() : ''),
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
    window.addEventListener('orijin:cart', () => { if (products.length) drawSummary(); });
    loadProducts((p) => { products = p; drawSummary(); },
      (msg) => { list.innerHTML = `<p class="text-body-sm">${esc(msg)}</p>`; });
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
      box.innerHTML = '<p class="text-body-sm text-primary">No recent order on this device. <a href="tracking.html" class="font-bold underline">Track an order</a></p>';
      $('#confOrderId').textContent = 'No recent order';
      const pc = $('#confPaymentCard'); if (pc) pc.hidden = true;
      return;
    }
    $('#confOrderId').textContent = 'Order ' + o.orderId;
    const cc = $('#confCopy');
    if (cc) { cc.hidden = false; cc.onclick = () => OrijinUI.copyText(o.orderId, 'Order number copied'); }
    $('#confStatus').innerHTML = (o.fulfillmentDate ? (o.mode === 'Delivery' ? 'Delivery' : 'Pick-up') + ' on <b>' + esc(dateLabel(o.fulfillmentDate)) + '</b>. ' : '') +
      'Status: <b>' + esc(o.status) + '</b>';
    box.innerHTML = o.items.map((l) => `
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          ${l.image ? `<img src="${esc(l.image)}" alt="" class="w-14 h-14 rounded-2xl object-cover border-2 border-primary">` : '<div class="w-14 h-14 rounded-2xl border-2 border-primary/30"></div>'}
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
    const row = (k, v) => `<span class="font-title">${k}</span><span class="text-primary/90">${esc(v)}</span>`;
    $('#confDetails').innerHTML = row('Name', o.name) + row(delivery ? 'Address' : 'Mode', delivery ? o.address : 'Pick-up') +
      row('Phone', o.mobile) + row('Email', o.email);
    loadSettings().then((st) => {
      const h = $('#confPaymentCard h2');
      if (h && o.paymentSubmitted) h.textContent = 'Payment received';
      const num = window.OrijinUI ? OrijinUI.payNumber(st.paymentInstructions) : '';
      const pc = $('#confPayCopy');
      if (pc && !o.paymentSubmitted) pc.innerHTML = (num ? `<button type="button" data-copy="${esc(num)}" data-copy-label="GCash number copied" class="btn-pop h-10 px-4 rounded-full border-2 border-primary bg-surface font-title text-body-sm inline-flex items-center gap-1.5"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">content_copy</span>Copy GCash number</button>` : '') +
        `<button type="button" data-copy="${esc(o.total)}" data-copy-label="Amount copied" class="btn-pop h-10 px-4 rounded-full border-2 border-primary bg-surface font-title text-body-sm inline-flex items-center gap-1.5"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">content_copy</span>Copy amount (${peso(o.total)})</button>`;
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
    idIn.addEventListener('input', () => { idIn.value = idIn.value.toUpperCase(); });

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
      $('#trkOrderId').textContent = 'Order ' + o.orderId;
      const sp = $('#trkStatus');
      if (sp) { sp.textContent = o.status; sp.className = 'rounded-full px-3 py-1 font-title text-body-xs ' + (o.cancelled ? 'bg-danger text-white' : 'bg-primary text-on-primary'); }
      $('#trkCancelled').hidden = !o.cancelled;
      const dEl = $('#trkDate');
      if (dEl) dEl.innerHTML = o.fulfillmentDate ? (o.mode === 'Delivery' ? 'Delivery' : 'Pick-up') + ' on <b>' + esc(dateLabel(o.fulfillmentDate)) + '</b>' : '';
      drawPayBox(o);
      $('#trkItems').innerHTML = o.items.map((l) => `
        <div class="flex items-center gap-3">
          ${l.image ? `<img src="${esc(l.image)}" alt="" class="w-14 h-14 rounded-2xl object-cover border-2 border-primary">` : '<div class="w-14 h-14 rounded-2xl border-2 border-primary/30"></div>'}
          <div class="flex-1">
            <p class="font-headline text-headline-sm text-primary leading-tight">${esc(l.name)}</p>
            <span class="text-body-xs text-primary/75">Qty ${l.qty}</span>
          </div>
        </div>`).join('') + `<div class="pt-3 border-t-2 border-dashed border-primary/20 flex justify-between font-title text-body-md text-primary"><span>Total</span><span>${peso(o.total)}</span></div>`;

      // Progress: vertical on phones, horizontal from md up. The fill grows to the last finished step.
      const doneCount = o.steps.filter((st) => st.done).length;
      const pct = o.cancelled || doneCount <= 1 ? 0 : ((doneCount - 1) / (o.steps.length - 1)) * 100;
      $('#trkSteps').className = 'relative grid gap-6 md:gap-0 md:grid-cols-4';
      $('#trkSteps').innerHTML = `
        <span class="absolute left-[27px] top-7 bottom-7 w-1 rounded-full bg-primary/15 md:left-[12.5%] md:right-[12.5%] md:top-[26px] md:bottom-auto md:w-auto md:h-1" aria-hidden="true"></span>
        <span id="trkFill" class="track-fill absolute left-[27px] top-7 w-1 rounded-full bg-primary md:left-[12.5%] md:top-[26px] md:h-1" style="height:0;width:4px" aria-hidden="true"></span>` +
        o.steps.map((st, i) => {
          const current = !o.cancelled && st.done && (i === o.steps.length - 1 || !o.steps[i + 1].done);
          const circle = st.done
            ? 'bg-primary text-secondary border-primary' + (current ? ' ring-4 ring-secondary' : '')
            : 'bg-surface text-primary/50 border-primary/30';
          const when = st.done && st.at ? fmtTime(st.at) : (st.done ? 'Done' : 'Not yet');
          return `
            <li class="relative flex md:flex-col items-center md:text-center gap-4 md:gap-3" ${current ? 'aria-current="step"' : ''}>
              <span class="relative z-10 w-14 h-14 shrink-0 rounded-full border-[3px] flex items-center justify-center ${circle}">
                <span class="material-symbols-outlined text-[26px] ${st.done ? 'icon-fill' : ''}" aria-hidden="true">${STEP_ICON[st.key] || 'check'}</span>
              </span>
              <span>
                <span class="block font-headline text-headline-sm ${st.done ? 'text-primary' : 'text-primary/50'} leading-tight">${esc(st.label)}</span>
                <span class="block text-body-xs ${st.done ? 'text-primary/80' : 'text-primary/45'} mt-0.5">${esc(when)}</span>
                ${current ? '<span class="sr-only">(current step)</span>' : ''}
              </span>
            </li>`;
        }).join('');
      const fill = () => {
        const f = $('#trkFill'); if (!f) return;
        const wide = matchMedia('(min-width: 768px)').matches;
        if (wide) { f.style.height = '4px'; f.style.width = `calc(${pct}% * .75)`; }
        else { f.style.width = '4px'; f.style.height = `calc((100% - 56px) * ${pct / 100})`; }
      };
      requestAnimationFrame(() => requestAnimationFrame(fill));
      window.onresize = fill;
      result.hidden = false;
    }

    // Payment proof upload for orders still waiting for payment
    function drawPayBox(o) {
      const box = $('#trkPay');
      if (!box) return;
      if (o.status !== 'For Payment') { box.hidden = true; return; }
      box.hidden = false;
      box.innerHTML = o.paymentSubmitted
        ? '<h3 class="font-headline text-headline-md text-primary">Payment received</h3><p class="text-body-sm text-primary">Jin will check your screenshot and start baking.</p>'
        : `<h3 class="font-headline text-headline-md text-primary">Send your payment proof</h3>
           <p class="text-body-sm text-primary/90">Paid already? Add the GCash reference number and a screenshot of the receipt.</p>
           <input type="text" id="trkRef" maxlength="30" placeholder="GCash reference number" class="field">
           <label for="trkFile" class="h-12 rounded-full border-2 border-dashed border-primary bg-surface hover:bg-surface-variant cursor-pointer flex items-center gap-2 px-4 text-body-sm text-primary">
             <span class="material-symbols-outlined text-[20px]" aria-hidden="true">add_photo_alternate</span><span id="trkFileName" class="truncate">Choose a photo</span></label>
           <input type="file" id="trkFile" accept="image/*" class="sr-only">
           <button type="button" id="trkPayBtn" class="btn-solid self-start bg-primary text-on-primary px-7 h-12 rounded-full font-headline text-headline-sm disabled:opacity-60">Send proof</button>
           <p id="trkPayMsg" class="text-body-sm font-bold" role="status"></p>`;
      const tf = $('#trkFile');
      if (tf) tf.onchange = () => { $('#trkFileName').textContent = tf.files[0] ? tf.files[0].name : 'Choose a photo'; };
      const btnP = $('#trkPayBtn');
      if (!btnP) return;
      btnP.onclick = async () => {
        const msg = $('#trkPayMsg');
        const ref = ($('#trkRef').value || '').replace(/\s/g, '');
        const f = $('#trkFile').files[0];
        msg.className = 'text-body-sm font-bold text-danger';
        if (!/^[A-Za-z0-9-]{4,30}$/.test(ref)) { msg.textContent = 'Enter the reference number from your receipt.'; return; }
        if (!f) { msg.textContent = 'Attach the screenshot of your payment.'; return; }
        btnP.disabled = true; msg.className = 'text-body-sm font-bold text-primary'; msg.textContent = 'Uploading…';
        try {
          const res = await OrijinAPI.submitPayment(o.orderId, emIn.value.trim(), { ref: ref, image: await toUploadImage(f) });
          if (!res.ok) { msg.className = 'text-body-sm font-bold text-danger'; msg.textContent = res.error; return; }
          o.paymentSubmitted = true; drawPayBox(o);
          if (window.OrijinUI) OrijinUI.toast('Payment proof sent. Jin will confirm it soon.');
        } catch (err) {
          msg.className = 'text-body-sm font-bold text-danger';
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
