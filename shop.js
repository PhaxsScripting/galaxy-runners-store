(function () {
  'use strict';
  var api = String((window.GR_STORE || {}).api || '').replace(/\/+$/, '');
  var state = { token: '', account: null, items: [], selected: null, open: false, category: 'all', key: '', busy: false, order: '', generation: 0, incomingSku: '' };
  var categories = { all: 'ALL', cosmetics: 'COSMETICS', menus: 'MENUS', powers: 'POWERS', time: 'MOD TIME' };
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
    $('checkout').disabled = !state.open || !state.account || !state.selected || state.selected.available === false || state.busy;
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
      if (item.available === false) { var coming = document.createElement('span'); coming.className = 'coming-soon'; coming.textContent = 'COMING SOON'; card.appendChild(coming); }
      card.addEventListener('click', function () {
        if (state.busy) return;
        if (!state.selected || state.selected.sku !== item.sku) state.key = '';
        state.selected = item; text('selected-title', item.title); text('selected-price', item.price); text('checkout-message', item.available === false ? item.message : state.account ? '' : 'Select your player ID to buy this item.');
        remember(); account(); render();
      });
      root.appendChild(card);
    });
  }
  function filters() {
    if (!state.items.length) return;
    Object.keys(categories).forEach(function (key) {
      if (key !== 'all' && !state.items.some(function (i) { return i.tag === key; })) return;
      var button = document.createElement('button'); button.type = 'button'; button.className = 'filter'; button.textContent = categories[key]; button.setAttribute('aria-pressed', String(key === state.category));
      button.addEventListener('click', function () { state.category = key; Array.from($('filters').children).forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); }); render(); });
      $('filters').appendChild(button);
    });
  }
  function pickOffer(sku) {
    state.selected = state.items.find(function (item) { return item.sku === sku; }) || null;
    text('selected-title', state.selected ? state.selected.title : 'Choose an item from the shop.');
    text('selected-price', state.selected ? state.selected.price : '');
    text('checkout-message', state.selected && state.selected.available === false ? state.selected.message : '');
  }
  function acceptHandoff() {
    var incoming = new URLSearchParams(location.hash.slice(1));
    if (!incoming.has('id') && !incoming.has('sku')) return false;
    state.incomingSku = incoming.get('sku') || '';
    state.generation++; state.key = ''; state.busy = false;
    if (incoming.has('id')) {
      var id = (incoming.get('id') || '').trim().toUpperCase();
      state.token = ''; state.account = null; state.order = '';
      $('player-id').value = /^[0-9A-FO]{8,20}$/.test(id) ? id : '';
      $('request-button').disabled = false; $('order-box').hidden = true;
      text('account-message', 'Check this player ID, then link it before buying.');
    }
    pickOffer(state.incomingSku);
    history.replaceState(null, '', location.pathname + location.search);
    remember(); account(); render();
    return true;
  }
  window.addEventListener('hashchange', acceptHandoff);
  async function checkOrder() {
    if (!state.order) return;
    $('order-box').hidden = false; text('order-id', state.order);
    if (!state.account) { text('order-message', 'Select your player ID to check this order.'); return; }
    $('check-order').disabled = true;
    var generation = state.generation;
    try {
      var data = await call('order', { token: state.token, orderId: state.order });
      if (generation !== state.generation) return;
      text('order-message', data.message);
      $('check-order').hidden = ['granted', 'tested', 'review', 'expired', 'refunded'].indexOf(data.status) >= 0;
      if (data.status === 'granted' || data.status === 'expired') { state.key = ''; remember(); }
    } catch (err) { if (generation === state.generation) text('order-message', err.message); }
    finally { if (generation === state.generation) $('check-order').disabled = false; }
  }
  $('request-form').addEventListener('submit', async function (event) {
    event.preventDefault(); $('request-button').disabled = true;
    var generation = state.generation;
    try {
      var data = await call('recipient', { id: $('player-id').value });
      if (generation !== state.generation) return;
      state.token = data.token; state.account = data.account; state.key = ''; state.order = ''; remember(); account();
      text('account-message', (data.correctedZero ? 'Changed O to 0 (zero). ' : '') + 'Player ID linked for one hour. Check the name and ID above before buying.');
    } catch (err) { if (generation === state.generation) text('account-message', err.message); }
    finally { if (generation === state.generation) $('request-button').disabled = false; }
  });
  $('logout').addEventListener('click', async function () {
    var generation = state.generation;
    try { await call('logout', { token: state.token }); } catch (err) { if (generation === state.generation) text('account-message', err.message); return; }
    if (generation !== state.generation) return;
    state.token = ''; state.account = null; state.key = ''; remember(); account(); text('account-message', 'This browser is unlinked.');
  });
  $('checkout').addEventListener('click', async function () {
    if (state.busy || !state.account || !state.selected || state.selected.available === false || !state.open) return;
    state.busy = true; account(); text('checkout-message', 'Opening secure checkout...');
    var generation = state.generation;
    if (!state.key) state.key = crypto.randomUUID();
    remember();
    try {
      var data = await call('checkout', { token: state.token, sku: state.selected.sku, key: state.key });
      if (generation !== state.generation) return;
      state.order = data.orderId || state.order; remember();
      if (data.url && new URL(data.url).origin === 'https://checkout.stripe.com') { window.location.assign(data.url); return; }
      await checkOrder(); text('checkout-message', data.message || 'Check your order above.');
    } catch (err) { if (generation === state.generation) text('checkout-message', err.message); }
    finally { if (generation === state.generation) { state.busy = false; account(); } }
  });
  $('check-order').addEventListener('click', checkOrder);
  (async function () {
    var saved;
    try { saved = JSON.parse(sessionStorage.getItem('gr-shop') || 'null'); } catch (err) {}
    if (saved) { state.token = typeof saved.token === 'string' ? saved.token : ''; state.order = saved.order || ''; state.key = saved.key || ''; }
    var params = new URLSearchParams(location.search);
    var handed = acceptHandoff();
    if (handed) saved = null;
    if (!handed && /^GR[0-9A-F]{20}$/.test(params.get('order') || params.get('cancelled') || '')) state.order = params.get('order') || params.get('cancelled');
    history.replaceState(null, '', location.pathname);
    try {
      var data = await call('status'); state.open = data.open === true; state.items = (Array.isArray(data.items) ? data.items : []).concat(Array.isArray(data.upcoming) ? data.upcoming : []);
      text('shop-status', data.mode === 'test' ? 'TEST SHOP: no real payments. Test purchases are limited to staff accounts.' : data.message || 'Select your player ID, choose an item, then pay securely with Stripe.');
      if (!state.open) text('shop-status', data.message || 'Checkout is not open yet. You can browse the shop.');
      filters(); render();
      var pickSku = state.incomingSku || state.generation === 0 && saved && saved.sku;
      if (pickSku) { pickOffer(pickSku); render(); }
      if (state.token) { var requestedToken = state.token, generation = state.generation; var linked = await call('account', { token: requestedToken }); if (generation === state.generation && requestedToken === state.token) state.account = linked.account; }
      account(); await checkOrder();
    } catch (err) { text('shop-status', err.message); account(); }
  })();
})();
