(function () {
  'use strict';
  var api = String((window.GR_STORE || {}).api || '').replace(/\/+$/, '');
  var state = { token: '', account: null, items: [], selected: null, open: false, category: 'all', key: '', busy: false, order: '' };
  var categories = { all: 'ALL', rocks: 'SHINY ROCKS', pack: 'PACKS', cosmetics: 'COSMETICS', pass: 'PASS', vip: 'VIP' };
  function $(id) { return document.getElementById(id); }
  function text(id, value) { $(id).textContent = value || ''; }
  function remember() {
    try { sessionStorage.setItem('gr-shop', JSON.stringify({ token: state.token, order: state.order, key: state.key, sku: state.selected && state.selected.sku })); } catch (err) {}
  }
  async function call(path, body) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 25000);
    try {
      var response = await fetch(api + '/v1/shop/' + path, { method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: controller.signal });
      var data = await response.json();
      if (!response.ok || !data || data.ok === false) {
        if (response.status === 401) { state.token = ''; state.account = null; remember(); account(); }
        throw new Error(data && typeof data.error === 'string' && data.error.length < 180 ? data.error : 'The shop could not finish that request. Try again.');
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError' || err instanceof TypeError) throw new Error('The shop could not be reached. Try again in a minute.');
      throw err;
    } finally { clearTimeout(timer); }
  }
  function account() {
    $('linked').hidden = !state.account;
    $('link-step').hidden = Boolean(state.account);
    text('account-name', state.account && state.account.name);
    text('account-id', state.account && state.account.playfabId);
    $('checkout').disabled = !state.open || !state.account || !state.selected || state.busy;
  }
  function render() {
    var root = $('items');
    root.replaceChildren();
    var items = state.items.filter(function (i) { return state.category === 'all' || i.tag === state.category; });
    $('empty').hidden = items.length !== 0;
    items.forEach(function (item) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      card.setAttribute('aria-pressed', String(Boolean(state.selected && state.selected.sku === item.sku)));
      var art = document.createElement('span'); art.className = 'product-art ' + item.tag; art.setAttribute('aria-hidden', 'true');
      var gem = document.createElement('span'); gem.className = 'product-gem'; art.appendChild(gem);
      var kind = document.createElement('span'); kind.className = 'kind'; kind.textContent = categories[item.tag] || 'EXTRA';
      var title = document.createElement('span'); title.className = 'product-title'; title.textContent = item.title;
      var description = document.createElement('span'); description.className = 'blurb'; description.textContent = item.blurb;
      var price = document.createElement('span'); price.className = 'price'; price.textContent = item.price;
      card.append(art, kind, title, description, price);
      card.addEventListener('click', function () {
        if (state.busy) return;
        if (!state.selected || state.selected.sku !== item.sku) state.key = '';
        state.selected = item; text('selected-title', item.title); text('selected-price', item.price); text('checkout-message', state.account ? '' : 'Link your game account to buy this item.');
        remember(); account(); render();
      });
      root.appendChild(card);
    });
  }
  function filters() {
    Object.keys(categories).forEach(function (key) {
      if (key !== 'all' && !state.items.some(function (i) { return i.tag === key; })) return;
      var button = document.createElement('button'); button.type = 'button'; button.className = 'filter'; button.textContent = categories[key]; button.setAttribute('aria-pressed', String(key === state.category));
      button.addEventListener('click', function () { state.category = key; Array.from($('filters').children).forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); }); render(); });
      $('filters').appendChild(button);
    });
  }
  async function checkOrder() {
    if (!state.order) return;
    $('order-box').hidden = false; text('order-id', state.order);
    if (!state.account) { text('order-message', 'Link your game account to check this order.'); return; }
    $('check-order').disabled = true;
    try {
      var data = await call('order', { token: state.token, orderId: state.order });
      text('order-message', data.message);
      $('check-order').hidden = ['granted', 'review', 'expired'].indexOf(data.status) >= 0;
      if (data.status === 'granted' || data.status === 'expired') { state.key = ''; remember(); }
    } catch (err) { text('order-message', err.message); }
    finally { $('check-order').disabled = false; }
  }
  $('request-form').addEventListener('submit', async function (event) {
    event.preventDefault(); $('request-button').disabled = true;
    try {
      var data = await call('link/request', { id: $('player-id').value.trim().toUpperCase() });
      text('account-message', data.message); $('link-code').focus();
    } catch (err) { text('account-message', err.message); }
    finally { $('request-button').disabled = false; }
  });
  $('link-form').addEventListener('submit', async function (event) {
    event.preventDefault(); $('link-button').disabled = true; text('account-message', 'Checking your code...');
    try {
      var data = await call('link', { code: $('link-code').value }); state.token = data.token; state.account = data.account; $('link-code').value = ''; remember(); account(); text('account-message', 'Your game account is linked to this browser for one hour.'); await checkOrder();
    } catch (err) { text('account-message', err.message); }
    finally { $('link-button').disabled = false; }
  });
  $('logout').addEventListener('click', async function () {
    try { await call('logout', { token: state.token }); } catch (err) { text('account-message', err.message); return; }
    state.token = ''; state.account = null; state.key = ''; remember(); account(); text('account-message', 'This browser is unlinked.');
  });
  $('checkout').addEventListener('click', async function () {
    if (state.busy || !state.account || !state.selected || !state.open) return;
    state.busy = true; account(); text('checkout-message', 'Opening secure checkout...');
    if (!state.key) state.key = crypto.randomUUID();
    remember();
    try {
      var data = await call('checkout', { token: state.token, sku: state.selected.sku, key: state.key });
      state.order = data.orderId || state.order; remember();
      if (data.url && new URL(data.url).origin === 'https://checkout.stripe.com') { window.location.assign(data.url); return; }
      await checkOrder(); text('checkout-message', data.message || 'Check your order above.');
    } catch (err) { text('checkout-message', err.message); }
    finally { state.busy = false; account(); }
  });
  $('check-order').addEventListener('click', checkOrder);
  (async function () {
    var saved;
    try { saved = JSON.parse(sessionStorage.getItem('gr-shop') || 'null'); } catch (err) {}
    if (saved) { state.token = typeof saved.token === 'string' ? saved.token : ''; state.order = saved.order || ''; state.key = saved.key || ''; }
    var params = new URLSearchParams(location.search);
    if (/^GR[0-9A-F]{20}$/.test(params.get('order') || params.get('cancelled') || '')) state.order = params.get('order') || params.get('cancelled');
    history.replaceState(null, '', location.pathname);
    try {
      var data = await call('status'); state.open = data.open === true; state.items = Array.isArray(data.items) ? data.items : [];
      text('shop-status', data.mode === 'test' ? 'TEST SHOP: no real payments. Test purchases are limited to staff accounts.' : data.message || 'Link your game account, choose an item, then pay securely with Stripe.');
      if (!state.open) text('shop-status', data.message || 'Checkout is not open yet. You can browse the shop.');
      filters(); render();
      if (saved && saved.sku) { state.selected = state.items.find(function (i) { return i.sku === saved.sku; }) || null; if (state.selected) { text('selected-title', state.selected.title); text('selected-price', state.selected.price); render(); } }
      if (state.token) { var linked = await call('account', { token: state.token }); state.account = linked.account; }
      account(); await checkOrder();
    } catch (err) { text('shop-status', err.message); account(); }
  })();
})();
