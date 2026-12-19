(function () {
  'use strict';
  var api = String((window.GR_STORE || {}).api || '').replace(/\/+$/, '');
  var state = { gift: false, gifts: false, token: '', account: null, items: [], selected: null, open: false, category: 'all', key: '', busy: false, order: '', generation: 0, incomingSku: '' };
  var poll, attempt = 0, checking = false, orderVersion = 0, waitingSku = '', cancelled = false;
  function clearOrder() {
    clearTimeout(poll); attempt = 0; checking = false; orderVersion++; waitingSku = ''; cancelled = false;
    state.order = ''; $('order-box').hidden = true; $('check-order').disabled = false;
    $('check-order').hidden = false; text('order-product', ''); text('order-message', '');
    $('confirm-player').checked = false;
  }
  var categories = { all: 'ALL', cosmetics: 'COSMETICS', menus: 'MENUS', powers: 'POWERS', time: 'MOD TIME', plus: 'GALAXY+' };
  function $(id) { return document.getElementById(id); }
  function text(id, value) { $(id).textContent = value || ''; }
  function remember() {
    try { sessionStorage.setItem('gr-shop', JSON.stringify({ gift: state.gift, token: state.token, order: state.order, key: state.key, sku: state.selected && state.selected.sku })); } catch (err) {}
  }
  async function call(path, body) {
    var requestGeneration = state.generation;
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 25000);
    try {
      var response = await fetch(api + '/v1/shop/' + path, { method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: controller.signal });
      var data = await response.json();
      if (!response.ok || !data || data.ok === false) {
        if (response.status === 401 && requestGeneration === state.generation && body && body.token === state.token) { state.token = ''; state.account = null; remember(); render(); account(); }
        throw Object.assign(new Error(data && typeof data.error === 'string' && data.error.length < 180 ? data.error : 'The shop could not finish that request. Try again.'), { status: response.status });
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError' || err instanceof TypeError) throw new Error('The shop could not be reached. Try again in a minute.');
      throw err;
    } finally { clearTimeout(timer); }
  }
  function storeCredit() {
    var value = state.account && state.account.storeCredit;
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  }
  function memberPrice(item) {
    var offer = state.account && state.account.prices && state.account.prices[item.sku];
    return Number.isSafeInteger(offer) && offer > 0 && offer < item.amount ? offer : item.amount;
  }
  function amount(item) {
    var total = memberPrice(item);
    var credit = storeCredit();
    return item.available !== false && total >= credit + 100 ? total - credit : total;
  }
  function displayPrice(item) {
    return amount(item) < item.amount ? '$' + (amount(item) / 100).toFixed(2) + (memberPrice(item) < item.amount ? ' with Galaxy+' : '') : item.price;
  }
  function setMode(gift) {
    if (state.busy || checking || !state.gifts || state.gift === gift || waitingSku) return;
    state.generation++;
    state.gift = gift;
    state.key = ''; state.account = null; state.token = '';
    $('player-id').value = ''; $('request-button').disabled = false;
    clearOrder(); text('account-message', ''); text('checkout-message', '');
    remember(); render(); account(); $('player-id').focus();
  }
  $('self').addEventListener('click', function () { setMode(false); });
  $('friend').addEventListener('click', function () { setMode(true); });
  function account() {
    $('send-mode').hidden = !state.gifts;
    $('self').setAttribute('aria-pressed', String(!state.gift));
    $('friend').setAttribute('aria-pressed', String(state.gift));
    $('self').disabled = $('friend').disabled = Boolean(state.busy || checking || waitingSku);
    $('gift-info').hidden = !state.gift;
    text('account-title', state.gift ? 'CHOOSE A FRIEND' : 'CHOOSE A PLAYER');
    $('player-id').placeholder = state.gift ? "Friend's player ID" : 'Your in-game player ID';
    if (state.selected) text('selected-price', displayPrice(state.selected));
    var membership = state.selected && state.selected.tag === 'plus';
    var permanent = state.selected && ['gr_buyer_nametags','gr_buyer_entrances'].includes(state.selected.sku);
    $('terms-note').hidden = !(membership || permanent || state.gift);
    text('terms-note', membership ? 'Prepaid access starts at delivery or after the current term. No automatic renewal. Earned charms stay unlocked. Auto wears the monthly pick while your membership is active. Voice is sold separately.' : permanent ? 'Permanent access. Galaxy+ already includes this feature while active.' : 'Gifts are delivered to the confirmed player. View them under Extras, then Studio in build 70 or later.');
    $('savings').hidden = !(state.selected && memberPrice(state.selected) < state.selected.amount);
    text('savings', 'This player gets 10% off with Galaxy+.');
    var credit = storeCredit();
    var reserved = state.account && state.account.creditPending;
    var tooSmall = credit && state.selected && memberPrice(state.selected) < credit + 100;
    var label = '$' + (credit / 100).toFixed(2);
    $('store-credit').hidden = !credit;
    text('store-credit', reserved ? 'Your ' + label + ' credit is reserved. Return to the original checkout or wait for it to expire.' :
      tooSmall ? 'To use your ' + label + ' credit, choose an item priced at least $' + ((credit + 100) / 100).toFixed(2) + '.' :
      credit ? label + ' credit applies once to this player’s next purchase.' : '');
    $('linked').hidden = !state.account;
    $('link-step').hidden = Boolean(state.account);
    text('account-name', state.account && state.account.name);
    text('account-id', state.account && state.account.playfabId);
    var ready = state.open && state.account && state.selected && !tooSmall && state.selected.available !== false;
    var delayed = ready && waitingSku === state.selected.sku;
    $('confirm-row').hidden = !ready || delayed;
    text('confirm-text', ready ? (state.gift ? 'Gift ' : 'Send ') + state.selected.title + ' to ' + state.account.name + ' (' + state.account.playfabId + ').' : '');
    $('checkout').disabled = !ready || delayed || !$('confirm-player').checked || state.busy || checking;
    text('checkout', !state.open ? 'CHECKOUT CLOSED' : tooSmall ? 'CHOOSE ANOTHER ITEM' : delayed ? 'CHECK ORDER ABOVE' : 'CONTINUE TO STRIPE');
    $('logout').disabled = state.busy;
  }
  var previews = {
    gr_buyer_voice: ['voice', 'Microphone and waveform', 'Permanent voice presets and pitch controls'],
    gr_buyer_nametags: ['nametags', 'Animated name card', 'Permanent name effects'],
    gr_buyer_entrances: ['entrances', 'Orbit portal', 'Permanent lobby effects'],
    gr_buyer_studio: ['studio', 'Studio collection', 'All three permanent upgrades'],
    gr_buyer_plus_1: ['plus', 'Galaxy+ star', 'One prepaid month. No auto renewal.'],
    gr_buyer_plus_3: ['plus', 'Galaxy+ star', 'Three prepaid months. No auto renewal.'],
    gr_buyer_plus_12: ['plus', 'Galaxy+ star', 'Twelve prepaid months. No auto renewal.'],
    gr_buyer_soundboard: ['soundboard', 'Soundboard panel', 'First page of sounds'],
    gr_buyer_cosmetics: ['cosmetics', 'A sample of the included cosmetics', 'Collection samples'],
    gr_buyer_badge_stick: ['badge_stick', 'Admin badge and mod stick', 'Cosmetics only. No staff permissions.'],
    gr_buyer_badge: ['badge', 'Admin badge', 'Cosmetic only. No staff permissions.'],
    gr_buyer_stick: ['stick', 'Mod stick', 'Cosmetic only. No moderation powers.'],
    gr_buyer_custom_menu: ['custom_menu', 'Four custom quick slots', 'Example quick slots'],
    gr_buyer_donator: ['donator', 'Donator Menu controls', 'Included mod controls'],
    gr_buyer_mod_checker: ['mod_checker', 'Mod Checker room list', 'Example players'],
    gr_buyer_view_hz: ['view_hz', 'View Hz player label', 'Example player statistics'],
    gr_buyer_thor: ['thor', 'Thor hammer', 'In-game hammer'],
    gr_buyer_captain: ['captain', 'Captain America shield', 'In-game shield'],
    gr_buyer_mod_hour: ['mod_hour', 'One hour of online mod time', 'Timed access, no physical item']
  };
  function preview(item, detailed) {
    if (!item || !Object.prototype.hasOwnProperty.call(previews, item.sku)) return null;
    var data = previews[item.sku], img = document.createElement('img');
    var panel = detailed && ['soundboard', 'custom_menu', 'donator', 'mod_checker', 'view_hz'].indexOf(data[0]) >= 0;
    img.src = ['plus','studio','nametags','voice','entrances'].includes(data[0]) ? 'previews/' + data[0] + '.svg' : 'previews/' + data[0] + (panel ? '-panel' : '') + '.webp';
    img.alt = detailed ? data[1] : '';
    img.decoding = 'async';
    img.addEventListener('error', function () { img.hidden = true; });
    return img;
  }
  function showPick(item) {
    var box = $('selected-preview'), image = preview(item, true);
    box.replaceChildren();
    box.hidden = !image;
    if (!image) return;
    var caption = document.createElement('figcaption');
    caption.textContent = previews[item.sku][2];
    box.append(image, caption);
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
      var image = preview(item, false); if (image) art.appendChild(image);
      var kind = document.createElement('span'); kind.className = 'kind'; kind.textContent = categories[item.tag] || 'EXTRA';
      var title = document.createElement('span'); title.className = 'product-title'; title.textContent = item.title;
      var description = document.createElement('span'); description.className = 'blurb'; description.textContent = item.sku === 'gr_buyer_soundboard' && item.blurb.startsWith('Play 11 sounds') ? '11 sounds now. 100+ sounds in the next update, including arcade effects, boings and thunder. Nearby players can hear them.' : item.blurb;
      var price = document.createElement('span'); price.className = 'price'; price.textContent = displayPrice(item);
      card.append(art, kind, title, description, price);
      if (item.available === false) { var coming = document.createElement('span'); coming.className = 'coming-soon'; coming.textContent = 'COMING SOON'; card.appendChild(coming); }
      card.addEventListener('click', function () {
        if (state.busy) return;
        if (!state.selected || state.selected.sku !== item.sku) { state.key = ''; $('confirm-player').checked = false; }
        state.selected = item; showPick(item); text('selected-title', item.title); text('selected-price', item.price); text('checkout-message', item.available === false ? item.message : !state.open ? 'Preview only. Checkout is closed.' : state.account ? '' : 'Select your player ID to buy this item.');
        remember(); account();
        Array.from(root.children).forEach(function (node) { node.setAttribute('aria-pressed', String(node === card)); });
        if (window.matchMedia('(max-width:850px)').matches) $('account-title').parentElement.scrollIntoView({ block: 'start' });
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
    showPick(state.selected);
    text('selected-title', state.selected ? state.selected.title : 'Choose an item from the shop.');
    text('selected-price', state.selected ? state.selected.price : '');
    text('checkout-message', state.selected && state.selected.available === false ? state.selected.message : '');
  }
  function acceptHandoff() {
    var incoming = new URLSearchParams(location.hash.slice(1));
    if (!incoming.has('id') && !incoming.has('sku')) return false;
    state.incomingSku = incoming.get('sku') || '';
    state.gift = false; state.generation++; state.key = ''; state.busy = false; clearOrder();
    if (incoming.has('id')) {
      var id = (incoming.get('id') || '').trim().toUpperCase();
      state.token = ''; state.account = null; state.order = '';
      $('player-id').value = /^[0-9A-FO]{8,20}$/.test(id) ? id : '';
      $('request-button').disabled = false; $('order-box').hidden = true;
      text('account-message', 'Check this player ID before buying.');
    }
    pickOffer(state.incomingSku);
    history.replaceState(null, '', location.pathname + location.search);
    remember(); account(); render();
    return true;
  }
  window.addEventListener('hashchange', acceptHandoff);
  async function checkOrder() {
    if (!state.order || checking) return;
    clearTimeout(poll);
    $('order-box').hidden = false; text('order-id', state.order);
    if (!state.account) { text('order-message', 'Open this order in the original checkout tab or contact support with the order ID.'); $('check-order').hidden = true; return; }
    checking = true; account();
    var order = state.order, version = orderVersion;
    function current() { return version === orderVersion && state.order === order && generation === state.generation; }
    function follow() {
      if (attempt >= 20 || document.hidden) return;
      poll = setTimeout(checkOrder, Math.min(15000, 3500 + attempt++ * 1500));
    }
    $('check-order').disabled = true;
    var generation = state.generation;
    try {
      var data = await call('order', { token: state.token, orderId: state.order });
      if (!current()) return;
      if (data.orderId !== order || typeof data.sku !== 'string') throw new Error('Order details could not be confirmed.');
      var pending = ['pending', 'paid', 'creating', 'refunding'].includes(data.status);
      if (data.creditCents && state.account.creditPending && !['pending', 'creating'].includes(data.status)) {
        var updated = await call('account', { token: state.token });
        if (!current()) return;
        state.account = updated.account;
        $('confirm-player').checked = false;
      }
      $('order-box').dataset.state = data.status;
      text('order-product', data.title + ' • ' + data.price + ' USD • ' + state.account.playfabId);
      text('order-message', cancelled && data.status === 'pending' ? 'You left checkout. If you did not pay, you can return to Stripe to finish.' : data.status === 'paid' ? 'Payment received. Delivering your item now. Please do not buy it again.' : data.message);
      waitingSku = pending && !(cancelled && data.status === 'pending') || data.status === 'review' ? data.sku : '';
      $('check-order').hidden = !pending;
      if (!pending && state.selected && state.selected.sku === data.sku) {
        state.key = ''; $('confirm-player').checked = false; remember();
      }
      if (pending && waitingSku) follow();
    } catch (err) {
      if (!current()) return;
      text('order-message', err.status === 401 || err.status === 404 ? 'Use the original checkout tab or contact support with this order ID.' : 'Unable to verify delivery. Check again before buying.');
      if (!err.status || err.status >= 500) follow();
    } finally {
      if (current()) { checking = false; $('check-order').disabled = false; account(); }
    }
  }
  $('confirm-player').addEventListener('change', account);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) clearTimeout(poll);
    else if (state.order && state.account && waitingSku && attempt < 20) checkOrder();
  });
  $('request-form').addEventListener('submit', async function (event) {
    event.preventDefault(); if (state.busy || $('request-button').disabled) return; $('request-button').disabled = true;
    var generation = state.generation;
    try {
      var data = await call('recipient', { id: $('player-id').value });
      if (generation !== state.generation) return;
      clearOrder(); state.token = data.token; state.account = data.account; state.key = ''; state.order = ''; remember(); render(); account();
      text('account-message', (data.correctedZero ? 'Changed O to 0 (zero). ' : '') + 'Player ID linked for one hour. Check the name and ID above before buying.');
    } catch (err) { if (generation === state.generation) text('account-message', err.message); }
    finally { if (generation === state.generation) $('request-button').disabled = false; }
  });
  $('logout').addEventListener('click', async function () {
    var generation = state.generation;
    if (state.busy) return;
    state.generation++; generation = state.generation; clearOrder(); state.busy = true; account();
    try { await call('logout', { token: state.token }); } catch (err) { if (generation === state.generation) { state.busy = false; account(); text('account-message', err.message); } return; }
    if (generation !== state.generation) return;
    state.busy = false; state.token = ''; state.account = null; state.key = ''; remember(); render(); account(); text('account-message', 'This browser is unlinked.');
  });
  $('checkout').addEventListener('click', async function () {
    if ($('checkout').disabled || !$('confirm-player').checked || state.busy || !state.account || !state.selected || state.selected.available === false || !state.open) return;
    state.busy = true; account(); text('checkout-message', 'Opening secure checkout...');
    var generation = state.generation;
    if (!state.key) state.key = crypto.randomUUID();
    remember();
    try {
      var data = await call('checkout', { token: state.token, sku: state.selected.sku, key: state.key, gift: state.gift, expectedAmount: amount(state.selected) });
      if (generation !== state.generation) return;
      if (!/^GR[0-9A-F]{20}$/.test(data.orderId)) throw new Error('Unable to confirm the order ID.');
      clearOrder(); state.order = data.orderId; remember();
      if (data.url && new URL(data.url).origin === 'https://checkout.stripe.com' && !new URL(data.url).username && !new URL(data.url).password) { window.location.assign(data.url); return; }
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
    cancelled = !handed && !!state.order && params.get('cancelled') === state.order;
    if (state.order && !cancelled && saved && state.order === saved.order) waitingSku = saved.sku || '';
    history.replaceState(null, '', location.pathname);
    try {
      var data = await call('status?catalog=2'); state.gifts = data.gifts === true; state.gift = Boolean(state.gifts && saved && saved.gift); state.open = data.open === true && data.mode === 'live'; state.items = (Array.isArray(data.items) ? data.items : []).concat(Array.isArray(data.upcoming) ? data.upcoming : []);
      text('shop-status', data.mode === 'test' ? 'TEST SHOP: no real payments. Test purchases are limited to staff accounts.' : data.message || 'Select your player ID, choose an item, then pay securely with Stripe.');
      if (!state.open && data.mode === 'live') text('shop-status', 'Browse the collection. Checkout is closed while we verify in-game delivery.');
      filters(); render();
      var pickSku = state.incomingSku || state.generation === 0 && saved && saved.sku;
      if (pickSku) { pickOffer(pickSku); render(); }
      if (state.token) { var requestedToken = state.token, generation = state.generation; var linked = await call('account', { token: requestedToken }); if (generation === state.generation && requestedToken === state.token) state.account = linked.account; }
      render(); account(); await checkOrder();
    } catch (err) { text('shop-status', err.message); account(); if (state.order) await checkOrder(); }
  })();
})();
