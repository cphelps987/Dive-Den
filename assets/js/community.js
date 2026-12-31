// Some embedded windows block form submission, which would leave the buttons dead.
// Nothing here needs a real submission, so check the form and tell its own handler directly.
document.addEventListener('click', e => {
  const b = e.target.closest('form [type=submit]');
  if (!b || b.disabled) return;
  e.preventDefault();
  if (b.form.noValidate || b.form.reportValidity()) b.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
});

// Links to other websites open in a new tab, so people don't lose their place here.
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href]');
  if (a && /^https?:$/.test(a.protocol) && a.host !== location.host) { a.target = '_blank'; a.rel = 'noopener' }
}, true);

// Dive shops, reviews, the buddy board and messages.
// With supabaseUrl set in config.js these are shared by everyone. With demo: true they live only in this tab.
window.Community = ({ $, esc, byId, FEATURED, LEVELS, tripNote, icon, tripCost, costText, miles, ideas }) => {
  const cfg = window.DIVE_DEN;
  const local = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const ahead = n => { const d = new Date(); d.setDate(d.getDate() + n); return local(d) };
  const longDay = t => new Date(t + 'T12:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const clock = t => new Date('2000-01-01T' + t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  // A link from one of our emails puts its details in the address. Read them before sign-in clears them.
  const link = new URLSearchParams(location.hash.slice(1));
  let choosing = link.get('type') === 'recovery' && link.has('access_token');

  // ---- storage: the same small set of calls, shared or demo ----
  function shared() {
    let db, me = null;
    const ready = new Promise((done, fail) => {
      const s = document.createElement('script');
      s.src = 'vendor/supabase/supabase.js'; s.onerror = fail;
      s.onload = async () => { db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey); const { data } = await db.auth.getSession(); await load(data.session); db.auth.onAuthStateChange((_, session) => setTimeout(async () => { await load(session); refresh() })); done() };
      document.head.append(s);
    });
    ready.catch(() => {});
    const run = async q => { await ready; const { data, error } = await q(); if (error) throw Object.assign(new Error(error.message), { code: error.code }); return data };
    const back = () => location.href.split('#')[0];
    async function load(session) {
      if (!session) { me = null; return }
      const { data } = await db.from('profiles').select('name').eq('id', session.user.id).maybeSingle();
      me = { id: session.user.id, email: session.user.email, name: data?.name || null };
    }
    // The email link opens a second tab. When someone finishes there, the first tab catches up.
    const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('dive-den-account') : null;
    const recheck = async () => { await ready; const { data } = await db.auth.getSession(); await load(data.session); refresh() };
    if (tabs) tabs.onmessage = () => recheck().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !me?.name) recheck().catch(() => {}) });
    return {
      ready, me: () => me,
      async signIn(email, password) {
        try { await load((await run(() => db.auth.signInWithPassword({ email, password }))).session) }
        catch (e) { if (e.code === 'email_not_confirmed') await run(() => db.auth.resend({ type: 'signup', email, options: { emailRedirectTo: back() } })); throw e }
      },
      async join(email, password) { const d = await run(() => db.auth.signUp({ email, password, options: { emailRedirectTo: back() } })); if (d.session) await load(d.session) },
      forgot: email => run(() => db.auth.resetPasswordForEmail(email, { redirectTo: back() })),
      password: (password, old) => run(() => db.auth.updateUser(old ? { password, current_password: old } : { password })),
      email: email => run(() => db.auth.updateUser({ email }, { emailRedirectTo: back() })),
      async profile(name) { await run(() => db.from('profiles').insert({ name, adult: true })); me.name = name; tabs?.postMessage(1) },
      async rename(name) { await run(() => db.from('profiles').update({ name }).eq('id', me.id)); me.name = name; tabs?.postMessage(1) },
      signOut: () => run(() => db.auth.signOut()),
      trips: () => run(() => db.from('trips').select('*, person:profiles!trips_host_fkey(name)').gte('day', local(new Date())).order('day').order('time').limit(100)),
      post: t => run(() => db.from('trips').insert(t)),
      unpost: id => run(() => db.from('trips').delete().eq('id', id)),
      messages: () => run(() => db.from('messages').select('*, from:profiles!messages_author_fkey(name), who:profiles!messages_diver_fkey(name), trips(spot, day, host)').order('created_at').limit(1000)),
      send: m => run(() => db.from('messages').insert(m)),
      reviews: target => run(() => db.from('reviews').select('*, person:profiles!reviews_author_fkey(name)').eq('target', target).order('created_at', { ascending: false }).limit(50)),
      review: r => run(() => db.from('reviews').insert(r)),
      unreview: id => run(() => db.from('reviews').delete().eq('id', id)),
      dives: () => run(() => db.from('dives').select('*').order('day', { ascending: false }).order('created_at', { ascending: false }).limit(1000)),
      logDive: (d, id) => run(() => id ? db.from('dives').update(d).eq('id', id) : db.from('dives').insert(d)),
      unlog: id => run(() => db.from('dives').delete().eq('id', id)),
      report: (item, kind) => run(() => db.from('reports').insert({ item, kind })),
      reportShop: shop => run(() => db.from('shop_reports').insert({ shop })),
      closedShops: () => run(() => db.rpc('closed_shops')),
      saves: () => run(() => db.from('saves').select('spot, kind').order('created_at', { ascending: false }).limit(1000)),
      save: (spot, kind) => run(() => db.from('saves').insert({ spot, kind })),
      unsave: (spot, kind) => run(() => db.from('saves').delete().eq('spot', spot).eq('kind', kind)),
      saveCounts: async place => (await run(() => db.rpc('save_counts', { place })))[0]
    };
  }
  function demo() {
    let me = null, n = 0;
    const id = () => 'demo-' + ++n, sample = (host, name, spot, inDays, time, level, spaces, note, cost = null, cost_for = null) => ({ id: id(), host, person: { name }, spot, day: ahead(inDays), time, level, spaces, note, cost, cost_for });
    let trips = [
      sample('s1', 'Sam', 'blue-heron-bridge', 2, '08:30', 'snorkel', 3, 'Easy morning looking for seahorses. New divers welcome.', 0),
      sample('s2', 'Ana', 'ginnie-springs', 4, '10:00', 'open', 2, 'Two or three relaxed dives, then lunch by the river.'),
      sample('s3', 'Lee', 'spiegel-grove', 6, '07:45', 'advanced', 1, 'My buddy cancelled. I dive nitrox and take photos.', 45, 'gas')];
    const msgs = [], reviews = []; let dives = [], saves = [];
    return {
      ready: Promise.resolve(), me: () => me,
      async signIn(email) { me = { id: 'me', email, name: null } }, async join(email) { me = { id: 'me', email, name: null } }, async forgot() {}, async password() {}, async email() {},
      async profile(name) { me.name = name }, async rename(name) { me.name = name; trips.forEach(t => { if (t.host === 'me') t.person.name = name }) }, async signOut() { me = null; refresh() },
      trips: async () => [...trips].sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time)),
      async post(t) { trips.push({ ...t, id: id(), host: 'me', person: { name: me.name } }) },
      async unpost(x) { trips = trips.filter(t => t.id !== x) },
      messages: async () => msgs,
      async send(m) {
        const t = trips.find(x => x.id === m.trip), base = { trip: m.trip, diver: m.diver, who: { name: me.name }, trips: t };
        msgs.push({ ...base, id: id(), author: 'me', from: { name: me.name }, body: m.body });
        if (t.host !== 'me') msgs.push({ ...base, id: id(), author: t.host, from: t.person, body: 'This is a sample reply. On the live site, a real diver answers here.' });
      },
      reviews: async t => reviews.filter(r => r.target === t),
      async review(r) { if (reviews.some(x => x.target === r.target && x.author === 'me')) throw new Error('duplicate'); reviews.unshift({ ...r, id: id(), author: 'me', person: { name: me.name } }) },
      async unreview(x) { reviews.splice(reviews.findIndex(r => r.id === x), 1) },
      dives: async () => [...dives].sort((a, b) => b.day.localeCompare(a.day)),
      async logDive(d, x) { if (x) Object.assign(dives.find(v => v.id === x), d); else dives.unshift({ ...d, id: id() }) },
      async unlog(x) { dives = dives.filter(d => d.id !== x) },
      async report() {}, async reportShop() {}, closedShops: async () => [],
      saves: async () => me ? saves : [],
      async save(spot, kind) { saves.unshift({ spot, kind }) }, async unsave(spot, kind) { saves = saves.filter(x => x.spot !== spot || x.kind !== kind) },
      saveCounts: async p => ({ wish: 3 + saves.filter(x => x.spot === p && x.kind === 'wish').length, favorite: 7 + saves.filter(x => x.spot === p && x.kind === 'favorite').length })
    };
  }
  const api = cfg.supabaseUrl ? shared() : cfg.demo ? demo() : null;
  const SORRY = {
    invalid_credentials: 'That email and password don’t match. If you joined without a password, press “Forgot your password?” to make one.',
    email_not_confirmed: 'Confirm your email first. We just sent you a new link.',
    weak_password: 'Please pick a stronger password. Longer is better.',
    same_password: 'That’s already your password. Pick a different one.',
    email_exists: 'That email address can’t be used. Try another one.',
    email_address_invalid: 'That email address doesn’t look right.',
    over_email_send_rate_limit: 'We’ve sent a few emails already. Wait a minute, then try again.',
    over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
    reauthentication_needed: 'To keep your account safe, sign out, sign back in, then change your password.',
    current_password_required: 'Enter your current password too.',
    current_password_mismatch: 'Your current password isn’t right.',
    current_password_invalid: 'Your current password isn’t right.'
  };
  const oops = e => SORRY[e.code] || (/current password/i.test(e.message) ? 'Check your current password and try again.' : '') || (/duplicate|unique/i.test(e.message) ? 'You already did that.' : /^You (can|have)/.test(e.message) ? e.message : 'That didn’t go through. Try again in a moment.');

  // ---- account ----
  const box = $('account');
  let after = null;
  function needMe(next) {
    const me = api.me();
    if (me?.name) return next();
    after = next; step(me ? 'name' : 'signin'); box.showModal();
  }
  // signin, join and forgot share one form. pass chooses a new password, name finishes joining, note only shows a message.
  function step(s) {
    const T = { signin: ['Sign in', 'Sign in'], join: ['Create an account', 'Create account', 'It’s free. We’ll email you a link to confirm your address.'], forgot: ['Forgot your password?', 'Email me a link', 'We’ll email you a link to choose a new one.'], pass: ['Choose a new password'], name: ['One last step'], note: ['Your account'] }[s];
    const form = s in { signin: 1, join: 1, forgot: 1 };
    $('step-email').dataset.mode = s; $('account-title').textContent = T[0]; $('account-msg').textContent = '';
    $('step-email').hidden = !form; $('step-name').hidden = s !== 'name'; $('step-pass').hidden = s !== 'pass';
    if (!form) return;
    $('account-lead').textContent = T[2] || ''; $('account-lead').hidden = !T[2];
    $('step-email').querySelector('[type=submit]').textContent = T[1];
    const p = $('account-pass'); p.required = s !== 'forgot'; $('pass-row').hidden = s === 'forgot'; p.value = '';
    if (s === 'join') p.minLength = 8; else p.removeAttribute('minlength');
    p.autocomplete = s === 'join' ? 'new-password' : 'current-password'; $('pass-hint').hidden = s !== 'join';
    $('to-join').hidden = $('to-forgot').hidden = s !== 'signin'; $('to-signin').hidden = s === 'signin';
  }
  async function busy(form, msg, work) {
    const b = form.querySelector('[type=submit]'); b.disabled = true; msg.textContent = '';
    try { await work() } catch (e) { msg.textContent = oops(e) }
    b.disabled = false;
  }
  $('step-email').onsubmit = e => { e.preventDefault(); busy(e.target, $('account-msg'), async () => {
    const mode = e.target.dataset.mode, email = $('account-email').value.trim(), pass = $('account-pass').value, next = after;
    if (mode === 'forgot') { await api.forgot(email); $('account-msg').textContent = 'If you have an account, a link is on its way. Press it to choose a new password.'; return }
    await (mode === 'join' ? api.join(email, pass) : api.signIn(email, pass));
    const me = api.me();
    if (!me) { $('account-msg').textContent = 'Check your email and press the link to finish. If nothing comes, you may already have an account, so try signing in.'; return }
    if (!me.name) return step('name');
    after = null; box.close(); refresh(); next?.();
  }) };
  $('to-join').onclick = () => { step('join'); $('account-email').focus() };
  $('to-forgot').onclick = () => { step('forgot'); $('account-email').focus() };
  $('to-signin').onclick = () => { step('signin'); $('account-email').focus() };
  document.querySelectorAll('[data-show]').forEach(c => c.onchange = () => c.dataset.show.split(' ').forEach(id => { $(id).type = c.checked ? 'text' : 'password' }));
  $('step-pass').onsubmit = e => { e.preventDefault(); busy(e.target, $('account-msg'), async () => {
    await api.password($('new-pass').value); choosing = false; e.target.reset();
    if (!api.me()?.name) return step('name');
    step('note'); $('account-msg').textContent = 'Your new password is saved, and you’re signed in.';
  }) };
  $('step-name').onsubmit = e => { e.preventDefault(); busy(e.target, $('account-msg'), async () => {
    await api.profile($('account-name').value.trim());
    box.close(); refresh(); const next = after; after = null; next?.();
  }) };
  document.querySelectorAll('dialog [data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
  // Signed out, the button at the top says Sign in. Signed in, it shows your name and opens your menu.
  const sign = $('sign'), menu = $('me-menu');
  const showMenu = open => { menu.hidden = !open; if (api.me()?.name) sign.setAttribute('aria-expanded', open) };
  sign.onclick = () => api.me()?.name ? showMenu(menu.hidden) : needMe(() => {});
  menu.onclick = e => { if (e.target.closest('a,button')) showMenu(false) };
  document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('#me')) showMenu(false) });
  $('me').onkeydown = e => { if (e.key === 'Escape' && !menu.hidden) { showMenu(false); sign.focus() } };
  $('me').addEventListener('focusout', e => { if (e.relatedTarget && !e.relatedTarget.closest('#me')) showMenu(false) });
  $('me-out').onclick = async () => { try { await api.signOut(); sign.focus() } catch { sign.textContent = 'Try again' } };
  $('me-set').onclick = () => { const me = api.me(); $('set-name').value = me.name; $('set-pass-form').reset(); $('set-email').value = me.email || ''; $('set-old').type = $('set-new').type = 'password'; ['set-msg', 'set-email-msg', 'set-pass-msg'].forEach(i => { $(i).textContent = '' }); $('settings').showModal() };
  $('set-form').onsubmit = e => { e.preventDefault(); busy(e.target, $('set-msg'), async () => { await api.rename($('set-name').value.trim()); refresh(); $('set-msg').textContent = 'Saved.' }) };
  $('set-email-form').onsubmit = e => { e.preventDefault(); busy(e.target, $('set-email-msg'), async () => {
    const to = $('set-email').value.trim();
    if (to.toLowerCase() === api.me().email?.toLowerCase()) { $('set-email-msg').textContent = 'That’s already your email.'; return }
    await api.email(to); $('set-email-msg').textContent = `Check ${to} for a link to confirm. If your old address gets one too, press both. Until then, keep signing in with your old email.`;
  }) };
  $('set-pass-form').onsubmit = e => { e.preventDefault(); busy(e.target, $('set-pass-msg'), async () => {
    await api.password($('set-new').value, $('set-old').value); e.target.reset(); $('set-old').type = $('set-new').type = 'password'; $('set-pass-msg').textContent = 'Your password is changed.';
  }) };

  // Simple line icons. They only decorate text, so screen readers skip them.
  const LINES = {
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 2.8-6 6.5-6s6.5 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2.300.8 3.5 2.700 3.5 5.5"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h4M7 14h4M15 10v4"/>',
    talk: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
    pin: '<path d="M12 21s7-6.5 7-11.5a7 7 0 0 0-14 0C5 14.5 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    phone: '<path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3C10 21 3 14 3 6a3 3 0 0 1 3-3z"/>',
    cap: '<path d="M2 9l10-5 10 5-10 5zM6 11.5V17c3.5 2.7 8.5 2.7 12 0v-5.5M22 9v6"/>',
    money: '<circle cx="12" cy="12" r="9.5"/><path d="M15 9.2C14.5 8 13.4 7.600 12 7.600c-1.700 0-3 .8-3 2.200 0 3 6 1.500 6 4.500 0 1.400-1.300 2.200-3 2.200-1.500 0-2.600-.5-3.100-1.700M12 5.800v12.400"/>',
    flag: '<path d="M5 21V4M5 4h13l-3 4.5 3 4.5H5"/>',
    web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>'
  };
  const line = n => `<svg class="li" viewBox="0 0 24 24" aria-hidden="true">${LINES[n]}</svg>`;

  // ---- buddy board ----
  const board = $('board');
  let trips = [];
  async function showTrips() {
    try { trips = await api.trips() } catch { board.innerHTML = '<li>We can’t load the board right now. Refresh to try again.</li>'; return }
    const mine = api.me()?.id;
    board.innerHTML = trips.length ? trips.map(t => {
      const s = byId.get(t.spot), own = t.host === mine;
      return `<li data-id="${esc(t.id)}"><p class="when">${longDay(t.day)}<span>${clock(t.time)}</span></p>
        <div><h3>${s ? icon(s.type) : ''}<a href="#${esc(t.spot)}">${esc(s ? s.name : 'Dive spot')}</a></h3>
        <p class="host">${line('person')}<span>With <b>${own ? 'you' : esc(t.person?.name || 'a diver')}</b></span></p>
        ${t.note ? `<p>${esc(t.note)}</p>` : ''}
        <p class="meta"><span>${line('people')}${t.spaces} ${t.spaces === 1 ? 'space' : 'spaces'}</span><span>${line('card')}Best for: ${LEVELS[t.level]}</span>${t.cost == null ? '' : `<span class="cost">${line('money')}${esc(costText(t))}</span>`}</p></div>
        <p class="acts">${own ? '<button type="button" data-do="unpost">Remove my trip</button>' : `<button type="button" class="go" data-do="message" aria-label="Message ${esc(t.person?.name || 'this diver')} about ${esc(s ? s.name : 'this trip')}">${line('talk')}Message</button><button type="button" data-do="report" class="report flag" title="Report this trip" aria-label="Report this trip">${line('flag')}</button>`}</p></li>`;
    }).join('') : '<li>No trips yet. Post the first one.</li>';
  }
  board.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const t = trips.find(x => x.id === b.closest('li').dataset.id);
    if (b.dataset.do === 'message') needMe(() => openThread(t.id, api.me().id));
    if (b.dataset.do === 'unpost') sure(b, 'Tap again to remove', async () => { await api.unpost(t.id); showTrips() });
    if (b.dataset.do === 'report') needMe(() => report(b, t.id, 'trip'));
  };
  function sure(b, ask, work) {
    if (b.dataset.sure) return work().catch(e => { b.textContent = oops(e) });
    b.dataset.sure = 1; b.textContent = ask;
    b.classList.remove('flag'); b.removeAttribute('aria-label'); b.removeAttribute('title');
  }
  const report = (b, id, kind) => sure(b, 'Tap again to report', async () => { await api.report(id, kind); b.textContent = 'Reported. Thank you.'; b.disabled = true });

  // ---- messages ----
  let thread = null;
  const talk = $('talk');
  async function showInbox() {
    const me = api.me(), list = $('inbox');
    $('inbox-link').hidden = !me?.name;
    if (!me?.name) { list.innerHTML = '<li>Sign in to see your messages.</li>'; return }
    const all = await api.messages().catch(() => []), groups = new Map();
    all.forEach(m => groups.set(m.trip + '|' + m.diver, m));
    list.innerHTML = groups.size ? [...groups.values()].reverse().map(m => {
      const s = byId.get(m.trips.spot), t = trips.find(x => x.id === m.trip), other = m.diver === me.id ? t?.person?.name || 'Trip host' : m.who.name;
      return `<li><button type="button" data-trip="${esc(m.trip)}" data-diver="${esc(m.diver)}"><b>${esc(other)}</b> about ${esc(s?.name || 'a trip')}<span>${esc(m.body)}</span></button></li>`;
    }).join('') : '<li>No messages yet. When you message a trip host, or someone messages you, it shows up here.</li>';
  }
  $('inbox').onclick = e => { const b = e.target.closest('button'); if (b) openThread(b.dataset.trip, b.dataset.diver) };
  async function openThread(trip, diver) {
    thread = { trip, diver };
    const t = trips.find(x => x.id === trip);
    $('talk-title').textContent = t ? `${byId.get(t.spot)?.name || 'Trip'}, ${longDay(t.day)}` : 'Messages';
    $('talk-msg').textContent = ''; $('talk-text').value = '';
    if (!talk.open) talk.showModal();
    await drawThread();
  }
  async function drawThread() {
    const me = api.me().id, all = (await api.messages().catch(() => [])).filter(m => m.trip === thread.trip && m.diver === thread.diver);
    $('talk-list').innerHTML = all.length ? all.map(m => `<li class="${m.author === me ? 'mine' : ''}"><b>${m.author === me ? 'You' : esc(m.from?.name || 'Diver')}</b>${esc(m.body)}</li>`).join('') : '<li class="none">Say hello, and share your certification and how often you dive.</li>';
    $('talk-list').scrollTop = 1e6;
  }
  $('talk-form').onsubmit = e => { e.preventDefault(); busy(e.target, $('talk-msg'), async () => {
    const body = $('talk-text').value.trim(); if (!body) return;
    await api.send({ trip: thread.trip, diver: thread.diver, body });
    $('talk-text').value = ''; await drawThread(); showInbox();
  }) };

  $('post-trip').onclick = () => needMe(async () => {
    const b = $('post-trip'), msg = $('plan-msg');
    if (!$('plan-date').value || !$('plan-time').value) { msg.textContent = 'Choose a day and a time first.'; return }
    if (!$('plan-cost').checkValidity()) { msg.textContent = 'Enter the share in whole dollars, up to 2,000, or leave it blank.'; return }
    b.disabled = true;
    try {
      await api.post({ spot: $('plan-spot').value, day: $('plan-date').value, time: $('plan-time').value, level: $('plan-level').value, spaces: +$('plan-spaces').value, note: tripNote(), ...tripCost() });
      // stay where they are: the board itself, or a short note over the page they were planning on
      if (document.querySelector('#friends').hidden) { $('plan').hidden = true; $('plan-done').hidden = false; $('plan-done').querySelector('button').focus() }
      else { $('planbox').close(); $('board-msg').textContent = 'Your trip is on the board.' }
      showTrips();
    } catch (e) { msg.textContent = oops(e) }
    b.disabled = false;
  });

  // ---- reviews, for a spot or a shop ----
  const stars = n => `<span class="stars" role="img" aria-label="${n} out of 5 stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  async function reviews(el, target) {
    if (!api) { el.innerHTML = '<p>Reviews open soon.</p>'; return }
    let list;
    try { list = await api.reviews(target) } catch { el.innerHTML = '<p>We can’t load reviews right now.</p>'; return }
    const me = api.me()?.id, avg = list.length ? (list.reduce((a, r) => a + r.stars, 0) / list.length).toFixed(1) : null;
    el.innerHTML = `${avg ? `<p>${stars(Math.round(avg))} <b>${avg}</b> from ${list.length} ${list.length === 1 ? 'review' : 'reviews'}</p>` : '<p>No reviews yet. Been here? Write the first one.</p>'}
      <ul class="reviews">${list.map(r => `<li data-id="${esc(r.id)}">${stars(r.stars)} <b>${esc(r.person?.name || 'Diver')}</b><p>${esc(r.body)}</p>${r.author === me ? '<button type="button">Remove my review</button>' : `<button type="button" class="report flag" title="Report this review" aria-label="Report this review">${line('flag')}</button>`}</li>`).join('')}</ul>
      ${me && list.some(r => r.author === me) ? '<p class="mine">You’ve reviewed this place. To change your review, remove it and write a new one.</p>' : `<form><fieldset><legend>Your rating</legend>${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="stars" value="${n}" required><span>${n}</span></label>`).join('')}</fieldset>
      <label>Your review<textarea name="body" rows="3" minlength="10" maxlength="1000" required></textarea></label><button type="submit">Post review</button><p role="status"></p></form>`}`;
    el.querySelector('ul').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      const r = list.find(x => x.id === b.closest('li').dataset.id);
      if (r.author === me) sure(b, 'Tap again to remove', async () => { await api.unreview(r.id); reviews(el, target) });
      else needMe(() => report(b, r.id, 'review'));
    };
    const form = el.querySelector('form');
    if (form) form.onsubmit = e => { e.preventDefault(); needMe(() => busy(form, form.querySelector('[role=status]'), async () => {
      try { await api.review({ target, stars: +form.elements.stars.value, body: form.elements.body.value.trim() }) }
      catch (x) { if (!/duplicate|unique/i.test(x.message)) throw x; form.querySelector('[role=status]').textContent = 'You already reviewed this place. Remove that review first to write a new one.'; return }
      reviews(el, target);
    })) };
  }

  // ---- wish list and favorites: the list is private, the totals are public ----
  const MARKS = {
    favorite: { add: 'Favorite', done: 'Added to your favorites.', undone: 'Removed from your favorites.', path: '<path d="M12 20.5S3.500 15.500 3.500 9.300A4.700 4.700 0 0 1 12 6.600a4.700 4.700 0 0 1 8.500 2.700c0 6.200-8.500 11.200-8.500 11.200z"/>' },
    wish: { add: 'Wish list', done: 'Added to your wish list.', undone: 'Removed from your wish list.', path: '<path d="M6 3.500h12v17l-6-4.500-6 4.500z"/>' }
  };
  let saves = [];
  const isSaved = (spot, kind) => saves.some(x => x.spot === spot && x.kind === kind);
  async function saveBar(spot) {
    const el = $('save'); if (!el || !api) return;
    let n; try { n = await api.saveCounts(spot) } catch { return } // setup/saved-dives.sql hasn't been run yet
    if (!n || !el.isConnected) return;
    const people = x => `${x} ${x === 1 ? 'person' : 'people'}`;
    el.innerHTML = Object.entries(MARKS).map(([k, m]) => { const on = isSaved(spot, k); return `<button type="button" data-kind="${k}" aria-pressed="${on}" aria-label="${m.add}, saved by ${people(n[k])}" data-tip="${m.add}"><svg class="li" viewBox="0 0 24 24" aria-hidden="true">${m.path}</svg><span class="n">${n[k]}</span></button>` }).join('') + '<p role="status"></p>';
    el.hidden = false;
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      const k = b.dataset.kind;
      needMe(async () => {
        const was = isSaved(spot, k); b.disabled = true;
        try { await (was ? api.unsave(spot, k) : api.save(spot, k)) }
        catch (x) { if (!/duplicate|unique/i.test(x.message)) { b.disabled = false; el.querySelector('p').textContent = oops(x); return } }
        await showSaved(); if ($('save') === el) { await saveBar(spot); el.querySelector(`[data-kind=${k}]`)?.focus({ focusVisible: false }); el.querySelector('p').textContent = was ? MARKS[k].undone : MARKS[k].done }
      });
    };
  }
  async function showSaved() {
    const el = $('saved-list');
    if (!api.me()?.name) { saves = []; el.innerHTML = '<p>Sign in or create a free account to save dives.</p>'; return }
    try { saves = await api.saves(); $('saved-link').hidden = false } catch { el.innerHTML = '<p>We can’t load your saved dives right now. Try again later.</p>'; return }
    el.innerHTML = [['favorite', 'Favorites', 'No favorites yet. Open a dive spot and pick the heart.'], ['wish', 'Wish list', 'Nothing here yet. Open a dive spot and add it to your wish list.']].map(([k, title, none]) => {
      const list = saves.filter(x => x.kind === k).map(x => byId.get(x.spot)).filter(Boolean);
      return `<h2>${title}</h2>${list.length ? `<ul class="spots picks">${list.map(s => `<li><a href="#${s.id}">${icon(s.type)}<span><b>${esc(s.name)}</b><small>${esc(s.near)}</small></span></a><button type="button" data-spot="${s.id}" data-kind="${k}" aria-label="Remove ${esc(s.name)}">Remove</button></li>`).join('')}</ul>` : `<p>${none}</p>`}`;
    }).join('');
  }
  $('saved-list').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    b.disabled = true;
    try { await api.unsave(b.dataset.spot, b.dataset.kind); await showSaved() } catch { b.disabled = false; b.textContent = 'Try again' }
  };

  // ---- dive log: private to the diver, who can also share a dive as a review ----
  const logbox = $('logbox'), logForm = $('log-form');
  let dives = [], editing = null;
  $('log-stars').insertAdjacentHTML('beforeend', [1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="stars" value="${n}"><span>${n}</span></label>`).join(''));
  const span = m => m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
  // Somewhere new, near the last dive they logged
  function nextDive() {
    const done = new Set(dives.map(d => d.spot)), last = dives.map(d => byId.get(d.spot)).find(Boolean), near = last ? easySpots([last], done) : [];
    if (near.length) ideas('ideas-log', 'Where to next?', `Easier dives near ${last.name} that aren’t in your log yet.`, near);
    else ideas('ideas-log', 'Where to next?', 'These are good for newer divers and snorkelers.', ['blue-heron-bridge', 'alexander-springs', 'copenhagen'].filter(i => !done.has(i)).map(i => byId.get(i)));
  }
  async function showLog() {
    try { await fillLog() } finally { nextDive() }
  }
  async function fillLog() {
    const list = $('dives'), me = api.me();
    $('log-sum').textContent = '';
    if (!me?.name) { dives = []; list.innerHTML = '<li class="none"><p>Sign in or create a free account to start your log.</p></li>'; return }
    try { dives = await api.dives() } catch { list.innerHTML = '<li class="none"><p>We can’t load your log right now. Refresh to try again.</p></li>'; return }
    const mins = dives.reduce((a, d) => a + (d.minutes || 0), 0), deep = Math.max(0, ...dives.map(d => d.depth || 0));
    $('log-sum').innerHTML = dives.length ? `<b>${dives.length} ${dives.length === 1 ? 'dive' : 'dives'}</b>${mins ? `, ${span(mins)} underwater` : ''}${deep ? `, deepest ${deep} ft` : ''}` : '';
    list.innerHTML = dives.length ? dives.map(d => {
      const s = byId.get(d.spot), facts = [d.depth && `${d.depth} ft deep`, d.minutes && span(d.minutes), d.buddy && `with ${d.buddy}`].filter(Boolean).join(', ');
      return `<li data-id="${esc(d.id)}"><p class="when">${longDay(d.day)}<span>${d.day.slice(0, 4)}</span></p><div><h3>${s ? `${icon(s.type)}<a href="#${esc(d.spot)}">${esc(s.name)}</a>` : esc(d.place || 'Dive spot')}</h3>${facts ? `<p>${esc(facts)}</p>` : ''}${d.stars ? `<p>${stars(d.stars)}</p>` : ''}${d.notes ? `<p>${esc(d.notes)}</p>` : ''}</div><p class="acts"><button type="button" data-do="edit">Edit</button><button type="button" data-do="unlog">Remove</button></p></li>`;
    }).join('') : '<li class="none"><p>No dives yet. Log your first one.</p></li>';
  }
  $('dives').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = dives.find(x => String(x.id) === b.closest('li').dataset.id);
    if (b.dataset.do === 'edit') openLog(d.spot, d);
    else sure(b, 'Tap again to remove', async () => { await api.unlog(d.id); showLog() });
  };
  function openLog(spot, d = null) {
    editing = d?.id ?? null; logForm.reset(); $('log-msg').textContent = '';
    const s = byId.get(spot), all = [...FEATURED, ...(s && !FEATURED.includes(s) ? [s] : [])].sort((a, b) => a.name.localeCompare(b.name));
    $('log-spot').innerHTML = `<option value="">Somewhere else in the world</option>${all.map(x => `<option value="${x.id}">${esc(x.name)}, ${esc(x.near)}</option>`).join('')}`;
    $('log-spot').value = s ? s.id : d ? '' : 'blue-heron-bridge';
    $('log-title').textContent = d ? 'Edit this dive' : 'Log a dive'; $('log-day').max = local(new Date()); $('log-day').value = d?.day || local(new Date());
    if (d) { $('log-place').value = d.place || ''; $('log-buddy').value = d.buddy || ''; $('log-depth').value = d.depth || ''; $('log-mins').value = d.minutes || ''; $('log-notes').value = d.notes || ''; if (d.stars) logForm.elements.stars.value = d.stars }
    logSpot(); logbox.showModal(); logbox.scrollTop = 0;
  }
  // Reviews belong to spots on our map, and one is enough per dive, so only a new dive at a known spot offers it
  function logSpot() { const other = !$('log-spot').value; $('log-other').hidden = !other; $('log-any').hidden = other; $('log-place').required = other; $('log-share').hidden = other || editing !== null; if (other) $('log-review').checked = false }
  $('log-spot').onchange = logSpot;
  $('log-new').onclick = () => needMe(() => openLog());
  logForm.onsubmit = e => { e.preventDefault(); busy(logForm, $('log-msg'), async () => {
    const spot = $('log-spot').value || null, stars = +logForm.elements.stars.value || null, notes = $('log-notes').value.trim(), share = $('log-review').checked;
    if (share && (!stars || notes.length < 10)) { $('log-msg').textContent = 'To post a review, pick a rating and write at least 10 characters in your notes.'; return }
    if (!spot && !$('log-place').value.trim()) { $('log-msg').textContent = 'Add the name of the spot.'; return }
    await api.logDive({ spot, place: spot ? null : $('log-place').value.trim(), day: $('log-day').value, depth: +$('log-depth').value || null, minutes: +$('log-mins').value || null, buddy: $('log-buddy').value.trim(), notes, stars }, editing);
    let told = editing === null ? 'Saved to your log.' : 'Your changes are saved.';
    if (share) try { await api.review({ target: 'spot:' + spot, stars, body: notes }); told = 'Saved to your log, and your review is posted.' } catch (x) { told = /duplicate|unique/i.test(x.message) ? 'Saved to your log. You already reviewed this spot, so we kept your first review.' : 'Saved to your log, but the review didn’t post. You can add it on the spot’s page.' }
    logbox.close(); await showLog(); $('log-sum').insertAdjacentHTML('beforeend', `<span>${told}</span>`);
    const here = document.querySelector('#local .spot-rev'), at = document.querySelector('#local .log-here');
    if (at) at.querySelector('p').innerHTML = `${told} <a href="#log">See my log</a>`;
    if (here && share && at.dataset.spot === spot) reviews(here, 'spot:' + spot);
  }) };

  // ---- dive shops and charters ----
  const AREAS = { keys: 'Florida Keys', southeast: 'Southeast coast', gulf: 'Gulf coast', central: 'Central and Space Coast', north: 'North Florida', panhandle: 'Panhandle' };
  let shops = [], cap = 24, near = null, area = '', said = new Set();
  const phone = p => p && `<a href="tel:+1${p}">${line('phone')}${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}</a>`;
  const card = (s, away) => `<li><details data-shop="${s.id}"><summary><b>${esc(s.name)}</b><span>${s.kind === 'c' ? 'Charters and tours' : 'Dive shop'}${s.teaches ? ' with training' : ''}${away === undefined ? '' : `, ${esc(s.city)}, ${away < 10 ? away.toFixed(1) : Math.round(away)} miles away`}</span></summary>
    ${said.has(s.id) ? '<p class="unsure">Divers say this place may have closed. Call before you go.</p>' : s.unsure ? '<p class="unsure">We couldn’t confirm this place is still open. Call before you go.</p>' : ''}<p class="host">${line('pin')}<span>${esc(s.address)}, ${esc(s.city)}</span></p>${s.teaches ? `<p class="host">${line('cap')}<span>Listed as teaching scuba. Ask about courses and prices.</span></p>` : ''}<p class="links">${[phone(s.phone), s.web && `<a href="${esc(s.web)}">${line('web')}Website</a>`].filter(Boolean).join('')}</p><div class="rev"></div>${api ? `<p class="gone"><button type="button" class="report" data-gone="${s.id}">${line('flag')}<span>Report as closed</span></button></p>` : ''}</details></li>`;
  document.addEventListener('toggle', e => {
    const d = e.target; if (!d.open || !d.dataset?.shop) return;
    const r = d.querySelector('.rev'); if (!r.childElementCount) { r.innerHTML = '<p>Loading reviews…</p>'; reviews(r, 'shop:' + d.dataset.shop) }
  }, true);
  const loaded = fetch('assets/data/shops.json').then(r => r.json()).then(rows => { shops = rows.map(([id, name, lat, lng, address, city, phone, web, kind, area, teaches, unsure]) => ({ id, name, lat, lng, address, city, phone, web, kind, area, teaches, unsure, text: `${name} ${city} ${kind === 'c' ? 'charter tour boat' : 'shop'}${teaches ? ' training lessons classes courses certification school' : ''}`.toLowerCase() })) });
  loaded.then(() => showShops()).catch(() => { $('shop-count').textContent = 'We can’t load dive shops right now. Refresh to try again.' });
  fetch('assets/data/shops-checked.json').then(r => r.json()).then(({ date }) => { $('shop-date').textContent = `This list matches their ${new Date(date + 'T12:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} update. ` }).catch(() => {});
  // Two different divers have to say a place closed before the note shows.
  api?.closedShops().then(ids => { if (ids?.length) { said = new Set(ids); loaded.then(() => { if (!document.querySelector('#shop-list details[open]')) showShops() }) } }).catch(() => {});
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-gone]'); if (!b) return;
    const t = b.querySelector('span') || b;
    needMe(() => { if (b.dataset.sure) { b.disabled = true; api.reportShop(b.dataset.gone).then(() => { t.textContent = 'Reported. Thank you.' }, x => { t.textContent = oops(x); b.disabled = false }) } else { b.dataset.sure = 1; t.textContent = 'Tap again to report as closed' } });
  });
  const closest = (s, max) => shops.map(x => [x, miles(s.lat, s.lng, x.lat, x.lng)]).filter(x => x[1] <= max).sort((a, b) => a[1] - b[1]);
  // Easier dive spots within 30 miles of the given places: our featured ones first, from different towns
  function easySpots(places, skip = new Set()) {
    const month = new Date().getMonth(), manatees = month > 9 || month < 3; // Blue Spring closes to divers then
    const far = s => Math.min(...places.map(p => miles(s.lat, s.lng, p.lat, p.lng)));
    const fit = [...byId.values()].filter(s => s.level !== 'advanced' && !s.cave && !skip.has(s.id) && !(manatees && s.id === 'blue-spring')).map(s => [s, far(s), FEATURED.includes(s) ? 0 : 1]).filter(x => x[1] <= 30)
      .sort((a, b) => a[2] - b[2] || (places.length > 1 ? (a[0].level === 'snorkel' ? 0 : 1) - (b[0].level === 'snorkel' ? 0 : 1) : 0) || a[1] - b[1]).map(x => x[0]);
    const towns = new Set(), first = fit.filter(s => !towns.has(s.near) && towns.add(s.near));
    return [...first, ...fit.filter(s => !first.includes(s))].slice(0, 3);
  }
  function showShops() {
    const q = $('shop-q').value.toLowerCase().trim(), kind = $('shop-kind').value, learn = kind === 't', pick = !near && !area && !q && !learn;
    const fits = x => (!kind || (learn ? x.teaches : x.kind === kind)) && q.split(/\s+/).every(w => x.text.includes(w));
    $('areas').hidden = !pick; $('shop-bar').hidden = pick; $('train-note').hidden = !learn;
    if (pick) {
      $('areas').querySelector('ul').innerHTML = Object.entries(AREAS).map(([k, n]) => { const c = shops.filter(x => x.area === k && fits(x)).length; return `<li><button type="button" data-area="${k}"><b>${n}</b><span>${c} ${c === 1 ? 'place' : 'places'}</span></button></li>` }).join('');
      $('shop-count').textContent = ''; $('shop-list').innerHTML = ''; $('shop-more').hidden = $('ideas-shops').hidden = true;
      return;
    }
    const list = (near ? closest(near, 60) : shops.filter(x => !area || x.area === area).map(x => [x])).filter(([x]) => fits(x));
    $('shop-title').textContent = near ? `Near ${near.name}` : area ? AREAS[area] : learn && !q ? 'Training and certification' : 'Search results';
    $('shop-count').textContent = list.length ? `${list.length} ${list.length === 1 ? 'place' : 'places'}${near ? ' within 60 miles, nearest first' : ''}` : 'No matches. Try a nearby town or fewer words.';
    $('shop-list').className = near ? 'shops' : 'shops towns';
    if (near) $('shop-list').innerHTML = list.slice(0, cap).map(([x, d]) => card(x, d)).join('');
    else { // grouped by town
      const towns = new Map(); list.forEach(([x]) => towns.set(x.city, [...towns.get(x.city) || [], x]));
      $('shop-list').innerHTML = [...towns].sort((a, b) => a[0].localeCompare(b[0])).map(([t, xs]) => `<li><h3>${esc(t)}</h3><ul>${xs.map(x => card(x)).join('')}</ul></li>`).join('');
    }
    $('shop-more').hidden = !near || list.length <= cap;
    const around = near ? [near] : list.slice(0, 60).map(x => x[0]);
    ideas('ideas-shops', 'Dive spots nearby', 'Easier dives within 30 miles.', around.length && !(learn && !q) ? easySpots(around, new Set([near?.id])) : []);
  }
  $('shop-q').oninput = $('shop-kind').oninput = () => { cap = 24; if ($('shop-q').value.trim() && area) area = ''; showShops() };
  $('shop-more').onclick = () => { cap += 24; showShops() };
  $('shop-all').onclick = () => { near = null; area = ''; $('shop-q').value = ''; if ($('shop-kind').value === 't') $('shop-kind').value = ''; showShops(); $('areas').querySelector('button').focus() };
  $('learn').onclick = () => { $('shop-kind').value = 't'; showShops(); $('shop-title').focus() };
  $('areas').onclick = e => { const b = e.target.closest('[data-area]'); if (b) { area = b.dataset.area; showShops(); $('shop-title').focus() } };

  // ---- called when a dive spot opens ----
  function panel(s, el) {
    el.innerHTML = `<section><h3>Dive shops and charters nearby</h3><ul class="shops"></ul><p><a href="#shops">See everything near ${esc(s.name)}</a></p></section><section><h3>Diver reviews</h3><div class="spot-rev"></div></section>${api ? `<section class="log-here" data-spot="${s.id}"><h3>Dived here?</h3><p role="status">Add it to your private dive log.</p><button type="button">Log this dive</button></section>` : ''}`;
    if (api) el.querySelector('.log-here button').onclick = () => needMe(() => openLog(s.id));
    el.querySelector('a[href="#shops"]').onclick = () => { near = s; area = ''; cap = 24; $('shop-q').value = ''; $('shop-kind').value = ''; showShops() };
    loaded.then(() => { const c = closest(s, 60).slice(0, 3); el.querySelector('.shops').innerHTML = c.length ? c.map(([x, d]) => card(x, d)).join('') : '<li>None listed within 60 miles.</li>' }).catch(() => {});
    reviews(el.querySelector('.spot-rev'), 'spot:' + s.id); saveBar(s.id);
  }

  function refresh() {
    const name = api.me()?.name;
    sign.innerHTML = name ? `<span>${esc(name)}</span><svg class="li" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>` : 'Sign in';
    menu.hidden = true;
    if (name) { sign.setAttribute('aria-expanded', false); sign.setAttribute('aria-controls', 'me-menu'); sign.setAttribute('aria-label', `${name}, your menu`) }
    else ['aria-expanded', 'aria-controls', 'aria-label'].forEach(a => sign.removeAttribute(a));
    showTrips().then(showInbox); showLog();
    showSaved().then(() => { const at = document.querySelector('#local .log-here'); if (at) saveBar(at.dataset.spot) });
    // Signing in or out changes whether a review form belongs on the open dive spot. Leave it alone if someone is writing.
    const here = document.querySelector('#local .spot-rev'), at = document.querySelector('#local .log-here');
    if (here && at && !here.querySelector('textarea')?.value) reviews(here, 'spot:' + at.dataset.spot);
    if (choosing && api.me()) { if ($('step-email').dataset.mode !== 'pass') step('pass'); if (!box.open) box.showModal(); return }
    if (name && box.open && $('step-email').dataset.mode !== 'note') { after = null; box.close() }
    // Only ask in the tab they're looking at
    if (api.me() && !name && !document.hidden) { step('name'); if (!box.open) box.showModal() }
  }
  // Changing an email can take two links. After the first one, say what's left.
  if (api && link.get('message')) {
    history.replaceState(null, '', location.pathname);
    step('note'); $('account-msg').textContent = 'That’s one address confirmed. Now press the link we sent to your other address.'; box.showModal();
  }
  // A link that is old or already used comes back with an error in the address
  if (api && /[#&]error(_code)?=/.test(location.hash)) {
    history.replaceState(null, '', location.pathname);
    api.ready.then(() => { step(api.me() ? 'note' : 'signin'); $('account-msg').textContent = 'That link is too old or was already used. Try signing in, or ask for a new link.'; if (!box.open) box.showModal() }).catch(() => {});
  }
  if (api) { api.ready.then(refresh).catch(() => { board.innerHTML = '<li>We can’t load the board right now. Refresh to try again.</li>' }); $('demo-note').hidden = $('log-demo').hidden = !cfg.demo }
  else { nextDive(); board.innerHTML = '<li>The buddy board opens soon.</li>'; $('dives').innerHTML = '<li class="none"><p>The dive log opens soon.</p></li>'; $('log-new').hidden = $('sign').hidden = $('post-trip').hidden = $('post-note').hidden = true; $('invite').open = true }
  return { panel, moreSpots: () => { if (api?.me()?.name) { showSaved(); showLog() } } };
};
