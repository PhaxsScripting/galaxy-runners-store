(function () {
  'use strict';

  var cfg = window.GR_STORE || {};
  var api = String(cfg.api || '').replace(/\/+$/, '');
  var ID_RE = /^[0-9A-F]{8,20}$/;
  var SAVE_KEY = 'gr-store-checkout';
  var SAVE_MS = 30 * 60 * 1000;
  var GENERIC = 'Something went wrong. Try again in a bit';
  var OFFLINE = 'We couldn\'t reach the store. Check your connection and try again';
  var KIND = { rocks: 'SHINY ROCKS', pack: 'PACK', cosmetics: 'BUNDLE', pass: 'GALAXY PASS', vip: 'VIP' };
  var TITLES = { granted: 'THANK YOU', pending: 'STILL PROCESSING', paid: 'ALMOST THERE', failed: 'PAYMENT DIDN\'T GO THROUGH', review: 'WE\'RE CHECKING IT', refunded: 'REFUNDED', error: 'THAT DIDN\'T WORK' };

  var state = { id: '', name: '', confirmed: false, items: [], item: null, env: 'sandbox', payments: null, cashApp: null, gen: 0, last: null, square: null, hashId: '' };

  function $(id) { return document.getElementById(id); }

  function show(el, on) { el.hidden = !on; }

  function say(el, text, tone) {
    el.textContent = text || '';
    el.className = 'msg' + (tone ? ' ' + tone : '');
  }

  function readable(status, error) {
    if (status === 0) return OFFLINE;
    if (status === 429 && !/^[A-Z]/.test(error || '')) return 'Too many tries. Wait a minute and try again';
    if (error && /^[A-Z]/.test(error) && error.length < 200) return error;
    return GENERIC;
  }

  function call(method, path, body) {
    var opts = { method: method, cache: 'no-store', credentials: 'omit' };
    if (body) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(body);
    }
    return fetch(api + path, opts).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (json) {
        if (!res.ok || !json || json.ok === false) return { ok: false, status: res.status, error: readable(res.status, json && json.error) };
        return { ok: true, status: res.status, data: json };
      });
    }, function () {
      return { ok: false, status: 0, error: OFFLINE };
    });
  }

  function cleanId(value) {
    return String(value || '').replace(/[\s-]/g, '').toUpperCase();
  }

  function newKey() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  function save() {
    try {
      if (state.confirmed && state.item) sessionStorage.setItem(SAVE_KEY, JSON.stringify({ id: state.id, name: state.name, sku: state.item.sku, at: Date.now() }));
    } catch (err) {}
  }

  function forget() {
    try { sessionStorage.removeItem(SAVE_KEY); } catch (err) {}
  }

  function saved() {
    try {
      var raw = sessionStorage.getItem(SAVE_KEY);
      var s = raw ? JSON.parse(raw) : null;
      if (s && ID_RE.test(s.id) && typeof s.sku === 'string' && Date.now() - Number(s.at) < SAVE_MS) return s;
    } catch (err) {}
    return null;
  }

  function readHash() {
    var hash = String(window.location.hash || '').replace(/^#/, '');
    if (!hash) return;
    var id = '';
    hash.split('&').forEach(function (part) {
      var bits = part.split('=');
      if (bits[0] === 'id' && bits.length === 2) {
        try { id = cleanId(decodeURIComponent(bits[1])); } catch (err) { id = ''; }
      }
    });
    if (ID_RE.test(id)) state.hashId = id;
    if (window.history && typeof window.history.replaceState === 'function') window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function closed(text) {
    show($('loading'), false);
    show($('steps'), false);
    show($('closed'), true);
    if (text && text !== 'The store is closed right now') $('closed-text').textContent = text;
  }

  var ICONS = {
    gem: '<path d="M14 0 L28 10 L14 34 L0 10 Z" fill="url(#gem-a)"/><path d="M14 0 L20 10 L14 34 L8 10 Z" fill="url(#gem-b)" opacity=".7"/><path d="M0 10 H28" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/>',
    pack: '<rect x="8" y="34" width="64" height="40" rx="6" fill="url(#gold-a)"/><rect x="4" y="22" width="72" height="16" rx="5" fill="#ffe7a3"/><rect x="35" y="22" width="10" height="52" fill="#ff4d5e"/><path d="M40 22 C28 4 14 10 22 20 C26 24 34 22 40 22 Z M40 22 C52 4 66 10 58 20 C54 24 46 22 40 22 Z" fill="#ff4d5e"/>',
    cosmetics: '<path d="M26 8 L40 16 L54 8 L76 22 L66 38 L58 33 L58 76 L22 76 L22 33 L14 38 L4 22 Z" fill="url(#pink-a)"/><path d="M30 46 l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1 Z" fill="#fff" opacity=".85"/>',
    pass: '<circle cx="40" cy="40" r="34" fill="url(#purple-a)"/><circle cx="40" cy="40" r="26" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/><path d="M40 18 l6.5 13.5 14.5 2 -10.5 10 2.5 14.5 -13 -7 -13 7 2.5 -14.5 -10.5 -10 14.5 -2 Z" fill="#fff"/>',
    vip: '<path d="M8 62 L4 22 L24 38 L40 12 L56 38 L76 22 L72 62 Z" fill="url(#gold-a)"/><rect x="8" y="62" width="64" height="12" rx="4" fill="#ff8a33"/><circle cx="40" cy="44" r="6" fill="#ff4d5e"/><circle cx="22" cy="50" r="4" fill="#43d6e8"/><circle cx="58" cy="50" r="4" fill="#5be58c"/>'
  };

  var GEM_SPOTS = [[[26, 4]], [[12, 6], [40, 2]], [[4, 10], [26, 0], [48, 10]], [[0, 12], [18, 0], [38, 4], [56, 14]], [[0, 14], [16, 2], [34, 0], [52, 6], [26, 18]]];

  function iconFor(item, index) {
    var svg;
    if (item.tag === 'rocks') {
      var spots = GEM_SPOTS[Math.min(index, GEM_SPOTS.length - 1)];
      svg = '<svg viewBox="-2 -2 90 56" aria-hidden="true">' + spots.map(function (p) { return '<g transform="translate(' + p[0] + ' ' + p[1] + ')">' + ICONS.gem + '</g>'; }).join('') + '</svg>';
    } else {
      svg = '<svg viewBox="0 0 80 80" aria-hidden="true">' + (ICONS[item.tag] || ICONS.pack) + '</svg>';
    }
    var box = document.createElement('div');
    box.className = 'icon';
    box.innerHTML = svg;
    return box;
  }

  function renderItems() {
    var list = $('items');
    list.textContent = '';
    var rocks = 0;
    state.items.forEach(function (item) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'card ' + (KIND[item.tag] ? item.tag : 'pack');
      card.setAttribute('aria-pressed', 'false');
      card.dataset.sku = item.sku;
      card.appendChild(iconFor(item, item.tag === 'rocks' ? rocks++ : 0));
      var kind = document.createElement('span');
      kind.className = 'kind';
      kind.textContent = KIND[item.tag] || 'ITEM';
      var name = document.createElement('span');
      name.className = 'name';
      name.textContent = item.title;
      var blurb = document.createElement('span');
      blurb.className = 'blurb';
      blurb.textContent = item.blurb;
      var price = document.createElement('span');
      price.className = 'price';
      price.textContent = item.price;
      card.appendChild(kind);
      card.appendChild(name);
      card.appendChild(blurb);
      card.appendChild(price);
      card.addEventListener('click', function () { pick(item.sku); });
      list.appendChild(card);
    });
  }

  function markPicked(sku) {
    Array.prototype.forEach.call(document.querySelectorAll('.card'), function (c) {
      c.setAttribute('aria-pressed', c.dataset.sku === sku ? 'true' : 'false');
    });
  }

  function lockFrom(step) {
    $('step-items').classList.toggle('locked', step <= 2);
    $('step-pay').classList.toggle('locked', step <= 3);
  }

  function find(id) {
    var msg = $('account-msg');
    var clean = cleanId(id);
    $('player-id').value = clean;
    if (!ID_RE.test(clean)) {
      say(msg, 'That ID doesn\'t look right. It\'s 8 to 20 letters and numbers', 'bad');
      return Promise.resolve(false);
    }
    var button = $('find');
    button.disabled = true;
    say(msg, 'Looking you up...');
    return call('POST', '/v1/webstore/lookup', { id: clean }).then(function (r) {
      button.disabled = false;
      if (!r.ok) {
        say(msg, r.error, 'bad');
        return false;
      }
      say(msg, '');
      state.id = clean;
      state.name = String(r.data.name || '');
      $('who-name').textContent = state.name;
      show($('who'), true);
      $('yes-me').focus();
      return true;
    });
  }

  function confirmMe() {
    state.confirmed = true;
    show($('who'), false);
    show($('find-form'), false);
    $('for-name').textContent = state.name;
    show($('buying-for'), true);
    lockFrom(3);
    $('step-items').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function resetAccount() {
    teardown();
    forget();
    state.confirmed = false;
    state.id = '';
    state.name = '';
    state.item = null;
    markPicked('');
    show($('who'), false);
    show($('buying-for'), false);
    show($('find-form'), true);
    show($('pay'), false);
    show($('result'), false);
    say($('items-msg'), '');
    lockFrom(2);
    $('player-id').focus();
  }

  function pick(sku, restoring) {
    if (!state.confirmed) return Promise.resolve(false);
    var item = state.items.filter(function (i) { return i.sku === sku; })[0];
    if (!item) return Promise.resolve(false);
    var msg = $('items-msg');
    say(msg, 'Checking...');
    markPicked(sku);
    return call('POST', '/v1/webstore/quote', { id: state.id, sku: sku }).then(function (r) {
      if (!r.ok) {
        say(msg, r.error, 'bad');
        markPicked(state.item ? state.item.sku : '');
        return false;
      }
      say(msg, '');
      state.item = { sku: item.sku, title: r.data.title || item.title, amount: r.data.amount, price: r.data.price };
      $('sum-item').textContent = state.item.title.toUpperCase();
      $('sum-for').textContent = state.name;
      $('sum-total').textContent = state.item.price;
      show($('result'), false);
      show($('pay'), true);
      lockFrom(4);
      save();
      if (!restoring) $('step-pay').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return setupPay();
    });
  }

  function loadSquare() {
    if (window.Square) return Promise.resolve(window.Square);
    if (state.square) return state.square;
    var src = state.env === 'production' ? 'https://web.squarecdn.com/v1/square.js' : 'https://sandbox.web.squarecdn.com/v1/square.js';
    state.square = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = function () { if (window.Square) resolve(window.Square); else reject(new Error('no sdk')); };
      s.onerror = function () { state.square = null; reject(new Error('sdk failed')); };
      document.head.appendChild(s);
    });
    return state.square;
  }

  function teardown() {
    state.gen += 1;
    var old = state.cashApp;
    state.cashApp = null;
    if (old && typeof old.destroy === 'function') {
      try { old.destroy(); } catch (err) {}
    }
    $('cash-app-pay').textContent = '';
  }

  function setupPay() {
    teardown();
    var gen = state.gen;
    var item = state.item;
    var box = $('cash-app-pay');
    var msg = $('pay-msg');
    say(msg, '');
    var wait = document.createElement('p');
    wait.className = 'waiting';
    wait.textContent = 'Loading Cash App Pay...';
    box.appendChild(wait);
    return loadSquare().then(function (Square) {
      if (gen !== state.gen) return null;
      if (!state.payments) state.payments = Square.payments(cfg.squareApplicationId, cfg.squareLocationId);
      var request = state.payments.paymentRequest({ countryCode: 'US', currencyCode: 'USD', total: { amount: (item.amount / 100).toFixed(2), label: 'Total' } });
      return state.payments.cashAppPay(request, { redirectURL: window.location.origin + window.location.pathname, referenceId: 'gr-' + item.sku });
    }).then(function (cashApp) {
      if (!cashApp) return false;
      if (gen !== state.gen) {
        if (typeof cashApp.destroy === 'function') cashApp.destroy();
        return false;
      }
      state.cashApp = cashApp;
      cashApp.addEventListener('ontokenization', onToken);
      box.textContent = '';
      return cashApp.attach('#cash-app-pay', { shape: 'semiround', width: 'full' }).then(function () { return true; });
    }).catch(function () {
      if (gen !== state.gen) return false;
      box.textContent = '';
      say(msg, 'Cash App Pay couldn\'t load. Refresh the page and try again', 'bad');
      return false;
    });
  }

  function onToken(event) {
    var detail = (event && event.detail) || {};
    var result = detail.tokenResult;
    if (detail.error || !result || result.status !== 'OK' || !result.token) {
      var cancelled = result && /cancel/i.test(String(result.status || ''));
      say($('pay-msg'), cancelled ? 'Payment cancelled. You weren\'t charged' : 'Cash App didn\'t finish the payment. You weren\'t charged. Try again', 'bad');
      return;
    }
    if (!state.item || !state.confirmed) return;
    state.last = { id: state.id, sku: state.item.sku, token: result.token, key: newKey() };
    submit();
  }

  function submit() {
    if (!state.last) return;
    var body = state.last;
    show($('pay'), false);
    showResult('pending', 'CHECKING YOUR PAYMENT', 'Hang on a sec, this only takes a moment.', '', null, false);
    call('POST', '/v1/webstore/checkout', body).then(function (r) {
      if (!r.ok) {
        if (r.status === 0 || r.status >= 500) {
          showResult('error', TITLES.error, r.error + '. If you paid, press check again so you don\'t pay twice.', '', { label: 'CHECK AGAIN', run: submit }, true);
        } else {
          forget();
          showResult('error', TITLES.error, r.error, '', { label: 'START OVER', run: startOver }, false);
        }
        return;
      }
      var d = r.data;
      var order = d.orderId ? 'Order ' + d.orderId : '';
      var status = TITLES[d.status] ? d.status : 'pending';
      if (status === 'granted') {
        forget();
        teardown();
        showResult('granted', TITLES.granted, d.message, order, { label: 'BUY SOMETHING ELSE', run: startOver }, false);
      } else if (status === 'pending' || status === 'paid') {
        showResult(status, TITLES[status], d.message, order, { label: status === 'paid' ? 'TRY AGAIN' : 'CHECK AGAIN', run: submit }, true);
      } else if (status === 'failed') {
        showResult('failed', TITLES.failed, d.message, order, { label: 'TRY AGAIN', run: retryPay }, true);
      } else {
        forget();
        teardown();
        showResult(status, TITLES[status], d.message, order, null, true);
      }
    });
  }

  function showResult(kind, title, text, order, action, back) {
    var box = $('result');
    box.className = 'result ' + kind;
    $('result-title').textContent = title;
    $('result-text').textContent = text || '';
    $('result-order').textContent = order || '';
    var button = $('result-action');
    if (action) {
      button.textContent = action.label;
      button.onclick = action.run;
      show(button, true);
    } else {
      button.onclick = null;
      show(button, false);
    }
    show($('result-back'), Boolean(back));
    show(box, true);
  }

  function retryPay() {
    state.last = null;
    show($('result'), false);
    show($('pay'), true);
    setupPay();
  }

  function startOver() {
    state.last = null;
    state.item = null;
    teardown();
    forget();
    markPicked('');
    show($('result'), false);
    show($('pay'), false);
    lockFrom(3);
    $('step-items').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function wire() {
    $('find-form').addEventListener('submit', function (e) {
      e.preventDefault();
      find($('player-id').value);
    });
    $('yes-me').addEventListener('click', confirmMe);
    $('not-me').addEventListener('click', resetAccount);
    $('change').addEventListener('click', resetAccount);
    $('result-back').addEventListener('click', startOver);
  }

  function restore() {
    var s = saved();
    if (s && state.items.some(function (i) { return i.sku === s.sku; })) {
      state.id = s.id;
      state.name = String(s.name || '');
      $('player-id').value = s.id;
      confirmMe();
      pick(s.sku, true);
      return;
    }
    forget();
    if (state.hashId) {
      $('player-id').value = state.hashId;
      find(state.hashId);
    }
  }

  function start() {
    readHash();
    wire();
    if (!api || !cfg.squareApplicationId || !cfg.squareLocationId || typeof fetch !== 'function') {
      closed();
      return;
    }
    call('GET', '/v1/webstore/status').then(function (r) {
      if (!r.ok || !r.data.open || !Array.isArray(r.data.items) || !r.data.items.length) {
        closed(r.ok ? r.data.message : '');
        return;
      }
      state.env = r.data.env === 'production' ? 'production' : 'sandbox';
      state.items = r.data.items;
      show($('test-mode'), state.env === 'sandbox');
      renderItems();
      show($('loading'), false);
      show($('steps'), true);
      lockFrom(2);
      loadSquare().catch(function () {});
      restore();
    });
  }

  function sky() {
    var canvas = $('sky');
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var stars = [];
    var snow = [];
    var w = 0;
    var h = 0;
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    var tints = ['#ffffff', '#cfe9ff', '#e3d8ff', '#fff1c2'];
    function size() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      var count = Math.round(Math.min(260, w * h / 5200));
      stars = [];
      for (var i = 0; i < count; i++) stars.push({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.4 + 0.3, p: Math.random() * 6.28, s: 0.6 + Math.random() * 1.6, c: tints[i % tints.length] });
      var flakes = Math.round(Math.min(70, w / 18));
      snow = [];
      for (var j = 0; j < flakes; j++) snow.push({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 2.2 + 0.8, v: 0.3 + Math.random() * 0.8, d: Math.random() * 6.28 });
    }
    function draw(t) {
      ctx.clearRect(0, 0, w, h);
      var time = (t || 0) / 1000;
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        ctx.globalAlpha = still ? 0.8 : 0.35 + 0.65 * Math.abs(Math.sin(s.p + time * s.s * 0.6));
        ctx.fillStyle = s.c;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = '#ffffff';
      for (var j = 0; j < snow.length; j++) {
        var f = snow[j];
        if (!still) {
          f.y += f.v;
          f.x += Math.sin(time * 0.8 + f.d) * 0.35;
          if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!still) window.requestAnimationFrame(draw);
    }
    size();
    window.addEventListener('resize', function () { size(); if (still) draw(0); });
    if (still) draw(0);
    else window.requestAnimationFrame(draw);
  }

  function boot() {
    sky();
    start();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
