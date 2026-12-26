(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  const returned = params.get('donation');
  const cancelled = params.get('donation_cancelled');
  const page = location.pathname.split('/').pop().replace(/\.html$/, '') || 'index';
  const messages = {
    granted: 'Thank you! Your donation went through.',
    pending: 'Stripe is still confirming this. Check again in a minute. Do not pay again.',
    creating: 'Stripe is still confirming this. Check again in a minute. Do not pay again.',
    paid: 'Stripe is still confirming this. Check again in a minute. Do not pay again.',
    expired: 'This checkout expired. You were not charged.',
    refunded: 'This donation was refunded.',
    review: 'Staff need to check this payment. Contact support with your order ID.'
  };
  const hex = size => Array.from(crypto.getRandomValues(new Uint8Array(size)), v => v.toString(16).padStart(2, '0')).join('');
  const make = (tag, name, text) => {
    const node = document.createElement(tag);
    if (name) node.className = name;
    if (text) node.textContent = text;
    return node;
  };
  let key, request, asked, busy = false;
  try {
    key = sessionStorage.getItem('gr.donate') || hex(32);
    sessionStorage.setItem('gr.donate', key);
  } catch { key = ''; }

  const open = make('button', 'donate-open', 'DONATE');
  open.type = 'button';
  const box = make('dialog', 'donate-box');
  const title = make('h2', '', 'DONATE');
  title.id = 'donate-title';
  box.setAttribute('aria-labelledby', 'donate-title');
  const about = make('p', '', 'Pick any amount to help keep Galaxy Runners running.');
  const form = make('div');
  const label = make('label', '', 'Amount in US dollars');
  label.htmlFor = 'donate-amount';
  const field = make('div', 'donate-amount');
  const input = make('input');
  Object.assign(input, { id: 'donate-amount', type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: '5.00', maxLength: 7 });
  field.append(make('span', '', '$'), input);
  form.append(label, field);
  const note = make('p', 'donate-note');
  note.setAttribute('role', 'status');
  const row = make('div', 'donate-row');
  const close = make('button', 'donate-close', 'Close');
  const pay = make('button', '', 'Continue to Stripe');
  close.type = pay.type = 'button';
  row.append(close, pay);
  const small = make('p', 'donate-small', '$1 to $500. Donations do not unlock anything in game. Under 18? Ask a parent first.');
  box.append(title, about, form, note, row, small);
  document.body.prepend(open);
  document.body.append(box);

  function cents() {
    const text = input.value.trim().replace(/^\$/, '');
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return 0;
    const [whole, part = ''] = text.split('.');
    const total = Number(whole) * 100 + Number(part.padEnd(2, '0'));
    return total >= 100 && total <= 50000 ? total : 0;
  }
  async function call(action, fields) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const res = await fetch(window.GR_STORE.api + '/v1/shop/donate/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, ...fields }), credentials: 'omit', cache: 'no-store', signal: controller.signal
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Please try again in a minute.');
      return data;
    } catch (e) {
      if (e instanceof TypeError || e.name === 'AbortError' || e instanceof SyntaxError) throw new Error('Could not reach the store. Try again in a minute.');
      throw e;
    } finally { clearTimeout(timer); }
  }
  function lock(on) {
    busy = on;
    pay.disabled = input.disabled = on;
  }
  async function start() {
    if (busy) return;
    const amount = cents();
    if (!amount) { note.textContent = 'Enter an amount from $1 to $500, like 5 or 7.50.'; input.focus(); return; }
    if (!key) { note.textContent = 'Turn on browser storage to donate.'; return; }
    if (asked !== amount) { asked = amount; request = hex(16); }
    lock(true);
    note.textContent = 'Opening Stripe...';
    try {
      const order = await call('checkout', { amount, request, page });
      if (!order.url || new URL(order.url).origin !== 'https://checkout.stripe.com') throw new Error('Could not open Stripe. Try again in a minute.');
      location.assign(order.url);
    } catch (e) { note.textContent = e.message; lock(false); }
  }
  async function check(tries) {
    lock(true);
    note.textContent = 'Checking your donation...';
    let again = true;
    try {
      const data = await call('status', { orderId: returned });
      again = ['pending', 'creating', 'paid'].includes(data.status);
      note.textContent = data.status === 'granted' ? 'Thank you! Your ' + data.price + ' donation went through.' : messages[data.status] || messages.review;
      if (again && tries < 3) { setTimeout(() => check(tries + 1), 4000); return; }
    } catch (e) { note.textContent = e.message; }
    lock(false);
    pay.hidden = !again;
  }
  open.onclick = () => { box.showModal(); if (!form.hidden) input.focus(); };
  close.onclick = () => box.close();
  box.onclick = e => { if (e.target === box) box.close(); };
  pay.onclick = start;
  input.onkeydown = e => { if (e.key === 'Enter') start(); };
  input.oninput = () => { note.textContent = ''; };
  window.addEventListener('pageshow', e => { if (e.persisted) { asked = 0; lock(false); note.textContent = ''; } });

  const valid = id => /^GR[0-9A-F]{20}$/.test(id || '');
  if (valid(returned)) {
    about.hidden = form.hidden = small.hidden = true;
    title.textContent = 'YOUR DONATION';
    pay.textContent = 'Check again';
    pay.onclick = () => check(3);
    box.addEventListener('close', () => location.replace(location.pathname), { once: true });
    box.showModal();
    check(0);
  } else if (valid(cancelled)) {
    history.replaceState(null, '', location.pathname);
    note.textContent = 'You left checkout, so you were not charged.';
    box.showModal();
  }
})();
