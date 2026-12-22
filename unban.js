(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const orderId = params.get('order') || params.get('cancelled');
  const pick = !orderId && (window.GR_UNBANS || []).find(item => item.id === params.get('item'));
  if (pick) {
    document.title = pick.title + ' | Galaxy Runners';
    el('ban-title').textContent = pick.title;
    el('ban-pick').textContent = '$' + (pick.cents / 100).toFixed(2) + ' USD for this reason. Check your ID to confirm eligibility and price.';
    el('ban-pick').hidden = false;
  }
  const label = text => { el('notice').textContent = text; };
  const messages = {
    granted: 'Ban lifted. Close Galaxy Runners completely and reopen it. If another restriction appears, contact support.',
    review: 'Staff need to check this payment. Send your order ID to support. Do not pay again.',
    refunded: 'Payment refunded. Contact support if you have questions.',
    expired: 'Checkout expired. You can check your ID again.',
    paid: 'Paid. Your ban is being checked. Do not pay again.',
    pending: 'Waiting for confirmation from Stripe. Do not pay again.',
    creating: 'Preparing checkout. Check again shortly.'
  };
  let key, current, busy = false;
  try {
    key = sessionStorage.getItem('gr.unban');
    if (!key) {
      key = Array.from(crypto.getRandomValues(new Uint8Array(32)), v => v.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem('gr.unban', key);
    }
  } catch {
    el('check').disabled = true;
    label('Enable browser storage to continue or appeal for free.');
    return;
  }

  async function call(action, fields) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const res = await fetch(window.GR_STORE.api + '/v1/shop/unban/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, ...fields }), credentials: 'omit', cache: 'no-store', signal: controller.signal
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Please try again in a minute.');
      return data;
    } catch (e) {
      if (e instanceof TypeError || e.name === 'AbortError' || e instanceof SyntaxError) throw new Error('Unable to check right now. Retry in this tab or contact support.');
      throw e;
    } finally { clearTimeout(timer); }
  }
  function lock(on) {
    busy = on;
    for (const id of ['player', 'check', 'retry', 'agree']) el(id).disabled = on;
    el('pay').disabled = on || !current || !el('agree').checked;
  }
  function reset() {
    current = null;
    el('agree').checked = false;
    el('offer').hidden = true;
    label('');
    lock(false);
  }
  el('player').oninput = () => {
    reset();
    const input = el('player');
    const cursor = input.selectionStart;
    input.value = input.value.toUpperCase().replace(/O/g, '0');
    input.setSelectionRange(cursor, cursor);
  };
  el('player').onkeydown = e => { if (e.key === 'Enter') el('check').click(); };
  el('agree').onchange = () => lock(busy);
  el('check').onclick = async () => {
    if (busy) return;
    reset();
    const playfabId = el('player').value.trim();
    if (!/^[0-9A-F]{8,20}$/.test(playfabId)) return label('Enter the player ID shown in Galaxy Runners.');
    lock(true);
    label('Checking eligibility…');
    try {
      const q = await call('quote', { playfabId });
      if (q.playfabId !== playfabId || !q.quote || ![500, 700, 1000].includes(q.amount)) throw new Error('Please refresh your quote.');
      current = q;
      el('ban-difference').hidden = !pick || pick.cents === q.amount;
      if (pick && pick.cents !== q.amount) {
        el('ban-title').textContent = 'Ban options';
        el('ban-pick').hidden = true;
      }
      el('who').textContent = q.playfabId;
      el('end').textContent = new Date(q.expires).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
      el('price').textContent = '$' + (q.amount / 100).toFixed(2) + ' USD';
      el('offer').hidden = false;
      label('');
    } catch (e) { label(e.message); }
    finally { lock(false); }
  };
  el('pay').onclick = async () => {
    if (busy || !current || !el('agree').checked) return;
    lock(true);
    label('Opening Stripe…');
    try {
      const { playfabId, amount, quote } = current;
      const order = await call('checkout', { playfabId, amount, quote });
      if (!order.url || new URL(order.url).origin !== 'https://checkout.stripe.com') throw new Error('Cannot open checkout. Please contact support.');
      location.assign(order.url);
    } catch (e) { reset(); label(e.message); }
  };
  async function status(attempt) {
    if (busy) return;
    lock(true);
    label('Checking payment…');
    try {
      const data = await call('status', { orderId });
      const waiting = ['paid', 'pending', 'creating'].includes(data.status);
      label(params.has('cancelled') && data.status === 'pending' ? 'Checkout is still open. Check the same player ID in this tab to resume.' : messages[data.status] || 'Contact support with your order ID.');
      el('retry').hidden = !waiting;
      el('reset').hidden = !['expired', 'granted', 'refunded'].includes(data.status) && !(params.has('cancelled') && data.status === 'pending');
      if (waiting && !params.has('cancelled') && attempt < 3) setTimeout(() => status(attempt + 1), 5000);
    } catch (e) { label(e.message); el('retry').hidden = false; }
    finally { lock(false); }
  }
  if (orderId && /^GR[0-9A-F]{20}$/.test(orderId)) {
    el('lookup').hidden = true;
    el('receipt').hidden = false;
    el('reference').textContent = 'Order ' + orderId;
    el('retry').onclick = () => status(3);
    status(0);
  }
})();
