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
    if (state.selected) {
      text('selected-price', displayPrice(state.selected));
      text('included-price', displayPrice(state.selected));
    }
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
    gr_buyer_voice: ['voice', 'Voice changer controls', 'Voice and pitch controls'],
    gr_buyer_nametags: ['nametags', 'Three in-game nametag styles', 'Rainbow, Fire and Wave · Sample player name'],
    gr_buyer_entrances: ['entrances', 'Explosion arrival effect', 'Explosion · Lobby entrance'],
    gr_buyer_studio: ['studio', 'Nametags, voice controls and entrance effects', 'Studio · Three permanent upgrades'],
    gr_buyer_plus_1: ['plus_1', 'Galaxy+ gear and monthly charms', 'Crown, wings, planet and first charm'],
    gr_buyer_plus_3: ['plus_3', 'Galaxy+ gear and monthly charms', 'Crown, wings, planet and 3 charms earned over 3 months'],
    gr_buyer_plus_12: ['plus_12', 'Galaxy+ gear and monthly charms', 'Crown, wings, planet and 12 charms earned over 12 months'],
    gr_buyer_soundboard: ['soundboard', 'Soundboard panel', 'First of 15 pages · Access Denied is a sound name'],
    gr_buyer_cosmetics: ['cosmetics', 'Saturn Halo from the Galaxy Collection', 'Saturn Halo · One of the included items'],
    gr_buyer_artist_badges: ['artist_badges', 'Illustrator and Finger Painter badges', 'Two permanent wardrobe badges'],
    gr_buyer_badge_stick: ['badge_stick', 'Admin badge and mod stick', 'Cosmetics only. No staff permissions.'],
    gr_buyer_badge: ['badge', 'Admin badge', 'Cosmetic only. No staff permissions.'],
    gr_buyer_stick: ['stick', 'Mod stick', 'Cosmetic only. No moderation powers.'],
    gr_buyer_custom_menu: ['custom_menu', 'Custom menu shortcut slots', 'Example quick slots'],
    gr_buyer_donator: ['donator', 'Donator Menu controls', 'Rig and movement toggles'],
    gr_buyer_mod_checker: ['mod_checker', 'Room list in Mod Checker', 'Example players'],
    gr_buyer_view_hz: ['view_hz', 'Player stats label', 'Example player statistics'],
    gr_buyer_thor: ['thor', 'Thor hammer', 'In-game hammer'],
    gr_buyer_captain: ['captain', 'Captain America shield', 'In-game shield'],
    gr_buyer_mod_hour: ['mod_hour', 'One hour of online mod time', 'Timed access, no physical item']
  };
  function preview(item, detailed) {
    if (!item || !Object.prototype.hasOwnProperty.call(previews, item.sku)) return null;
    var data = previews[item.sku], img = document.createElement('img');
    var panel = detailed && ['soundboard', 'custom_menu', 'donator', 'mod_checker', 'view_hz'].indexOf(data[0]) >= 0;
    var key = data[0];
    if (['custom_menu','donator','view_hz','mod_checker','soundboard'].includes(key)) key += panel ? '-detail' : '-card';
    if (key === 'cosmetics') key = 'saturn';
    img.src = 'previews/' + key + '.webp';
    img.alt = detailed ? data[1] : '';
    img.decoding = 'async';
    img.addEventListener('error', function () { img.hidden = true; });
    return img;
  }
  var voice = ['Voice changer', [
    '12 presets including Deep, High, Robot, Radio, Alien, Demon, Chipmunk, Echo, Helium, Underwater, Glitch and Giant.',
    'Use Custom to set pitch from 65% to 150% with the slider or five-point steps. Reset pitch or switch the effect off.',
    'Hear a 1.5-second preview on your headset. Your mic stays live in voice chat during preview.'
  ]];
  var tags = ['Animated nametags', [
    'Choose Rainbow, Galaxy, Fire, Lightning, Glitch, Typewriter, Wave, Pulse, Shooting Stars or Gradient.',
    'Adjust red, green and blue at both ends of your gradient.',
    'Set speed to Slow, Easy, Normal, Fast or Rapid. Pick Normal, Bold, Slanted or Caps text.'
  ]];
  var arrivals = ['Lobby entrances', [
    'Choose Lightning, Meteor, Galaxy Portal, UFO, Black Hole, Explosion, Confetti, Ice Shatter, Smoke, Heavenly Light, Demon, Tornado, Fire Vortex, Digital, Falling Stars or Teleport.',
    'Preview locally or turn the effect off. Your entrance plays once when you join. Other players can hide it.'
  ]];
  var studio = 'Open build 70 or later on this player account before paying. Find the controls under Extras → Studio.';
  var member = [
    tags, arrivals,
    ['Titles and exit effects', [
      'Choose Stargazer, Orbit Racer, Lunar Legend, Nebula, Comet, Eclipse, Supernova, Moonwalker, Solar Flare or Star Pilot.',
      'Pick a separate departure effect from all 16 entrance options.'
    ]],
    ['Gear and colors', [
      'Equip a crown, wings, planet companion, scepter and member badge. Choose RGB, Gradient or Galaxy skin.',
      'Choose Solar, Ice or Starry wrist bands and Pink, Blue or Gold eyes.',
      'Save, load, randomize or reset looks in style slots on this headset.'
    ]],
    ['Effects and emotes', [
      'Trails include Galaxy, Lightning, Fire, Rainbow and Shooting Stars. Footsteps include Fire, Snow and Stardust.',
      'Switch on Sun, Ocean or Orbit auras, Comet, Ice or Solar Infection effects and a glow while speaking.',
      'Play Wave, Clap, Pose, Dizzy or Orbit. Match nearby players with Moon, Sun or Star.'
    ]],
    ['Photos, menus and voting', [
      'Use Moonlight, Solar, Mono or Candy photo filters. Set the menu to Ice, Solar or Rainbow.',
      'Visit the Galaxy+ lounge display in Comet Cafe to preview the rotating charm gallery.',
      'Vote each month for Comet, Lunar or Nova. A new vote replaces your previous choice for that month.'
    ]],
    ['Rewards you keep', [
      'Unlock one charm at the start of each of your first 12 membership months. Auto wears the rotating monthly pick while active.',
      'Collect Frost, Blossom, Sun or Harvest pins based on the season when each membership month starts.',
      'Earn Bronze at month 1, Silver at 3, Gold at 6, Diamond at 9, Crown at 12 and Celestial at 24. Your membership months add up across purchases.',
      'Earned charms, seasonal pins and milestones stay after expiry. Other member benefits end unless you own them separately.'
    ]],
    ['Member pricing and timing', [
      'Save 10% on eligible items for this player. Galaxy+ plans and the Studio collection are excluded.',
      'Prepaid time starts at delivery or at the end of your current term. It runs while offline and never renews automatically.',
      'Voice changer, soundboard, hero powers and other paid menu upgrades are separate purchases.'
    ]]
  ];
  function plan(term, first) {
    return [term + ' of Galaxy+ · No auto-renewal', [
      'Get nametags, entrances, exit effects, gear, styles, voting, rewards and a 10% member discount on eligible items.',
      'On your first term, ' + first, studio
    ], member];
  }
  var staffNote = 'Cosmetic only. No staff rank, panel, moderation powers or commands.';
  var limits = 'Room rules and staff restrictions still apply.';
  var offers = {
    plus_1: plan('1 month', 'get your first charm and Bronze when your month begins.'),
    plus_3: plan('3 months', 'earn three charms over three months and reach Silver as month 3 begins.'),
    plus_12: plan('12 months', 'earn all 12 charms over the year and reach Crown as month 12 begins.'),
    voice: ['Permanent voice changer', [studio, 'Works with voice chat. Soundboard clips are sold separately.'], [voice]],
    nametags: ['Permanent nametags', [studio, 'Galaxy+ includes these controls while active. Member titles require an active plan.'], [tags]],
    entrances: ['Permanent entrances', [studio, 'Galaxy+ includes entrances while active. Exit effects require an active plan.'], [arrivals]],
    studio: ['Three permanent upgrades', [
      'Voice changer, animated nametags and lobby entrances. Save $3.01 compared with buying all three at regular prices.',
      'Available if you do not already own any of these permanent upgrades. No Galaxy+ membership, member titles, exit effects or soundboard included.', studio
    ], [voice, tags, arrivals]],
    soundboard: ['Permanent soundboard', [
      'Browse 115 clips on the latest build, eight per page, in the panel to the right of your menu.',
      'Play sounds from your avatar in the lobby. Player mutes and volume balancing apply.',
      'Wait three seconds between plays. Starting another clip replaces yours. Most clips stop within 15 seconds. DAISY09 can play for up to 21 seconds.'
    ], [], 'sounds'],
    cosmetics: ['Two permanent collections', [
      'Galaxy Collection (CSPALL) includes the player space cosmetics.',
      'Outfits (CSPOUTFIT) includes stock shirts, arms, pants, chest, back, fur and tag effects.',
      'Only items in these two collections are included. Staff gear, separate premium items and paid menu tools are excluded.'
    ], [], 'cosmetics'],
    artist_badges: ['Two permanent badges', [
      'Get the Illustrator badge and the Finger Painter badge together for one price.',
      'Equip either badge from your wardrobe. Both use the same badge slot.',
      'Already own one? You get the missing badge at the full bundle price. If you own both, checkout is blocked.',
      'Cosmetics only. No creator status, verification, staff rank or moderation powers.'
    ]],
    badge_stick: ['Two permanent cosmetics', ['Wear the Admin badge and carry the Mod stick. Save $5 compared with the two regular prices.', staffNote]],
    badge: ['Permanent Admin badge', ['Equip the Admin badge on your avatar. The Mod stick is sold separately.', staffNote]],
    stick: ['Permanent Mod stick', ['Equip the handheld stick on your avatar. The Admin badge is sold separately.', staffNote]],
    custom_menu: ['Permanent menu customization', [
      'Set four independent quick slots. Change any slot and save your setup on this headset.',
      'Choose Pink, Cyan or Gold, or reset the menu style.',
      'Shortcuts use the same access rules as the original controls. Mod time is separate.'
    ], [['All 16 shortcuts', [
      'Platforms, Trigger Platforms, Sticky Platforms and Frozone.',
      'Fly 5, Fly 8, Hover, Wall Walk 6, Iron Monkey 12 and Grapple Gun.',
      'Wave, Clap, T Pose, Orbit Hands, Head Bang and Dizzy Monke.'
    ]]]],
    donator: ['Eight permanent menu controls', [
      'Six rig effects include Slow Spinbot, T Pose, Clap, Wave, Upside Down Head and Orbit Hands.',
      'Use Wall Walk 6 and Hover. Other paid mod time and staff powers are separate.', limits
    ]],
    mod_checker: ['Permanent Mod Checker', [
      'Open the left-side room list, select a player and page through the active mods reported by their game.',
      'Report a player from the panel for Cheating, Toxicity, Hate Speech or Other.',
      'Missing stats do not prove a player has no mods. Reports go to staff. This tool cannot ban anyone.'
    ]],
    view_hz: ['Permanent player labels', [
      'See player names and distance in meters above other players in your room.',
      'Labels show refresh rate (Hz), frames per second (FPS), ping in milliseconds and mod count when shared. Missing readings show No Stats.',
      'Mod Checker is a separate upgrade for viewing individual mod names and sending reports.'
    ]],
    thor: ['Permanent thunder hero', [
      'Equip the suit and hammer from Extras. Swing and release grip to throw, then grip again to recall.',
      'Spin your hammer arm to fly, perform a slam and press A to call lightning.',
      'Choose Normal Gorilla to switch back. Includes this hero only. ' + limits
    ]],
    captain: ['Permanent shield hero', [
      'Equip the suit and shield from Extras. Swing your left arm and release grip to throw. The shield bounces and returns automatically.',
      'Hold left grip with the shield in front to block. Push it forward to dash. Hits have limited knockback.',
      'Choose Normal Gorilla to switch back. Includes this hero only. ' + limits
    ]],
    mod_hour: ['60 minutes of online play', [
      'Access all public menu mods marked BANNABLE in Infection while you have time left.',
      'Time runs automatically in eligible online rooms, even with the mods switched off. It pauses offline. Additional hours add to your balance.',
      'This gives no staff access, immunity or unban. Turn mods off if staff asks. ' + limits
    ], [['What the time unlocks', [
      'Includes restricted speed, jumps, arms, size, flight, gravity, wall walking, platforms, movement presets, gadgets and other BANNABLE public controls.',
      'Basic Platforms, Trigger Platforms, Fly 5, Fly 8 and Hover already work without paid time. Check the red BANNABLE labels in the current game for the full set.'
    ]]], 'mods']
  };
  function part(tag, value) {
    var element = document.createElement(tag);
    element.textContent = value;
    return element;
  }
  function bullets(lines) {
    var list = document.createElement('ul');
    lines.forEach(function (line) { list.appendChild(part('li', line)); });
    return list;
  }
  function showContents(item) {
    var box = $('included-body');
    var entry = item && offers[item.sku.replace(/^gr_buyer_/, '')];
    box.replaceChildren();
    $('included').hidden = !Array.isArray(entry);
    $('purchase-panel').scrollTop = 0;
    if ($('included').hidden) return;
    text('included-title', item.title);
    text('included-price', displayPrice(item));
    box.append(part('p', entry[0]), bullets(entry[1]));
    (entry[2] || []).forEach(function (group) {
      var details = document.createElement('details');
      details.append(part('summary', group[0]), bullets(group[1]));
      box.appendChild(details);
    });
    if (entry[3]) {
      var link = part('a', { sounds: 'See every sound', cosmetics: 'See every included cosmetic', mods: 'Browse the mod list' }[entry[3]]);
      link.href = 'contents.html#' + entry[3];
      link.target = '_blank';
      link.rel = 'noopener';
      box.appendChild(link);
    }
  }
  var gearViews = [
    ['crown', 'Crown'], ['wings', 'Wings'], ['planet', 'Planet companion'],
    ['scepter', 'Scepter'], ['member-badge', 'Member badge'], ['wrist', 'Wrist band'],
    ['charms', 'Monthly charms · Earn one per month for the first 12 months']
  ];
  var tagViews = [['nametags', 'Rainbow, Fire and Wave · Sample player name'], ['tag-controls', 'Nametag controls']];
  var arrivalViews = [['entrances', 'Explosion'], ['ice', 'Ice Shatter'], ['confetti', 'Confetti'], ['portal', 'Galaxy Portal'], ['entry-controls', 'Entrance controls']];
  var voiceViews = [['voice-controls', 'Voice changer · Pitch and local preview']];
  var galleries = {
    voice: voiceViews,
    nametags: tagViews,
    entrances: arrivalViews,
    studio: voiceViews.concat(tagViews, arrivalViews),
    cosmetics: [['pet-moon', 'Pet Moon · Collection sample']],
    artist_badges: [['illustrator', 'Illustrator badge'], ['finger_painter', 'Finger Painter badge']],
    badge_stick: [['badge', 'Admin badge · Cosmetic only'], ['stick', 'Mod stick · Cosmetic only']]
  };
  function showPick(item) {
    showContents(item);
    var box = $('selected-preview'), image = preview(item, true);
    box.replaceChildren();
    box.hidden = !image;
    if (!image) return;
    var data = previews[item.sku], key = data[0];
    var slides = item.tag === 'plus' ? gearViews.concat(tagViews, arrivalViews) : galleries[key];
    var caption = part('figcaption', data[2]);
    box.append(image, caption);
    if (!slides) return;
    var views = [[key === 'cosmetics' ? 'saturn' : key, data[2]]].concat(slides.filter(function (slide) { return slide[0] !== key; }));
    var position = 0;
    var controls = document.createElement('div');
    controls.className = 'preview-steps';
    var counter = part('span', '1 / ' + views.length);
    caption.setAttribute('aria-live', 'polite');
    function step(direction, label) {
      var button = part('button', label);
      button.type = 'button';
      button.setAttribute('aria-label', label + ' preview of ' + item.title);
      button.addEventListener('click', function () {
        position = (position + direction + views.length) % views.length;
        var view = views[position];
        image.hidden = false;
        image.src = 'previews/' + view[0] + '.webp';
        image.alt = view[1];
        caption.textContent = view[1];
        counter.textContent = (position + 1) + ' / ' + views.length;
      });
      return button;
    }
    controls.append(step(-1, 'Previous'), counter, step(1, 'Next'));
    box.appendChild(controls);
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
      var description = document.createElement('span'); description.className = 'blurb'; description.textContent = item.blurb;
      var price = document.createElement('span'); price.className = 'price'; price.textContent = displayPrice(item);
      var hint = part('span', 'See what’s included');
      hint.className = 'offer-link';
      card.append(art, kind, title, description, price, hint);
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
