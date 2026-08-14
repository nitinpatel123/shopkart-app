const API = '/api';

let state = {
  token: localStorage.getItem('sk_token') || null,
  user: JSON.parse(localStorage.getItem('sk_user') || 'null'),
  products: [],
  categories: [],
  query: '',
  category: 'all',
  sort: 'relevance',
  priceRange: 'all',
  cart: { items: [], subtotal: 0, delivery: 0, savings: 0, total: 0 },
  wishlist: [],
  coupon: null, // { code, discount }
};

/* ============================= API HELPER ============================= */
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  const res = await fetch(API + path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.staleSession) {
      logout();
      showToast('Your session expired — please log in again');
      openAuth('login');
    }
    throw new Error(data.error || 'Something went wrong');
  }
  return data;
}

/* ============================= INIT ============================= */
async function init() {
  bindStaticEvents();
  updateAuthUI();

  try {
    const { categories } = await api('/products/categories');
    state.categories = categories;
    renderCategoryUI();
  } catch (e) { console.error(e); }

  await loadProducts();
  if (state.token) { await refreshCart(); await refreshWishlist(); }

  initHeroSlider();
  seedChat();
}

/* ============================= HERO PRODUCT SLIDER ============================= */
let heroSlideIndex = 0;
let heroSlideTimer = null;
const HERO_SLIDE_INTERVAL = 3200;

async function initHeroSlider() {
  const track = document.getElementById('heroSliderTrack');
  const dotsWrap = document.getElementById('heroSliderDots');
  if (!track || !dotsWrap) return;

  let items = [];
  try {
    const { products } = await api('/products?sort=discount');
    items = (products || []).slice(0, 6);
  } catch (e) { console.error(e); }
  if (items.length === 0) items = state.products.slice(0, 6);
  if (items.length === 0) return;

  track.innerHTML = items.map((p) => {
    const off = Math.round((1 - p.price / p.mrp) * 100);
    return `
    <div class="hero-slide" onclick="openProductModal('${p.id}')">
      <div class="hero-slide-img-wrap">
        <img onerror="this.onerror=null;this.src='https://placehold.co/600x600/F1ECFB/5B5478?font=poppins&text=Shopkart';" src="${p.image}" alt="${p.name}">
      </div>
      <div class="hero-slide-name">${p.name}</div>
      <div class="hero-slide-price">
        <span class="now">₹${p.price.toLocaleString('en-IN')}</span>
        <span class="mrp">₹${p.mrp.toLocaleString('en-IN')}</span>
        ${off > 0 ? `<span class="off">${off}% off</span>` : ''}
      </div>
    </div>`;
  }).join('');

  dotsWrap.innerHTML = items.map((_, i) => `<button data-i="${i}" aria-label="Go to slide ${i + 1}"></button>`).join('');
  dotsWrap.querySelectorAll('button').forEach((btn) => {
    btn.onclick = () => { goToHeroSlide(parseInt(btn.dataset.i, 10)); restartHeroAutoplay(); };
  });

  document.getElementById('heroSlidePrev').onclick = () => { goToHeroSlide(heroSlideIndex - 1); restartHeroAutoplay(); };
  document.getElementById('heroSlideNext').onclick = () => { goToHeroSlide(heroSlideIndex + 1); restartHeroAutoplay(); };

  const heroSlider = document.getElementById('heroSlider');
  heroSlider.addEventListener('mouseenter', stopHeroAutoplay);
  heroSlider.addEventListener('mouseleave', startHeroAutoplay);

  heroSlideIndex = 0;
  updateHeroSlideUI(items.length);
  startHeroAutoplay(items.length);
}

function goToHeroSlide(i) {
  const track = document.getElementById('heroSliderTrack');
  const total = track.children.length;
  heroSlideIndex = (i + total) % total;
  updateHeroSlideUI(total);
}

function updateHeroSlideUI(total) {
  const track = document.getElementById('heroSliderTrack');
  track.style.transform = `translateX(-${heroSlideIndex * 100}%)`;
  document.querySelectorAll('#heroSliderDots button').forEach((d, i) => {
    d.classList.toggle('active', i === heroSlideIndex);
  });
}

function startHeroAutoplay(total) {
  stopHeroAutoplay();
  const track = document.getElementById('heroSliderTrack');
  const count = total || (track ? track.children.length : 0);
  if (count <= 1) return;
  heroSlideTimer = setInterval(() => { goToHeroSlide(heroSlideIndex + 1); }, HERO_SLIDE_INTERVAL);
}

function stopHeroAutoplay() {
  if (heroSlideTimer) { clearInterval(heroSlideTimer); heroSlideTimer = null; }
}

function restartHeroAutoplay() { startHeroAutoplay(); }

function bindStaticEvents() {
  document.getElementById('searchBtn').onclick = runSearch;
  document.getElementById('searchInput').addEventListener('keydown', handleSearchKeydown);
  document.getElementById('searchInput').addEventListener('input', onSearchInput);
  document.getElementById('searchInput').addEventListener('focus', onSearchFocus);
  document.addEventListener('click', (e) => { if (!e.target.closest('.search-wrap')) hideSuggest(); });

  document.getElementById('sortSelect').onchange = (e) => { state.sort = e.target.value; loadProducts(); };
  document.getElementById('priceFilter').onchange = (e) => { state.priceRange = e.target.value; loadProducts(); };
  document.getElementById('searchCategory').onchange = (e) => {
    state.category = e.target.value;
    syncCatChips(e.target.value);
    loadProducts();
  };

  document.getElementById('cartBtn').onclick = openCart;
  document.getElementById('wishlistBtn').onclick = openWishlist;
  document.getElementById('ordersBtn').onclick = openOrders;
  document.getElementById('accountBtn').onclick = (e) => { e.stopPropagation(); toggleAccountDropdown(); };
  document.addEventListener('click', (e) => { if (!e.target.closest('.account-wrap')) closeAccountDropdown(); });
  document.getElementById('footTrackOrder').onclick = (e) => { e.preventDefault(); openOrders(); };

  document.getElementById('authSwitchLink').onclick = (e) => {
    e.preventDefault();
    const mode = document.getElementById('authTitle').textContent === 'Login' ? 'register' : 'login';
    openAuth(mode);
  };
  document.getElementById('authSubmit').onclick = submitAuth;
  document.getElementById('forgotPwLink').onclick = (e) => { e.preventDefault(); openAuth('forgot'); };

  document.getElementById('chatLauncher').onclick = () => {
    const isOpen = document.getElementById('chatPanel').classList.contains('open');
    toggleChat(!isOpen);
  };
  document.getElementById('chatSend').onclick = sendChat;
  document.getElementById('chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });
}

function renderCategoryUI() {
  const searchCat = document.getElementById('searchCategory');
  state.categories.forEach((c) => {
    const o = document.createElement('option'); o.value = c; o.textContent = c; searchCat.appendChild(o);
  });

  const nav = document.getElementById('catNav');
  const allChip = document.createElement('button');
  allChip.className = 'cat-chip active'; allChip.textContent = 'All';
  allChip.onclick = () => filterByCategory('all', allChip);
  nav.appendChild(allChip);

  state.categories.forEach((c) => {
    const chip = document.createElement('button');
    chip.className = 'cat-chip'; chip.textContent = c;
    chip.onclick = () => filterByCategory(c, chip);
    nav.appendChild(chip);
  });
}

/* ============================= AUTH ============================= */
function openAuth(mode) {
  document.getElementById('authError').style.display = 'none';
  document.getElementById('authOkMsg').style.display = 'none';
  document.getElementById('authEmail').value = '';
  document.getElementById('authPassword').value = '';
  document.getElementById('authName').value = '';
  document.getElementById('authOverlay').dataset.mode = mode;

  const isRegister = mode === 'register';
  const isForgot = mode === 'forgot';

  document.getElementById('authTitle').textContent = isForgot ? 'Reset password' : (isRegister ? 'Create account' : 'Login');
  document.getElementById('authNameRow').style.display = isRegister ? 'block' : 'none';
  document.getElementById('authPwHint').style.display = isRegister ? 'block' : 'none';
  document.getElementById('authPassword').closest('.form-row').style.display = isForgot ? 'none' : 'block';
  document.getElementById('authSubmit').textContent = isForgot ? 'Send reset link' : (isRegister ? 'Create account' : 'Login');
  document.getElementById('forgotPwRow').style.display = isForgot ? 'none' : 'block';
  document.getElementById('authSwitchText').textContent = isForgot ? '' : (isRegister ? 'Already have an account?' : 'New here?');
  document.getElementById('authSwitchLink').textContent = isForgot ? 'Back to login' : (isRegister ? 'Login' : 'Create an account');
  document.getElementById('authOverlay').classList.add('show');
}
function closeAuth() { document.getElementById('authOverlay').classList.remove('show'); }

async function submitAuth() {
  const mode = document.getElementById('authOverlay').dataset.mode || 'login';
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const name = document.getElementById('authName').value.trim();

  const errEl = document.getElementById('authError');
  const okEl = document.getElementById('authOkMsg');
  const submitBtn = document.getElementById('authSubmit');

  errEl.style.display = 'none';
  okEl.style.display = 'none';

  // Basic email validation for forgot-password
  if (mode === 'forgot') {
    if (!email) {
      errEl.textContent = 'Please enter your email address.';
      errEl.style.display = 'block';
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errEl.textContent = 'Please enter a valid email address.';
      errEl.style.display = 'block';
      return;
    }

    // Prevent multiple clicks while request is running
    if (submitBtn.disabled) return;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending...';

    try {
      const data = await api('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });

      okEl.innerHTML = data.resetUrl
        ? `${data.message}<br><a href="${data.resetUrl}" style="font-weight:700;">Open reset link</a>`
        : data.message;

      okEl.style.display = 'block';

    } catch (e) {
      // Handle rate limit specifically
      if (
        e.message &&
        (
          e.message.toLowerCase().includes('too many') ||
          e.message.includes('429')
        )
      ) {
        errEl.textContent =
          'Too many attempts. Please wait a few minutes before trying again.';
      } else {
        errEl.textContent =
          e.message || 'Unable to send reset link. Please try again.';
      }

      errEl.style.display = 'block';

    } finally {
      // Allow another attempt after the request finishes
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send reset link';
    }

    return;
  }

  const isRegister = mode === 'register';

  try {
    const body = isRegister
      ? { name, email, password }
      : { email, password };

    const data = await api(
      isRegister ? '/auth/register' : '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    );

    state.token = data.token;
    state.user = data.user;

    localStorage.setItem('sk_token', data.token);
    localStorage.setItem(
      'sk_user',
      JSON.stringify(data.user)
    );

    updateAuthUI();
    closeAuth();

    await refreshCart();
    await refreshWishlist();

    showToast(`Welcome, ${data.user.name.split(' ')[0]}! 👋`);

  } catch (e) {
    errEl.textContent = e.message;
    errEl.style.display = 'block';
  }
}
function logout() {
  state.token = null; state.user = null;
  localStorage.removeItem('sk_token'); localStorage.removeItem('sk_user');
  state.cart = { items: [], subtotal: 0, delivery: 0, savings: 0, total: 0 };
  state.wishlist = [];
  updateAuthUI(); updateCartBadge(); updateWishlistBadge();
  showToast('Logged out');
}
function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  const showing = input.type === 'text';
  input.type = showing ? 'password' : 'text';
  btn.querySelector('use').setAttribute('href', showing ? '#icon-eye' : '#icon-eye-off');
}

function updateAuthUI() {
  const name = state.user ? state.user.name.split(' ')[0] : 'Login';
  document.getElementById('accountLabel').innerHTML =
    `${name} <svg class="icon-chevron"><use href="#icon-chevron-down"/></svg>`;
  renderAccountDropdown();
}

function renderAccountDropdown() {
  const el = document.getElementById('accountDropdown');
  if (state.user) {
    el.innerHTML = `
      <div class="account-greeting">Hello,<strong>${state.user.name}</strong></div>
      <button onclick="closeAccountDropdown(); openOrders();">My Orders</button>
      <button onclick="closeAccountDropdown(); openAddressBook();">My Addresses</button>
      ${state.user.isAdmin ? `<button onclick="location.href='admin.html';">Admin Dashboard</button>` : ''}
      <button onclick="closeAccountDropdown(); logout();">Logout</button>`;
  } else {
    el.innerHTML = `
      <div class="account-greeting">Hello, Guest</div>
      <button onclick="closeAccountDropdown(); openAuth('login');">Login</button>
      <button onclick="closeAccountDropdown(); openAuth('register');">Create Account</button>`;
  }
}
function toggleAccountDropdown() { document.getElementById('accountDropdown').classList.toggle('show'); }
function closeAccountDropdown() { document.getElementById('accountDropdown').classList.remove('show'); }

function requireLogin() {
  if (!state.user) { showToast('Please login first'); openAuth('login'); return false; }
  return true;
}

/* ============================= SEARCH / FILTER ============================= */
const RECENT_SEARCH_KEY = 'sk_recent_searches';
let suggestTimer;
let suggestActiveIndex = -1; // keyboard-navigation cursor over .suggest-item / .suggest-footer rows

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Wraps the part of `name` that matches `query` in <mark>, safely (escapes first, matches case-insensitively).
function highlightMatch(name, query) {
  const safeName = escapeHtml(name);
  const q = query.trim();
  if (!q) return safeName;
  const idx = safeName.toLowerCase().indexOf(escapeHtml(q).toLowerCase());
  if (idx === -1) return safeName;
  return `${safeName.slice(0, idx)}<mark>${safeName.slice(idx, idx + q.length)}</mark>${safeName.slice(idx + q.length)}`;
}

function getRecentSearches() {
  try { return JSON.parse(localStorage.getItem(RECENT_SEARCH_KEY) || '[]'); } catch { return []; }
}
function saveRecentSearch(q) {
  if (!q) return;
  let list = getRecentSearches().filter((t) => t.toLowerCase() !== q.toLowerCase());
  list.unshift(q);
  localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(list.slice(0, 5)));
}
function clearRecentSearches(e) {
  e.stopPropagation();
  localStorage.removeItem(RECENT_SEARCH_KEY);
  hideSuggest();
}

function onSearchFocus(e) {
  if (e.target.value.trim().length < 2) renderRecentSuggest();
}

function renderRecentSuggest() {
  const recent = getRecentSearches();
  const box = document.getElementById('searchSuggest');
  if (recent.length === 0) { hideSuggest(); return; }
  box.innerHTML = `
    <div class="suggest-label suggest-recent">
      <span>Recent searches</span>
      <span class="suggest-clear-recent" onclick="clearRecentSearches(event)">Clear</span>
    </div>
    ${recent.map((t) => `
      <div class="suggest-item" role="option" onclick="pickRecentSearch('${escapeHtml(t).replace(/'/g, "\\'")}')">
        <svg class="icon-inline"><use href="#icon-search"/></svg>
        <div class="suggest-body"><span class="suggest-name">${escapeHtml(t)}</span></div>
      </div>`).join('')}`;
  suggestActiveIndex = -1;
  box.classList.add('show');
}

function pickRecentSearch(q) {
  document.getElementById('searchInput').value = q;
  hideSuggest();
  runSearch();
}

function onSearchInput(e) {
  clearTimeout(suggestTimer);
  const q = e.target.value.trim();
  suggestActiveIndex = -1;
  if (q.length < 2) { renderRecentSuggest(); return; }

  const box = document.getElementById('searchSuggest');
  box.innerHTML = `<div class="suggest-loading"><span class="suggest-spinner"></span>Searching…</div>`;
  box.classList.add('show');

  suggestTimer = setTimeout(async () => {
    let products = [];
    try {
      ({ products } = await api(`/products?q=${encodeURIComponent(q)}`));
    } catch { /* suggestions are best-effort — a failed fetch just shows the empty state below */ }
    if (document.getElementById('searchInput').value.trim() !== q) return; // input changed while we were fetching

    const matches = products.slice(0, 6);
    if (matches.length === 0) {
      box.innerHTML = `<div class="suggest-empty">No matches for "${escapeHtml(q)}"</div>
        <div class="suggest-footer" role="option" onclick="hideSuggest();runSearch();">
          <svg class="icon-inline"><use href="#icon-search"/></svg>Search "${escapeHtml(q)}" on Amazon
        </div>`;
      box.classList.add('show');
      return;
    }

    box.innerHTML = `
      <div class="suggest-label">Products</div>
      ${matches.map((p) => `
        <div class="suggest-item" role="option" onclick="pickSuggestion('${p.id}')">
          <img onerror="this.onerror=null;this.src='https://placehold.co/600x600/F1ECFB/5B5478?font=poppins&text=Shopkart';" src="${p.image}" alt="">
          <div class="suggest-body">
            <div class="suggest-name">${highlightMatch(p.name, q)}</div>
            <div class="suggest-meta"><span class="suggest-price">₹${p.price.toLocaleString('en-IN')}</span><span class="suggest-cat-pill">${escapeHtml(p.category)}</span></div>
          </div>
        </div>`).join('')}
      <div class="suggest-footer" role="option" onclick="hideSuggest();runSearch();">
        <svg class="icon-inline"><use href="#icon-search"/></svg>See all results for "${escapeHtml(q)}"
      </div>`;
    box.classList.add('show');
  }, 220);
}

function handleSearchKeydown(e) {
  const box = document.getElementById('searchSuggest');
  const rows = box.classList.contains('show') ? Array.from(box.querySelectorAll('.suggest-item, .suggest-footer')) : [];

  if (e.key === 'ArrowDown' && rows.length) {
    e.preventDefault();
    suggestActiveIndex = Math.min(suggestActiveIndex + 1, rows.length - 1);
    setActiveSuggestRow(rows);
  } else if (e.key === 'ArrowUp' && rows.length) {
    e.preventDefault();
    suggestActiveIndex = Math.max(suggestActiveIndex - 1, 0);
    setActiveSuggestRow(rows);
  } else if (e.key === 'Enter') {
    if (suggestActiveIndex >= 0 && rows[suggestActiveIndex]) { rows[suggestActiveIndex].click(); }
    else { hideSuggest(); runSearch(); }
  } else if (e.key === 'Escape') {
    hideSuggest();
  }
}
function setActiveSuggestRow(rows) {
  rows.forEach((r, i) => r.classList.toggle('active', i === suggestActiveIndex));
  if (rows[suggestActiveIndex]) rows[suggestActiveIndex].scrollIntoView({ block: 'nearest' });
}

function hideSuggest() { document.getElementById('searchSuggest').classList.remove('show'); suggestActiveIndex = -1; }
function pickSuggestion(id) {
  hideSuggest();
  openProductModal(id);
}
function runSearch() {
  state.query = document.getElementById('searchInput').value.trim();
  state.category = document.getElementById('searchCategory').value;
  if (state.query) saveRecentSearch(state.query);
  syncCatChips(state.category);
  loadProducts();
}
function filterByCategory(cat, el) {
  state.category = cat;
  state.query = '';
  document.getElementById('searchInput').value = '';
  document.getElementById('searchCategory').value = cat;
  syncCatChips(cat);
  loadProducts();
  document.getElementById('shopGrid').scrollIntoView({ behavior: 'smooth' });
}
function toggleHeroVisibility() {
  const hero = document.getElementById('heroSection');
  if (!hero) return;
  // Amazon-style behaviour: once someone searches for something, get straight
  // to results — the big promo banner only makes sense on the browse view.
  hero.style.display = state.query ? 'none' : '';
}

async function loadAmazonSearchResults(myRequestId) {
  document.getElementById('gridTitle').textContent = `Results for "${state.query}"`;
  document.getElementById('gridSubtitle').textContent = 'From Amazon';
  document.getElementById('amazonLinkBar').style.display = 'none';
  const grid = document.getElementById('productGrid');
  grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p style="color:var(--ink-soft);">Searching Amazon…</p></div>`;

  try {
    const { items } = await api(`/amazon/search?q=${encodeURIComponent(state.query)}`);
    if (myRequestId !== productRequestId) return; // a newer search already started; ignore this stale one

    document.getElementById('gridSubtitle').textContent = `${items.length} product${items.length !== 1 ? 's' : ''} found on Amazon`;

    if (!items || items.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><svg class="icon"><use href="#icon-search"/></svg><h3>No products found on Amazon</h3><p>Try a different search term.</p></div>`;
      return;
    }

    grid.innerHTML = items.map((it, idx) => `
      <a href="${it.url}" target="_blank" rel="noopener sponsored" class="card" style="text-decoration:none;animation-delay:${Math.min(idx * 35, 400)}ms;">
        <span class="card-tag" style="background:var(--ink);">AMAZON</span>
        <div class="card-media" style="background:#fff;"><img onerror="this.onerror=null;this.src='https://placehold.co/600x600/F1ECFB/5B5478?font=poppins&text=Shopkart';" style="object-fit:contain;padding:14px;" src="${it.image}" alt="${it.title}" loading="lazy"></div>
        <div class="card-body">
          <div class="card-title">${it.title}</div>
          ${it.rating ? `<div class="card-rating"><span class="stars">★ ${it.rating}</span> (${it.reviewCount.toLocaleString('en-IN')})</div>` : ''}
          <div class="card-price"><span class="price-now">${it.price || 'See price on Amazon'}</span></div>
          <div class="card-actions"><span class="btn btn-accent" style="flex:1;">Buy on Amazon</span></div>
        </div>
      </a>`).join('');
  } catch (e) {
    if (myRequestId !== productRequestId) return;
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><svg class="icon"><use href="#icon-search"/></svg><h3>Couldn't load Amazon results</h3><p style="color:var(--red);">${e.message}</p></div>`;
  }
}

function syncCatChips(cat) {
  document.querySelectorAll('.cat-chip').forEach((c) => {
    c.classList.toggle('active', (cat === 'all' && c.textContent === 'All') || c.textContent === cat);
  });
}

/* ============================= PRODUCT GRID ============================= */
let productRequestId = 0;
async function loadProducts() {
  const myRequestId = ++productRequestId;
  toggleHeroVisibility();

  // Searching now goes straight to Amazon — only category/browse view uses our own catalog.
  if (state.query) {
    return loadAmazonSearchResults(myRequestId);
  }

  const params = new URLSearchParams();
  if (state.category !== 'all') params.set('category', state.category);
  if (state.sort !== 'relevance') params.set('sort', state.sort);
  if (state.priceRange !== 'all') {
    const [lo, hi] = state.priceRange.split('-');
    params.set('minPrice', lo); params.set('maxPrice', hi);
  }

  const { products, count } = await api(`/products?${params.toString()}`);
  if (myRequestId !== productRequestId) return; // a newer request already finished; ignore this stale one
  state.products = products;

  document.getElementById('gridTitle').textContent = state.category === 'all' ? 'All Products' : state.category;
  document.getElementById('gridSubtitle').textContent = `${count} product${count !== 1 ? 's' : ''} found`;
  document.getElementById('amazonLinkBar').style.display = 'none';

  const grid = document.getElementById('productGrid');
  if (products.length === 0) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><svg class="icon"><use href="#icon-search"/></svg><h3>No products found</h3><p>Try a different category or clear filters.</p></div>`;
    return;
  }

  grid.innerHTML = products.map((p, idx) => {
    const off = Math.round((1 - p.price / p.mrp) * 100);
    return `
    <div class="card" style="animation-delay:${Math.min(idx * 35, 400)}ms;">
      ${p.tag ? `<span class="card-tag ${p.tag === 'NEW' ? 'new' : ''}">${p.tag}</span>` : ''}
      <button class="wishlist-heart ${isWishlisted(p.id) ? 'active' : ''}" onclick="event.stopPropagation(); toggleWishlist('${p.id}')" aria-label="Wishlist"><svg class="icon"><use href="#icon-heart"/></svg></button>
      <div class="card-media" onclick="openProductModal('${p.id}')"><img onerror="this.onerror=null;this.src='https://placehold.co/600x600/F1ECFB/5B5478?font=poppins&text=Shopkart';" src="${p.image}" alt="${p.name}" loading="lazy"></div>
      <div class="card-body">
        <span class="card-cat">${p.category}</span>
        <div class="card-title" onclick="openProductModal('${p.id}')">${p.name}</div>
        <div class="card-rating"><span class="stars">★ ${p.rating}</span> (${p.reviews.toLocaleString('en-IN')})</div>
        <div class="card-price">
          <span class="price-now">₹${p.price.toLocaleString('en-IN')}</span>
          <span class="price-mrp">₹${p.mrp.toLocaleString('en-IN')}</span>
          <span class="price-off">${off}% off</span>
        </div>
        <div class="card-actions">
          <button class="btn btn-outline" ${p.stock === 0 ? 'disabled' : ''} onclick="addToCart('${p.id}',1)">Add to Cart</button>
          <button class="btn btn-accent" ${p.stock === 0 ? 'disabled' : ''} onclick="buyNow('${p.id}')">Buy Now</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

/* ============================= PRODUCT MODAL ============================= */
let pdQty = 1, pdCurrentId = null;
async function openProductModal(id) {
  const { product: p, related } = await api(`/products/${id}`);
  pdQty = 1; pdCurrentId = id;
  const off = Math.round((1 - p.price / p.mrp) * 100);

  document.getElementById('pdContent').innerHTML = `
    <div class="pd-media">
      <img onerror="this.onerror=null;this.src='https://placehold.co/600x600/F1ECFB/5B5478?font=poppins&text=Shopkart';" id="pdMainImg" src="${(p.images && p.images[0]) || p.image}" alt="${p.name}">
      ${p.images && p.images.length > 1 ? `<div class="pd-gallery">${p.images.map((img, i) => `<img src="${img}" class="${i===0?'active':''}" onclick="document.getElementById('pdMainImg').src=this.src; this.parentElement.querySelectorAll('img').forEach(x=>x.classList.remove('active')); this.classList.add('active');">`).join('')}</div>` : ''}
    </div>
    <div class="pd-body">
      <button class="wishlist-heart ${isWishlisted(p.id) ? 'active' : ''}" style="position:static;margin-bottom:8px;" onclick="toggleWishlist('${p.id}')" aria-label="Wishlist"><svg class="icon"><use href="#icon-heart"/></svg></button>
      <span class="pd-cat">${p.category}</span>
      <h2 class="pd-title">${p.name}</h2>
      <div class="pd-rating"><span class="stars">★★★★★</span> ${p.rating} · ${p.reviews.toLocaleString('en-IN')} ratings</div>
      <div class="pd-price">
        <span class="now">₹${p.price.toLocaleString('en-IN')}</span>
        <span class="price-mrp">₹${p.mrp.toLocaleString('en-IN')}</span>
        <span class="price-off">${off}% off</span>
      </div>
      <div class="stock-badge ${p.stock < 15 ? 'low' : ''}">${p.stock === 0 ? 'Out of stock' : (p.stock < 15 ? `Only ${p.stock} left in stock!` : 'In stock')}</div>
      <p class="pd-desc">${p.description}</p>
      <div class="qty-row">
        <span style="font-size:13px;font-weight:700;">Quantity</span>
        <div class="qty-control"><button onclick="changePdQty(-1)">−</button><span id="pdQtyVal">1</span><button onclick="changePdQty(1)">+</button></div>
      </div>
      <div class="pd-actions">
        <button class="btn btn-accent" ${p.stock === 0 ? 'disabled' : ''} onclick="addToCart('${p.id}', pdQty); closeProductModal();">Add to Cart</button>
        <button class="btn btn-primary" ${p.stock === 0 ? 'disabled' : ''} onclick="buyNow('${p.id}')">Buy Now</button>
      </div>
      ${related.length ? `
        <div style="margin-top:26px;">
          <div style="font-weight:700;font-size:13.5px;margin-bottom:10px;">You may also like</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            ${related.map((r) => `
              <div style="width:90px;cursor:pointer;" onclick="openProductModal('${r.id}')">
                <img onerror="this.onerror=null;this.src='https://placehold.co/600x600/F1ECFB/5B5478?font=poppins&text=Shopkart';" src="${r.image}" style="width:90px;height:90px;object-fit:cover;border-radius:8px;">
                <div style="font-size:10.5px;margin-top:4px;color:var(--ink-soft);">₹${r.price}</div>
              </div>`).join('')}
          </div>
        </div>` : ''}
      <div id="pdReviews"></div>
    </div>`;
  document.getElementById('pdOverlay').classList.add('show');
  loadReviews(id);
}
function changePdQty(d) { pdQty = Math.max(1, pdQty + d); document.getElementById('pdQtyVal').textContent = pdQty; }
function closeProductModal() { document.getElementById('pdOverlay').classList.remove('show'); }
async function buyNow(id) {
  if (!requireLogin()) return;
  closeProductModal();
  state.coupon = null;
  await openCheckout({ productId: id, qty: pdQty });
}

/* ============================= CART ============================= */
async function refreshCart() {
  if (!state.token) return;
  try { state.cart = await api('/cart'); updateCartBadge(); } catch (e) { console.error(e); }
}
async function addToCart(id, qty) {
  if (!requireLogin()) return;
  try {
    state.cart = await api('/cart', { method: 'POST', body: JSON.stringify({ productId: id, qty }) });
    updateCartBadge();
    bumpCartIcon();
    showToast('Added to cart 🛒');
  } catch (e) { showToast(e.message); }
}
function bumpCartIcon() {
  const wrap = document.getElementById('cartBtn')?.querySelector('.icon-wrap');
  if (!wrap) return;
  wrap.classList.remove('bump');
  void wrap.offsetWidth; // restart animation
  wrap.classList.add('bump');
}
async function changeCartQty(id, delta) {
  const item = state.cart.items.find((i) => i.id === id);
  if (!item) return;
  const newQty = Math.max(1, item.qty + delta);
  state.cart = await api(`/cart/${id}`, { method: 'PUT', body: JSON.stringify({ qty: newQty }) });
  updateCartBadge(); renderCart();
}
async function removeFromCart(id) {
  state.cart = await api(`/cart/${id}`, { method: 'DELETE' });
  updateCartBadge(); renderCart();
}
function updateCartBadge() {
  const count = state.cart.items.reduce((s, i) => s + i.qty, 0);
  const el = document.getElementById('cartCount');
  el.textContent = count; el.style.display = count > 0 ? 'flex' : 'none';
}
function renderCart() {
  const wrap = document.getElementById('cartItemsWrap');
  const foot = document.getElementById('cartFoot');
  const c = state.cart;

  if (!state.user) {
    wrap.innerHTML = `<div class="empty-state"><svg class="icon"><use href="#icon-lock"/></svg><h3>Login to see your cart</h3><p>Your cart is saved to your account.</p></div>`;
    foot.innerHTML = `<button class="btn btn-primary" style="width:100%;padding:13px;" onclick="closeCart(); openAuth('login');">Login</button>`;
    return;
  }
  if (c.items.length === 0) {
    wrap.innerHTML = `<div class="empty-state"><svg class="icon"><use href="#icon-cart"/></svg><h3>Your cart is empty</h3><p>Add some products to get started.</p></div>`;
    foot.innerHTML = '';
    return;
  }
  wrap.innerHTML = c.items.map((i) => `
    <div class="cart-item">
      <img onerror="this.onerror=null;this.src='https://placehold.co/600x600/F1ECFB/5B5478?font=poppins&text=Shopkart';" src="${i.image}" alt="${i.name}">
      <div class="cart-item-body">
        <div class="cart-item-title">${i.name}</div>
        <div class="cart-item-row">
          <div class="mini-qty"><button onclick="changeCartQty('${i.id}',-1)">−</button><span>${i.qty}</span><button onclick="changeCartQty('${i.id}',1)">+</button></div>
          <span class="cart-item-price">₹${(i.price * i.qty).toLocaleString('en-IN')}</span>
        </div>
        <div class="cart-item-linkrow">
          <button class="remove-link" onclick="removeFromCart('${i.id}')">Remove</button>
          <button class="buy-now-link" onclick="closeCart(); state.coupon=null; openCheckout({productId:'${i.id}', qty:${i.qty}});">Buy Now</button>
        </div>
      </div>
    </div>`).join('');

  const finalTotal = Math.max(0, c.total - (state.coupon ? state.coupon.discount : 0));
  foot.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:12px;">
      <input id="couponInput" placeholder="Coupon code" class="adm-input" style="flex:1;padding:8px 10px;border:1.5px solid var(--line);border-radius:7px;font-size:13px;" value="${state.coupon ? state.coupon.code : ''}">
      ${state.coupon
        ? `<button class="btn btn-outline" style="padding:8px 12px;" onclick="removeCoupon()">Remove</button>`
        : `<button class="btn btn-outline" style="padding:8px 12px;" onclick="applyCoupon()">Apply</button>`}
    </div>
    <div id="couponMsgBox" style="font-size:12px;margin-bottom:10px;">${state.coupon ? `<span style="color:var(--teal);">"${state.coupon.code}" applied — you save ₹${state.coupon.discount.toLocaleString('en-IN')} more!</span>` : ''}</div>
    <div class="cart-sum-row"><span>Price (${c.items.reduce((n, i) => n + i.qty, 0)} item${c.items.length !== 1 ? 's' : ''})</span><span>₹${c.mrpTotal.toLocaleString('en-IN')}</span></div>
    <div class="cart-sum-row"><span>Discount on MRP</span><span>−₹${c.savings.toLocaleString('en-IN')}</span></div>
    ${state.coupon ? `<div class="cart-sum-row"><span>Coupon (${state.coupon.code})</span><span>−₹${state.coupon.discount.toLocaleString('en-IN')}</span></div>` : ''}
    <div class="cart-sum-row"><span>Delivery Charges</span><span>${c.delivery === 0 ? 'FREE' : '₹' + c.delivery}</span></div>
    <div class="cart-sum-row total"><span>Total Payable</span><span>₹${finalTotal.toLocaleString('en-IN')}</span></div>
    <button class="btn btn-primary" onclick="openCheckout()">Proceed to Checkout</button>`;
}
function openCart() { renderCart(); document.getElementById('cartOverlay').classList.add('show'); document.getElementById('cartDrawer').classList.add('open'); }
function closeCart() { document.getElementById('cartOverlay').classList.remove('show'); document.getElementById('cartDrawer').classList.remove('open'); }

/* ============================= CHECKOUT ============================= */
let selectedPayment = 'razorpay';
// When set, checkout is for a single "Buy Now" item only — completely
// separate from whatever else is sitting in the cart.
let checkoutBuyNow = null;
async function openCheckout(buyNowItem) {
  if (!requireLogin()) return;
  checkoutBuyNow = buyNowItem || null;

  let c;
  if (checkoutBuyNow) {
    try {
      const { product: p } = await api(`/products/${checkoutBuyNow.productId}`);
      const qty = Math.max(1, checkoutBuyNow.qty || 1);
      checkoutBuyNow.qty = qty;
      const subtotal = p.price * qty;
      const mrpTotal = p.mrp * qty;
      const delivery = subtotal === 0 || subtotal >= 499 ? 0 : 49;
      c = {
        items: [{ id: p.id, qty, name: p.name, price: p.price, mrp: p.mrp, image: (p.images && p.images[0]) || p.image }],
        subtotal, mrpTotal, delivery, savings: mrpTotal - subtotal, total: subtotal + delivery,
      };
    } catch (e) { showToast(e.message); checkoutBuyNow = null; return; }
  } else {
    if (state.cart.items.length === 0) { showToast('Your cart is empty'); return; }
    c = state.cart;
  }
  closeCart();
  selectedPayment = 'razorpay';
  const discount = state.coupon ? state.coupon.discount : 0;
  const payable = Math.max(0, c.total - discount);

  let savedAddresses = [];
  try { savedAddresses = (await api('/addresses')).addresses; } catch (e) { /* ignore */ }
  let availableCoupons = [];
  try {
    // For a Buy Now purchase, check coupon eligibility against just this
    // item's price, not the whole cart.
    const couponsUrl = checkoutBuyNow
      ? `/coupons?productId=${encodeURIComponent(checkoutBuyNow.productId)}&qty=${checkoutBuyNow.qty}`
      : '/coupons';
    availableCoupons = (await api(couponsUrl)).coupons;
  } catch (e) { /* ignore */ }

  document.getElementById('checkoutContent').innerHTML = `
    <div class="checkout-body">
      <div>
        <h3>Shipping Details</h3>
        ${savedAddresses.length ? `
          <div class="form-row"><label>Use a saved address</label>
            <select id="ckSavedAddr" class="adm-select" onchange="fillSavedAddress(this.value)">
              <option value="">— Enter new address —</option>
              ${savedAddresses.map((a) => `<option value="${a._id}" ${a.isDefault ? 'selected':''}>${a.label} — ${a.line}, ${a.city}</option>`).join('')}
            </select>
          </div>` : ''}
        <div class="form-row"><label>Full Name</label><input id="ckName" value="${state.user.name}"></div>
        <div class="form-grid-2">
          <div class="form-row"><label>Phone</label><input id="ckPhone" placeholder="10-digit mobile number"></div>
          <div class="form-row"><label>Pincode</label><input id="ckPin" placeholder="e.g. 400001"></div>
        </div>
        <div class="form-row"><label>Address</label><input id="ckAddr" placeholder="House no, street, area"></div>
        <div class="form-grid-2">
          <div class="form-row"><label>City</label><input id="ckCity" placeholder="City"></div>
          <div class="form-row"><label>State</label><input id="ckState" placeholder="State"></div>
        </div>
        <h3 style="margin-top:22px;">Payment Method</h3>
        <div class="pay-option active" id="payRzp" onclick="selectPayment('razorpay')"><svg class="icon"><use href="#icon-card"/></svg>Card / UPI / Netbanking (Razorpay)</div>
        <div class="pay-option" id="payCod" onclick="selectPayment('cod')"><svg class="icon"><use href="#icon-cash"/></svg>Cash on Delivery</div>
      </div>
      <div class="order-summary-box">
        <h3 style="font-size:15px;">Order Summary</h3>
        ${checkoutBuyNow ? `<div style="font-size:11.5px;color:var(--ink-soft);margin-bottom:8px;">Buying this item only — rest of your cart is untouched.</div>` : ''}
        ${c.items.map((i) => `<div class="os-item"><span class="os-item-name">${i.name} × ${i.qty}</span><span>₹${(i.price*i.qty).toLocaleString('en-IN')}</span></div>`).join('')}
        ${availableCoupons.length ? `
          <div class="offers-box">
            <div class="offers-box-title"><svg class="icon-inline" style="width:14px;height:14px;"><use href="#icon-tag"/></svg>Available Offers</div>
            ${availableCoupons.map((cp) => `
              <div class="offer-row ${!cp.eligible ? 'locked' : ''} ${state.coupon && state.coupon.code === cp.code ? 'applied' : ''}">
                <div>
                  <div class="offer-code">${cp.code}</div>
                  <div class="offer-desc">${cp.type === 'percent' ? `${cp.value}% off` : `₹${cp.value} off`}${cp.maxDiscount ? ` up to ₹${cp.maxDiscount}` : ''} ${cp.minOrder ? `on orders above ₹${cp.minOrder}` : ''}</div>
                </div>
                ${state.coupon && state.coupon.code === cp.code
                  ? `<button class="offer-btn applied-btn" onclick="removeCoupon(); openCheckout(checkoutBuyNow);">Remove</button>`
                  : `<button class="offer-btn" ${!cp.eligible ? 'disabled' : ''} onclick="applyCouponCode('${cp.code}')">Apply</button>`}
              </div>`).join('')}
          </div>` : ''}
        ${state.coupon ? `<div class="os-item"><span>Coupon (${state.coupon.code})</span><span>−₹${discount.toLocaleString('en-IN')}</span></div>` : ''}
        <div class="os-item"><span>Delivery</span><span>${c.delivery===0?'FREE':'₹'+c.delivery}</span></div>
        <div class="os-item total"><span>Total</span><span>₹${payable.toLocaleString('en-IN')}</span></div>
        <button class="btn btn-accent" style="width:100%;padding:13px;margin-top:16px;" id="placeOrderBtn" onclick="placeOrder()">Place Order</button>
      </div>
    </div>`;
  savedAddresses.filter((a) => a.isDefault).forEach((a) => fillSavedAddress(a._id, savedAddresses));
  document.getElementById('checkoutOverlay').classList.add('show');
}
function fillSavedAddress(addrId, list) {
  if (!addrId) return;
  api('/addresses').then(({ addresses }) => {
    const a = addresses.find((x) => x._id === addrId);
    if (!a) return;
    document.getElementById('ckName').value = a.name;
    document.getElementById('ckPhone').value = a.phone;
    document.getElementById('ckPin').value = a.pincode;
    document.getElementById('ckAddr').value = a.line;
    document.getElementById('ckCity').value = a.city;
    document.getElementById('ckState').value = a.state;
  });
}
function selectPayment(type) {
  selectedPayment = type;
  document.getElementById('payRzp').classList.toggle('active', type === 'razorpay');
  document.getElementById('payCod').classList.toggle('active', type === 'cod');
}
function closeCheckout() {
  document.getElementById('checkoutOverlay').classList.remove('show');
  if (checkoutBuyNow) {
    // A coupon applied during a single-item Buy Now checkout was validated
    // against that item's price only — don't let it leak into the cart.
    checkoutBuyNow = null;
    state.coupon = null;
  }
}

function readAddress() {
  return {
    name: document.getElementById('ckName').value.trim(),
    phone: document.getElementById('ckPhone').value.trim(),
    line: document.getElementById('ckAddr').value.trim(),
    city: document.getElementById('ckCity').value.trim(),
    state: document.getElementById('ckState').value.trim(),
    pincode: document.getElementById('ckPin').value.trim(),
  };
}

async function placeOrder() {
  const address = readAddress();
  if (!address.name || !address.phone || !address.line) { showToast('Please fill all required fields'); return; }

  const btn = document.getElementById('placeOrderBtn');
  btn.disabled = true; btn.textContent = 'Processing…';

  try {
    if (selectedPayment === 'cod') {
      const body = { address, couponCode: state.coupon ? state.coupon.code : undefined };
      if (checkoutBuyNow) body.buyNow = checkoutBuyNow;
      const result = await api('/orders/cod', { method: 'POST', body: JSON.stringify(body) });
      showOrderConfirmation(result.orderId);
    } else {
      const startBody = { couponCode: state.coupon ? state.coupon.code : undefined };
      if (checkoutBuyNow) startBody.buyNow = checkoutBuyNow;
      const { razorpayOrderId, amount, currency, keyId } = await api('/orders/checkout', { method: 'POST', body: JSON.stringify(startBody) });

      const rzp = new Razorpay({
        key: keyId,
        order_id: razorpayOrderId,
        amount, currency,
        name: 'Shopkart',
        description: 'Order payment',
        prefill: { name: address.name, contact: address.phone },
        theme: { color: '#14171F' },
        handler: async function (response) {
          try {
            const verifyBody = {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              address,
              couponCode: state.coupon ? state.coupon.code : undefined,
            };
            if (checkoutBuyNow) verifyBody.buyNow = checkoutBuyNow;
            const result = await api('/orders/verify', {
              method: 'POST',
              body: JSON.stringify(verifyBody),
            });
            showOrderConfirmation(result.orderId);
          } catch (e) {
            showToast(e.message);
          }
        },
        modal: {
          ondismiss: function () { btn.disabled = false; btn.textContent = 'Place Order'; },
        },
      });
      rzp.open();
      btn.disabled = false; btn.textContent = 'Place Order';
      return;
    }
  } catch (e) {
    showToast(e.message);
  }
  btn.disabled = false; btn.textContent = 'Place Order';
}

function showOrderConfirmation(orderId) {
  document.getElementById('checkoutContent').innerHTML = `
    <div class="confirm-box">
      <div class="confirm-icon"><svg class="icon"><use href="#icon-check"/></svg></div>
      <h2>Order placed successfully!</h2>
      <p>Your order has been confirmed and will be delivered soon.</p>
      <div class="order-id-box"><div style="font-size:11px;color:var(--ink-soft);">ORDER ID</div><div style="font-weight:700;font-size:15px;">#${orderId}</div></div>
      <button class="btn btn-primary" style="padding:12px 28px;" onclick="checkoutBuyNow=null; closeCheckout(); refreshCart(); loadProducts();">Continue Shopping</button>
    </div>`;
  if (checkoutBuyNow) {
    // Buy Now only purchased one item — refresh from the server to get the
    // real remaining cart instead of wiping it out locally.
    refreshCart();
  } else {
    state.cart = { items: [], subtotal: 0, delivery: 0, savings: 0, total: 0 };
  }
  checkoutBuyNow = null;
  state.coupon = null;
  updateCartBadge();
}

/* ============================= ORDERS ============================= */
async function openOrders() {
  if (!requireLogin()) return;
  const { orders } = await api('/orders');
  const content = document.getElementById('ordersContent');
  if (orders.length === 0) {
    content.innerHTML = `<div class="empty-state"><svg class="icon"><use href="#icon-package"/></svg><h3>No orders yet</h3><p>Your placed orders will show up here.</p></div>`;
  } else {
    content.innerHTML = `<h2 style="font-size:20px;margin-bottom:16px;">My Orders</h2>` + orders.map((o) => `
      <div class="order-card">
        <div class="order-card-head">
          <div><strong>#${o.id.slice(-6).toUpperCase()}</strong> · ${new Date(o.createdAt).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}</div>
          <span class="order-status ${o.status}">${o.status.replace('_',' ')}</span>
        </div>
        ${o.items.map((it) => `<div class="order-item-line"><span>${it.name} × ${it.qty}</span><span>₹${(it.price*it.qty).toLocaleString('en-IN')}</span></div>`).join('')}
        ${o.discount ? `<div class="order-item-line" style="color:var(--teal);"><span>Coupon ${o.couponCode ? '('+o.couponCode+')' : ''}</span><span>−₹${o.discount.toLocaleString('en-IN')}</span></div>` : ''}
        <div class="order-item-line" style="font-weight:700;color:var(--ink);border-top:1px solid var(--line);padding-top:6px;margin-top:6px;"><span>Total</span><span>₹${o.total.toLocaleString('en-IN')}</span></div>
        ${trackingProgressHtml(o.trackingStatus || 'processing')}
      </div>`).join('');
  }
  document.getElementById('ordersOverlay').classList.add('show');
}
function closeOrders() { document.getElementById('ordersOverlay').classList.remove('show'); }

/* ============================= TOAST ============================= */
let toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ============================= CHATBOT ============================= */
let chatHistory = [];
function seedChat() {
  addBotMessage("Hi! 👋 I'm the Shopkart Assistant. Ask me anything about orders, delivery, returns, or products.", [
    'Track my order', 'Return policy', 'Payment options',
  ]);
}
function toggleChat(open) {
  document.getElementById('chatPanel').classList.toggle('open', open);
  if (open) document.getElementById('chatBadge').style.display = 'none';
}
function addBotMessage(text, quickReplies) {
  const body = document.getElementById('chatBody');
  const wrap = document.createElement('div');
  wrap.className = 'msg bot'; wrap.textContent = text;
  body.appendChild(wrap);
  if (quickReplies && quickReplies.length) {
    const qr = document.createElement('div'); qr.className = 'quick-replies';
    qr.innerHTML = quickReplies.map((q) => `<button class="qr-btn" onclick="handleQuickReply('${q.replace(/'/g, "\\'")}')">${q}</button>`).join('');
    body.appendChild(qr);
  }
  body.scrollTop = body.scrollHeight;
}
function addUserMessage(text) {
  const body = document.getElementById('chatBody');
  const wrap = document.createElement('div'); wrap.className = 'msg user'; wrap.textContent = text;
  body.appendChild(wrap); body.scrollTop = body.scrollHeight;
}
function handleQuickReply(text) { addUserMessage(text); askBot(text); }
function sendChat() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text) return;
  addUserMessage(text); input.value = '';
  askBot(text);
}
async function askBot(message) {
  const body = document.getElementById('chatBody');
  const typing = document.createElement('div');
  typing.className = 'msg bot typing'; typing.textContent = 'Typing…';
  body.appendChild(typing); body.scrollTop = body.scrollHeight;

  try {
    const { reply } = await api('/chat', { method: 'POST', body: JSON.stringify({ message, history: chatHistory }) });
    typing.remove();
    addBotMessage(reply);
    chatHistory.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
    if (chatHistory.length > 12) chatHistory = chatHistory.slice(-12);
  } catch (e) {
    typing.remove();
    addBotMessage("Sorry, something went wrong. Please try again in a moment.");
  }
}

/* ============================= FOOTER INFO PAGES ============================= */
const INFO_PAGES = {
  careers: {
    title: 'Careers',
    icon: 'user',
    tagline: 'Join the team building Shopkart',
    body: `<p>We're building the next generation of online shopping in India. If you're passionate about e-commerce, technology, or customer experience, we'd love to hear from you.</p>
    <div class="info-contact"><svg class="icon-inline" style="width:15px;height:15px;"><use href="#icon-send"/></svg>careers@shopkart.example</div>`,
  },
  press: {
    title: 'Press',
    icon: 'tag',
    tagline: 'Media & press inquiries',
    body: `<p>For media inquiries, interview requests, or press kits, please reach out to our communications team.</p>
    <div class="info-contact"><svg class="icon-inline" style="width:15px;height:15px;"><use href="#icon-send"/></svg>press@shopkart.example</div>`,
  },
  returns: {
    title: 'Returns & Refunds',
    icon: 'return',
    tagline: 'Easy, hassle-free returns',
    body: `<p>You can return most items within <strong>7 days</strong> of delivery, provided they're unused and in their original packaging.</p>
    <ul>
      <li>Go to <strong>My Orders</strong> and select the item you want to return.</li>
      <li>Choose a reason and confirm the pickup address.</li>
      <li>Once the item is picked up and inspected, refunds are processed within 3-5 business days.</li>
    </ul>
    <p>Refunds go back to the original payment method, or as store credit for Cash on Delivery orders.</p>`,
  },
  shipping: {
    title: 'Shipping Info',
    icon: 'truck',
    tagline: 'Fast, reliable delivery',
    body: `<p>Standard delivery takes <strong>2-5 business days</strong> depending on your location.</p>
    <ul>
      <li>Free delivery on all orders above ₹499.</li>
      <li>A flat ₹49 delivery fee applies to orders below ₹499.</li>
      <li>You'll receive tracking updates via the Orders page once your item ships.</li>
    </ul>`,
  },
  terms: {
    title: 'Terms of Use',
    icon: 'check',
    tagline: 'Please read before shopping',
    body: `<p>By using Shopkart, you agree to shop in good faith, provide accurate information at checkout, and use the platform only for lawful purposes.</p>
    <p>Prices, offers, and product availability may change without notice. Shopkart reserves the right to cancel orders in cases of pricing errors, suspected fraud, or stock unavailability.</p>`,
  },
  privacy: {
    title: 'Privacy Policy',
    icon: 'lock',
    tagline: 'Your data, protected',
    body: `<p>We collect the information needed to process your orders — your name, address, phone number, and payment details — and never sell this data to third parties.</p>
    <p>Payment information is handled securely by Razorpay and is never stored on our servers. You can request deletion of your account data at any time by contacting support.</p>`,
  },
  seller: {
    title: 'Seller Policy',
    icon: 'card',
    tagline: 'Sell on Shopkart',
    body: `<p>Sellers on Shopkart are required to list accurate product descriptions, honor stated stock levels, and fulfill orders within the promised delivery window.</p>
    <div class="info-contact"><svg class="icon-inline" style="width:15px;height:15px;"><use href="#icon-send"/></svg>sellers@shopkart.example</div>`,
  },
};

function showInfo(key) {
  const page = INFO_PAGES[key];
  if (!page) return;
  document.getElementById('infoHead').innerHTML = `
    <span class="info-head-icon"><svg><use href="#icon-${page.icon}"/></svg></span>
    <h2>${page.title}</h2>
    <p>${page.tagline}</p>`;
  document.getElementById('infoContent').innerHTML = page.body;
  document.getElementById('infoOverlay').classList.add('show');
}
function closeInfo() { document.getElementById('infoOverlay').classList.remove('show'); }

/* ============================= WISHLIST ============================= */
async function refreshWishlist() {
  if (!state.token) return;
  try {
    const { items } = await api('/wishlist');
    state.wishlist = items;
    updateWishlistBadge();
  } catch (e) { console.error(e); }
}
function updateWishlistBadge() {
  const badge = document.getElementById('wishlistCount');
  const n = state.wishlist.length;
  badge.textContent = n;
  badge.style.display = n > 0 ? 'inline-flex' : 'none';
}
function isWishlisted(id) { return state.wishlist.some((p) => p.id === id); }

async function toggleWishlist(id) {
  if (!requireLogin()) return;
  try {
    if (isWishlisted(id)) {
      const { items } = await api(`/wishlist/${id}`, { method: 'DELETE' });
      state.wishlist = items;
      showToast('Removed from wishlist');
    } else {
      const { items } = await api(`/wishlist/${id}`, { method: 'POST' });
      state.wishlist = items;
      showToast('Added to wishlist ❤️');
    }
    updateWishlistBadge();
    loadProducts(); // refresh heart icon states on cards
    // also refresh the heart button inside the open product detail modal, if it's showing this product
    if (pdCurrentId === id) {
      const pdHeart = document.querySelector('#pdContent .wishlist-heart');
      if (pdHeart) pdHeart.classList.toggle('active', isWishlisted(id));
    }
  } catch (e) { showToast(e.message); }
}

function openWishlist() {
  if (!requireLogin()) return;
  const wrap = document.getElementById('wishlistItemsWrap');
  if (state.wishlist.length === 0) {
    wrap.innerHTML = `<div class="empty-state" style="padding:40px 20px;"><svg class="icon"><use href="#icon-heart"/></svg><h3>Your wishlist is empty</h3><p>Tap the heart on any product to save it here.</p></div>`;
  } else {
    wrap.innerHTML = state.wishlist.map((p) => `
      <div class="cart-item">
        <img onerror="this.onerror=null;this.src='https://placehold.co/600x600/F1ECFB/5B5478?font=poppins&text=Shopkart';" src="${p.image}" alt="${p.name}">
        <div class="cart-item-info">
          <div class="cart-item-name">${p.name}</div>
          <div class="cart-item-price">₹${p.price.toLocaleString('en-IN')}</div>
          <div class="cart-item-linkrow">
            <button class="buy-now-link" onclick="closeWishlist(); addToCart('${p.id}',1); showToast('Added to cart');">Add to Cart</button>
            <button class="remove-link" onclick="toggleWishlist('${p.id}'); openWishlist();">Remove</button>
          </div>
        </div>
      </div>`).join('');
  }
  document.getElementById('wishlistOverlay').classList.add('show');
  document.getElementById('wishlistDrawer').classList.add('open');
}
function closeWishlist() {
  document.getElementById('wishlistOverlay').classList.remove('show');
  document.getElementById('wishlistDrawer').classList.remove('open');
}

/* ============================= ADDRESS BOOK ============================= */
async function openAddressBook() {
  if (!requireLogin()) return;
  await renderAddressBook();
  document.getElementById('infoOverlay').classList.add('show');
}

async function renderAddressBook() {
  const { addresses } = await api('/addresses');
  document.getElementById('infoHead').innerHTML = `
    <span class="info-head-icon"><svg><use href="#icon-pin"/></svg></span>
    <h2>My Addresses</h2>
    <p>Manage your saved delivery addresses</p>`;
  document.getElementById('infoContent').innerHTML = `
    <div id="addrList">
      ${addresses.length === 0 ? '<p style="color:var(--ink-soft);">No saved addresses yet.</p>' : addresses.map((a) => `
        <div style="border:1.5px solid var(--line);border-radius:8px;padding:12px;margin-bottom:10px;">
          <strong>${a.label}</strong> ${a.isDefault ? '<span style="color:var(--teal);font-size:11px;">(Default)</span>' : ''}
          <p style="margin:4px 0;font-size:13.5px;color:var(--ink-soft);">${a.name}, ${a.phone}<br>${a.line}, ${a.city}, ${a.state} - ${a.pincode}</p>
          <button class="remove-link" onclick="deleteAddress('${a._id}')">Delete</button>
        </div>`).join('')}
    </div>
    <h3 style="font-size:15px;margin:20px 0 10px;">Add new address</h3>
    <div id="addrMsg" style="color:#D6482B;font-size:12.5px;margin-bottom:8px;"></div>
    <div class="form-row"><label>Label</label><input id="newAddrLabel" placeholder="Home / Office"></div>
    <div class="form-row"><label>Full name</label><input id="newAddrName"></div>
    <div class="form-row"><label>Phone</label><input id="newAddrPhone"></div>
    <div class="form-row"><label>Address line</label><input id="newAddrLine"></div>
    <div class="form-row"><label>City</label><input id="newAddrCity"></div>
    <div class="form-row"><label>State</label><input id="newAddrState"></div>
    <div class="form-row"><label>Pincode</label><input id="newAddrPincode"></div>
    <button class="btn btn-primary" style="width:100%;padding:11px;margin-top:8px;" onclick="saveNewAddress()">Save address</button>`;
}

async function saveNewAddress() {
  const body = {
    label: document.getElementById('newAddrLabel').value.trim() || 'Home',
    name: document.getElementById('newAddrName').value.trim(),
    phone: document.getElementById('newAddrPhone').value.trim(),
    line: document.getElementById('newAddrLine').value.trim(),
    city: document.getElementById('newAddrCity').value.trim(),
    state: document.getElementById('newAddrState').value.trim(),
    pincode: document.getElementById('newAddrPincode').value.trim(),
  };
  try {
    await api('/addresses', { method: 'POST', body: JSON.stringify(body) });
    showToast('Address saved');
    await renderAddressBook();
  } catch (e) {
    document.getElementById('addrMsg').textContent = e.message;
  }
}
async function deleteAddress(id) {
  await api(`/addresses/${id}`, { method: 'DELETE' });
  await renderAddressBook();
}

/* ============================= REVIEWS ============================= */
async function loadReviews(productId) {
  const box = document.getElementById('pdReviews');
  if (!box) return;
  box.innerHTML = `<p style="color:var(--ink-soft);font-size:13px;">Loading reviews…</p>`;
  try {
    const { reviews } = await api(`/reviews/${productId}`);
    const myReview = state.user ? reviews.find((r) => r.userName === state.user.name) : null;
    box.innerHTML = `
      <div style="border-top:1px solid var(--line);margin-top:18px;padding-top:16px;">
        <h4 style="font-size:14px;margin-bottom:10px;">Customer Reviews (${reviews.length})</h4>
        ${state.user ? `
          <div style="background:var(--bg-alt);border-radius:8px;padding:12px;margin-bottom:14px;">
            <div style="margin-bottom:6px;font-size:12.5px;font-weight:700;">${myReview ? 'Update your review' : 'Write a review'}</div>
            <select id="reviewRating" class="adm-select" style="width:auto;display:inline-block;margin-bottom:6px;">
              ${[5,4,3,2,1].map((n) => `<option value="${n}" ${myReview && myReview.rating===n ? 'selected':''}>${n} ★</option>`).join('')}
            </select>
            <textarea id="reviewComment" placeholder="Share your experience..." style="width:100%;min-height:60px;padding:8px;border:1.5px solid var(--line);border-radius:6px;font-family:inherit;font-size:13px;margin-top:6px;">${myReview ? myReview.comment : ''}</textarea>
            <button class="btn btn-accent" style="margin-top:8px;padding:8px 16px;" onclick="submitReview('${productId}')">${myReview ? 'Update review' : 'Submit review'}</button>
          </div>` : `<p style="font-size:12.5px;color:var(--ink-soft);"><a href="#" onclick="openAuth('login');return false;" style="font-weight:700;">Log in</a> to write a review.</p>`}
        <div id="reviewsList">
          ${reviews.length === 0 ? '<p style="color:var(--ink-soft);font-size:13px;">No reviews yet — be the first!</p>' : reviews.map((r) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--line);">
              <div style="font-size:12.5px;"><strong>${r.userName}</strong> <span class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)}</span></div>
              <p style="font-size:13px;margin:4px 0 0;">${r.comment}</p>
            </div>`).join('')}
        </div>
      </div>`;
  } catch (e) { box.innerHTML = ''; }
}

async function submitReview(productId) {
  const rating = Number(document.getElementById('reviewRating').value);
  const comment = document.getElementById('reviewComment').value.trim();
  if (!comment) return showToast('Please write a comment');
  try {
    await api(`/reviews/${productId}`, { method: 'POST', body: JSON.stringify({ rating, comment }) });
    showToast('Review saved, thank you!');
    await loadReviews(productId);
  } catch (e) { showToast(e.message); }
}

/* ============================= COUPON ============================= */
async function applyCoupon() {
  const input = document.getElementById('couponInput');
  const msg = document.getElementById('couponMsgBox');
  const code = input.value.trim();
  if (!code) return;
  try {
    const data = await api('/coupons/validate', { method: 'POST', body: JSON.stringify({ code }) });
    state.coupon = data;
    msg.innerHTML = `<span style="color:var(--teal);">"${data.code}" applied — you save ₹${data.discount.toLocaleString('en-IN')} more!</span>`;
    renderCart();
  } catch (e) {
    state.coupon = null;
    msg.innerHTML = `<span style="color:var(--red);">${e.message}</span>`;
    renderCart();
  }
}

// Used by the "Available Offers" list on the checkout page — applies a
// coupon by code and re-renders checkout so the total updates immediately.
async function applyCouponCode(code) {
  try {
    const body = { code };
    if (checkoutBuyNow) body.buyNow = checkoutBuyNow;
    const data = await api('/coupons/validate', { method: 'POST', body: JSON.stringify(body) });
    state.coupon = data;
    showToast(`"${data.code}" applied — you save ₹${data.discount.toLocaleString('en-IN')}!`);
  } catch (e) {
    showToast(e.message);
  }
  openCheckout(checkoutBuyNow);
}
function removeCoupon() {
  state.coupon = null;
  const input = document.getElementById('couponInput');
  if (input) input.value = '';
  const msg = document.getElementById('couponMsgBox');
  if (msg) msg.innerHTML = '';
  renderCart();
}

/* ============================= ORDER TRACKING ============================= */
const TRACKING_LABELS = { processing: 'Processing', shipped: 'Shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' };
function trackingProgressHtml(status) {
  const stages = ['processing', 'shipped', 'out_for_delivery', 'delivered'];
  if (status === 'cancelled') {
    return `<div style="color:var(--red);font-size:12.5px;font-weight:700;">Order cancelled</div>`;
  }
  const idx = stages.indexOf(status);
  return `
    <div style="display:flex;align-items:center;margin-top:8px;">
      ${stages.map((s, i) => `
        <div style="flex:1;display:flex;align-items:center;">
          <div style="width:20px;height:20px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:10px;color:#fff;background:${i <= idx ? 'var(--teal)' : 'var(--line)'};">${i <= idx ? '✓' : ''}</div>
          ${i < stages.length - 1 ? `<div style="flex:1;height:2px;background:${i < idx ? 'var(--teal)' : 'var(--line)'};"></div>` : ''}
        </div>`).join('')}
    </div>
    <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--ink-soft);margin-top:4px;">
      ${stages.map((s) => `<span style="flex:1;text-align:center;">${TRACKING_LABELS[s]}</span>`).join('')}
    </div>`;
}

init();
