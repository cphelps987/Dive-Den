(() => {
  const FEATURED = window.SITES, $ = id => document.getElementById(id);
  // Everything on the map: the featured spots, then Florida's public reef records once they load.
  let SITES = FEATURED;
  const byId = new Map(FEATURED.map(s => [s.id, s]));
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const TYPES = { spring: ['Springs', 'Spring'], wreck: ['Wrecks', 'Wreck'], reef: ['Reefs', 'Reef'], shore: ['Shore dives', 'Shore dive'], artificial: ['Artificial reefs', 'Artificial reef'] };
  const LEVELS = { snorkel: 'Snorkelers and beginners', open: 'Open Water', advanced: 'Advanced' };
  const ICONS = {
    spring: '<path d="M12 4c3.6 4.300 5.500 7 5.500 9.700a5.500 5.500 0 0 1-11 0C6.500 11 8.400 8.300 12 4z"/>',
    wreck: '<path d="M4 13h16l-2.500 5.500h-11zM11 5h2v7h-2zM14 7l4 5h-4z"/>',
    reef: '<path d="M11 20v-5L6 11V7h2v3l3 2.300V4h2v6l3-2V5h2v4l-5 3.600V20z"/>',
    artificial: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 5.700L7.400 8.300 12 10.900l4.600-2.600zM6 10v5.300l5 2.800v-5.300zM18 10l-5 2.800v5.300l5-2.800z"/>',
    shore: '<path d="M3 9c3-3 6-3 9 0s6 3 9 0v3c-3 3-6 3-9 0s-6-3-9 0zM3 15c3-3 6-3 9 0s6 3 9 0v3c-3 3-6 3-9 0s-6-3-9 0z"/>'
  };
  const icon = t => `<svg class="ic ${t}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[t]}</svg>`;
  const depth = s => s.max === null ? `From ${s.min} ft` : s.min ? `${s.min} to ${s.max} ft` : `To ${s.max} ft`;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } }
  };

  // ---- map ----
  const map = L.map('map', { zoomControl: false, attributionControl: false, minZoom: 5, maxZoom: 12, zoomSnap: .25, maxBounds: [[22.8, -90], [32.6, -78]], scrollWheelZoom: false, zoomAnimation: !calm, fadeAnimation: !calm });
  L.control.zoom({ position: 'topright' }).addTo(map);
  map.on('focus click', () => map.scrollWheelZoom.enable());
  map.on('blur mouseout', () => map.scrollWheelZoom.disable());
  L.geoJSON(window.COAST, { interactive: false, style: { color: '#8a7a45', weight: 1, fillColor: '#efdfae', fillOpacity: 1 } }).addTo(map);
  [['Gulf', 27.6, -84.9], ['Atlantic', 28.9, -79.9]].forEach(([t, a, b]) => L.marker([a, b], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'sea', html: t, iconSize: [120, 20] }) }).addTo(map));
  [['Tallahassee', 30.44, -84.28, 1], ['Orlando', 28.54, -81.38, 1], ['Tampa', 27.95, -82.46], ['Miami', 25.77, -80.25, 1], ['Naples', 26.14, -81.79]].forEach(([t, a, b, left]) => L.marker([a, b], { interactive: false, keyboard: false, icon: L.divIcon({ className: left ? 'town left' : 'town', html: `<i></i>${t}`, iconSize: [90, 16], iconAnchor: [left ? 86 : 4, 8] }) }).addTo(map));

  const cluster = L.markerClusterGroup({
    maxClusterRadius: 42, showCoverageOnHover: false, animate: !calm, spiderfyDistanceMultiplier: 1.4,
    iconCreateFunction: c => { const n = c.getChildCount(), w = n > 99 ? 48 : n > 9 ? 42 : 36; return L.divIcon({ className: 'bunch', html: `<b>${n}</b>`, iconSize: [w, w] }) }
  }).addTo(map);
  const pin = (s, on) => L.divIcon({ className: `pin ${s.type}${on ? ' on' : ''}`, html: icon(s.type), iconSize: [32, 32] });
  const marks = {};
  const addMark = s => {
    marks[s.id] = L.marker([s.lat, s.lng], { icon: pin(s), title: s.name, alt: `${s.name}, ${TYPES[s.type][1]}` }).on('click', () => open(s.id));
  };
  SITES.forEach(addMark);

  // ---- filters and list ----
  const on = new Set(Object.keys(TYPES));
  // Buttons that narrow the map to one kind of dive, whatever type of spot it is
  const ONLY = {
    drift: { label: 'Drift dives', test: s => s.drift, icon: '<path d="M3 7h9V4l6 4.500-6 4.500v-3H3zM6 16h9v-2l5 3.500-5 3.500v-2H6z"/>' },
    cavern: { label: 'Caverns and caves', test: s => s.overhead, icon: '<path fill-rule="evenodd" d="M2 21V11a10 9 0 0 1 20 0v10h-5v-7a5 5 0 0 0-10 0v7z"/>', note: 'Caves need special training, and so do most caverns. An Open Water card isn’t enough. <a href="#caves">Read this first</a>' },
    hunt: { label: 'Hunting spots', test: s => canHunt(s), icon: '<path d="M4.500 21L3 19.500 14.500 8 13 6.500 21 3l-3.500 8L16 9.500z"/>', note: huntNote }
  };
  const only = new Set();
  // Hunting seasons, for today until they pick trip dates. Every spot stays on the map, so people can plan ahead.
  let quarry = '';
  const florida = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const gulfSide = s => ['gulf', 'panhandle'].includes(s.region);
  const rowsFor = (c, s) => c.slice(4).filter(([where]) => where === 'Gulf' ? gulfSide(s) : where === 'Atlantic and Keys' ? !gulfSide(s) : true);
  const huntDays = () => trip?.dated ? Array.from({ length: trip.n }, (_, i) => plusDays(trip.start, i)) : [florida()];
  const SAY = { open: 'Open', closed: 'Closed', part: 'Open some days', ask: 'Not set yet' };
  function status(c, s) {
    const each = huntDays().map(d => rowsFor(c, s).map(r => season(r[2], d))), open = each.filter(x => x.includes(true)).length;
    return each.some(x => x.includes(null)) ? 'ask' : open === each.length ? 'open' : open ? 'part' : 'closed';
  }
  const tag = k => `<i class="tag ${k}">${SAY[k]}</i>`;
  function huntWhen() {
    const d = huntDays(), short = t => day(t).replace(/^\w+, /, '');
    return !trip?.dated ? 'today' : d.length > 1 ? `${short(d[0])} to ${short(d.at(-1))}` : short(d[0]);
  }
  function huntNote() {
    const rules = 'Bans and federal seasons can differ, so <a href="#hunt">check the rules</a> before you go.', c = CATCH.find(x => x[0] === quarry);
    if (!c) return `These are spots where we don’t know of a hunting ban. Pick a spot to see what’s in season there. ${rules}`;
    return `<b>${c[0]}.</b> ${c.slice(4).map(r => `${r[0]}: ${r[1].startsWith('Closed') ? r[1].toLowerCase().replace('sept', 'Sept') : r[1] === 'All year' ? 'all year' : r[1]}.`).join(' ')} The list shows if it’s open or closed ${trip?.dated ? 'for your trip, ' : ''}${huntWhen()}. ${rules}`;
  }
  function huntHere(s) {
    const at = $('in-season'); if (!at) return;
    const late = huntDays().at(-1) >= RECHECK;
    at.innerHTML = `<h3>What’s in season here</h3><p>${trip?.dated ? `For your trip, <b>${huntWhen()}</b>.` : `<b>Today.</b> Planning ahead? <button type="button" id="hunt-date">Pick your trip dates</button> to check them.`}</p>
      <ul>${CATCH.map(c => { const k = status(c, s); return `<li class="${k}"><b>${c[0]}</b>${tag(k)}<small>${rowsFor(c, s).map(r => r[1]).join(', and ')}</small></li>` }).join('')}</ul>
      <p class="fine">${late ? `We can’t confirm seasons after ${new Date(plusDays(RECHECK, -1) + 'T12:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} yet, so check with Florida Fish and Wildlife closer to your trip. ` : ''}These are state seasons. We don’t know of a hunting ban here, but bans and federal seasons can differ. <a href="#hunt">See limits and rules</a></p>`;
    const b = $('hunt-date'); if (b) b.onclick = () => { $('days').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }); $('trip-start')?.focus({ preventScroll: true }) };
  }
  // Their dates changed: update the open spot, the list and the note
  function huntDates() {
    const s = byId.get(current); if (s) huntHere(s);
    if (only.has('hunt')) { onlyNote(); if (quarry) list() }
  }
  function onlyNote() {
    $('only-note').innerHTML = [...only].map(x => ONLY[x].note).filter(Boolean).map(n => `<p>${typeof n === 'function' ? n() : n}</p>`).join('');
  }
  function setOnly(k, yes) {
    yes ? only.add(k) : only.delete(k); $(k + '-only').setAttribute('aria-pressed', yes);
    if (k === 'hunt') { $('hunt-for').hidden = !yes; if (!yes) $('quarry').value = quarry = '' }
    onlyNote();
  }
  $('types').innerHTML = Object.entries(TYPES).map(([k, [many]]) => `<button type="button" id="type-${k}" data-t="${k}" aria-pressed="true">${icon(k)}${many}</button>`).join('');
  $('only').innerHTML = '<span id="only-label">Show only</span>' + Object.entries(ONLY).map(([k, o]) => `<button type="button" id="${k}-only" data-only="${k}" aria-pressed="false"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${o.icon}</svg>${o.label}</button>`).join('');
  let shown = SITES, current = null, limit = 60, onlyTrip = false;
  const words = s => s.words ??= [s.name, s.near, TYPES[s.type].join(' '), $('region').querySelector(`[value=${s.region}]`).textContent, LEVELS[s.level], s.drift ? 'drift dive' : '', s.overhead ? 'cavern cave' : '', s.about].join(' ').toLowerCase().replace(/’/g, "'");

  // Leaflet ignores a new view while it's still zooming, so go there once it has finished
  let zooming = false, refit = false;
  map.on('zoomstart', () => { zooming = true });
  map.on('zoomend', () => { zooming = false; if (refit) { refit = false; setTimeout(fit) } });
  function fit() {
    if (zooming) { refit = true; return }
    const pts = shown.map(s => [s.lat, s.lng]);
    if (!pts.length || pts.length === SITES.length) map.fitBounds([[24.3, -87.7], [31, -79.8]], { padding: [8, 8] });
    else map.fitBounds(pts, { padding: [44, 44], maxZoom: 10 });
  }
  // The list only has the spots you can see on the map right now
  let here = SITES;
  function look() {
    if (!map.getSize().x || onlyTrip) return;
    const box = map.getBounds(), now = shown.filter(s => box.contains([s.lat, s.lng]));
    if (now.length === here.length && now.every((s, i) => s === here[i])) return;
    here = now; limit = 60; count(); list(); if (!current) $('side').scrollTop = 0;
  }
  function count() {
    const n = here.length, part = n < shown.length, spots = `${n.toLocaleString('en-US')} ${part ? '' : 'dive '}${n === 1 ? 'spot' : 'spots'}`;
    $('count').textContent = !shown.length ? 'No spots match. Try fewer filters.' : !n ? 'No spots here. Move the map or zoom out.' : part ? `${spots} on this part of the map` : spots;
    $('all-spots').hidden = !part;
  }
  map.on('moveend', look);
  function list() {
    $('list').innerHTML = here.slice(0, limit).map(s => `<li><a href="#${s.id}">${icon(s.type)}<span><b>${esc(s.name)}</b><small>${esc(s.near)}</small></span>${quarry ? tag(status(CATCH.find(c => c[0] === quarry), s)) : ''}<em>${depth(s)}</em></a></li>`).join('');
    $('more').hidden = here.length <= limit; markList();
  }
  $('more').onclick = () => { const at = limit; limit += 100; list(); $('list').children[at].querySelector('a').focus() };
  const NOTAKE = ['christ-statue', 'molasses-reef', 'alligator-reef', 'sombrero-reef', 'looe-key', 'sand-key']; // sanctuary preservation areas
  function filter(move = true) {
    limit = 60;
    const q = $('q').value.trim().toLowerCase().replace(/’/g, "'").split(/\s+/).filter(Boolean), r = $('region').value, l = $('level').value;
    shown = SITES.filter(s => on.has(s.type) && [...only].every(k => ONLY[k].test(s)) && (!r || s.region === r) && (!l || s.level === l) && q.every(w => words(s).includes(w)));
    cluster.clearLayers(); cluster.addLayers(shown.filter(s => s.id !== current).map(s => marks[s.id]));
    onlyTrip = false; here = shown; count(); list();
    if (move) fit(); else look();
  }
  $('all-spots').onclick = () => filter();
  function close(focus) {
    if (current) { // put the chosen pin back in its group
      const m = marks[current], s = byId.get(current);
      m.remove(); m.setIcon(pin(s)); if (shown.includes(s)) cluster.addLayer(m);
    }
    const was = current; current = null;
    if (onlyTrip) filter(false);
    $('detail').hidden = true; markList();
    if (focus && was) document.querySelector(`#list a[href="#${was}"]`)?.focus({ preventScroll: true });
  }
  // Show which spot is open in the list beside the map
  function markList() {
    $('list').querySelector('[aria-current]')?.removeAttribute('aria-current');
    const a = current && $('list').querySelector(`a[href="#${current}"]`); if (!a) return;
    a.setAttribute('aria-current', 'true');
    const box = $('side'), top = a.offsetTop - box.offsetTop; if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - a.offsetHeight) box.scrollTop = top - box.clientHeight / 3;
  }

  const miles = (a, b, c, d) => { const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 7918 * Math.asin(Math.sqrt(h)) };
  // Up to five spots within 15 miles: our featured ones first, then the closest public reefs.
  function closeBy(s) {
    const seen = new Set([s.name.toLowerCase()]), fresh = ([x]) => { const n = x.name.toLowerCase(); return !seen.has(n) && seen.add(n) };
    const all = SITES.filter(x => x !== s).map(x => [x, miles(s.lat, s.lng, x.lat, x.lng)]).filter(x => x[1] <= 15).sort((a, b) => a[1] - b[1]).filter(fresh);
    const best = all.filter(([x]) => FEATURED.includes(x)).slice(0, 3), rest = all.filter(([x]) => !FEATURED.includes(x));
    const picks = best.concat(rest.slice(0, 5 - best.length)).sort((a, b) => a[1] - b[1]);
    $('close-by').innerHTML = picks.length ? `<h3>Dive spots close by</h3><ul class="spots picks">${picks.map(([x, d]) => `<li><a href="#${x.id}">${icon(x.type)}<span><b>${esc(x.name)}</b><small>${TYPES[x.type][1]}, ${d < .1 ? 'under 0.1' : d < 10 ? d.toFixed(1) : Math.round(d)} miles away</small></span><em>${depth(x)}</em></a></li>`).join('')}</ul>` : '';
  }
  // ---- plan a trip of one to seven days from one spot ----
  // Either we recommend dives, or people type their own. Recommendations start at two dives a day, like
  // most boat trips, and go up to MOST: the others are close to the day's first, and deeper ones go first.
  const ORDER = ['snorkel', 'open', 'advanced'];
  const MOST = 4;
  let trip = null;
  // Is the dive this trip starts from past what they picked? Caves need a yes of their own.
  const rank = l => ORDER.indexOf(l), tooHard = () => trip.base.cave ? !trip.certified : rank(trip.base.level) > rank(trip.level);
  const deepest = s => s.max ?? s.min;
  function tripPool(s, level, reach) {
    const wet = s.type === 'spring', seen = new Set([s.name.toLowerCase()]);
    return SITES.filter(x => x !== s && !x.cave && (x.type === 'spring') === wet && ORDER.indexOf(x.level) <= ORDER.indexOf(level) && (FEATURED.includes(x) || !/unnamed|^[a-z]{2} ?-?\d/i.test(x.name)))
      .map(x => [x, miles(s.lat, s.lng, x.lat, x.lng)]).filter(x => x[1] <= reach).sort((a, b) => a[1] - b[1]).map(x => x[0])
      .filter(x => { const n = x.name.toLowerCase(); return !seen.has(n) && seen.add(n) });
  }
  function fillTrip() {
    const without = tooHard(); // they asked for easier dives instead of this one
    const days = trip.n, reach = Math.min(75, 15 * days), s = trip.base, pool = tripPool(s, trip.level, reach), used = new Set([s]);
    const near = (from, max) => { // the nearest unused featured spot, or else the nearest wreck or reef
      const free = pool.filter(x => !used.has(x)).map(x => [x, miles(from.lat, from.lng, x.lat, x.lng)]).filter(x => x[1] <= max).sort((a, b) => a[1] - b[1]);
      return (free.find(([x]) => FEATURED.includes(x)) || free.find(([x]) => x.type === 'wreck') || free[0])?.[0];
    };
    trip.days = [];
    for (let d = 0; d < days; d++) {
      const one = d || without ? near(s, reach) : s; if (one) used.add(one);
      if (!one && !trip.days.length) return false;
      const first = one || trip.days[d % Math.max(1, trip.days.length)][0], today = [first];
      for (let x; today.length < trip.per && (x = near(first, 8)); used.add(x)) today.push(x);
      for (let k = 0; today.length < trip.per; k++) today.push(today[k]); // nothing else close by, so dive the same spots again
      trip.days.push(today.sort((a, b) => deepest(b) - deepest(a)));
    }
    return true;
  }
  const plusDays = (t, n) => { const d = new Date(t + 'T12:00'); d.setDate(d.getDate() + n); return local(d) };
  function tripDays(s) {
    const level = s.level === 'snorkel' ? 'open' : s.level;
    const keep = trip?.planned && trip.days.flat().includes(s); // looking at one of the trip's own spots keeps the plan
    if (!keep) trip = { base: s, n: trip?.n || 2, per: trip?.per || 2, mode: 'us', planned: false, level, start: trip?.start || local(soon), dated: !!trip?.dated, days: [], own: [[s.name, '']] };
    const pick = (v, title, note) => `<label><input type="radio" name="trip-mode" value="${v}"${trip.mode === v ? ' checked' : ''}><span><b>${title}</b>${note}</span></label>`;
    $('days').innerHTML = `<h3 tabindex="-1">Plan a trip</h3>
      <form id="trip-form"><div class="modes" role="radiogroup" aria-label="How do you want to choose your dives?">${pick('us', 'Recommend dives for me', `Close to ${esc(trip.base.name)}`)}${pick('own', 'I’ll add my own', 'Type in the dives you already have in mind')}</div>
      <div class="trip-set"><div><label for="trip-start">First day</label><input id="trip-start" type="date" value="${trip.start}" min="${local(new Date())}" required></div>
      <div><label for="trip-n">How long</label><select id="trip-n">${['1 day', 'Weekend', '3 days', '4 days', '5 days', '6 days', 'Full week'].map((t, i) => `<option value="${i + 1}"${i + 1 === trip.n ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div id="trip-many"><label for="trip-per">Dives a day</label><select id="trip-per">${[1, 2, 3, 4].map(k => `<option${k === trip.per ? ' selected' : ''}>${k}</option>`).join('')}</select></div>
      <div id="trip-hard"><label for="trip-level">Dives up to</label><select id="trip-level">${ORDER.slice(1).map(k => `<option value="${k}"${k === trip.level ? ' selected' : ''}>${LEVELS[k]}</option>`).join('')}</select></div></div>
      <div id="trip-limit" role="status"></div><div id="trip-own"></div><button type="submit" class="go">Plan trip</button><p id="trip-msg" role="status"></p></form><div id="trip-plan" hidden></div>`;
    $('trip-form').onsubmit = e => { e.preventDefault(); planTrip() };
    drawOwn(); drawLimit();
    if (keep) drawTrip();
  }
  function drawLimit() {
    const s = trip.base, ask = trip.mode === 'us' && tooHard();
    $('trip-limit').innerHTML = !ask ? '' : `<div class="limit" tabindex="-1"><p><b>${s.cave ? `${esc(s.name)} is only for certified cave divers.` : `${esc(s.name)} is past the level you picked.`}</b> ${s.cave ? 'Is everyone on this trip cave certified?' : `It’s best for ${LEVELS[s.level]} divers, and you chose up to ${LEVELS[trip.level]}.`}</p>
      <p class="limit-acts"><button type="button" id="limit-up">${s.cave ? 'Yes, we’re all certified' : `Change to ${LEVELS[s.level]}`}</button><button type="button" id="limit-other">${s.cave ? 'No, show me other springs' : `Show me ${LEVELS[trip.level]} dives instead`}</button></p></div>`;
  }
  // The boxes for typing in dives: any name works, and names we know get their depth, distance and forecast
  function drawOwn() {
    const own = trip.mode === 'own', box = $('trip-own');
    $('trip-hard').hidden = $('trip-many').hidden = own; box.hidden = !own;
    if (!own) { box.innerHTML = ''; return }
    while (trip.own.length < trip.n) trip.own.push(['', '']);
    box.innerHTML = `<ol class="trip-days">${trip.own.slice(0, trip.n).map((dives, i) => `<li><h4>Day ${i + 1}</h4><div>${dives.map((v, j) => `<label for="own-${i}-${j}">Dive ${j + 1}</label><div class="combo"><input id="own-${i}-${j}" data-own="${i},${j}" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="names-${i}-${j}" maxlength="60" autocomplete="off" placeholder="Pick or type a dive spot" value="${esc(v)}"><div class="names" id="names-${i}-${j}" role="listbox" aria-label="Dive spots" hidden></div></div>`).join('')}</div>${dives.length < MOST ? `<button type="button" data-more="${i}">Add another dive</button>` : ''}</li>`).join('')}</ol>`;
  }
  // Our own list of names under each box, because some app windows never show the browser's built-in one
  const shut = () => $('detail').querySelectorAll('.names:not([hidden])').forEach(l => { l.hidden = true; l.previousElementSibling.setAttribute('aria-expanded', 'false'); l.previousElementSibling.removeAttribute('aria-activedescendant') });
  function names(input, all) {
    const s = trip.base, list = input.nextElementSibling, q = all ? '' : input.value.trim().toLowerCase(), far = x => miles(s.lat, s.lng, x.lat, x.lng);
    const near = SITES.filter(x => (FEATURED.includes(x) || far(x) <= 40) && x.name.toLowerCase().includes(q)).sort((a, b) => far(a) - far(b));
    const some = [...new Map(near.map(x => [x.name, x]).reverse()).values()].reverse().slice(0, 40);
    shut(); if (!some.length) return;
    list.innerHTML = some.map((x, k) => `<div role="option" id="${list.id}-${k}" aria-selected="false" data-name="${esc(x.name)}"><b>${esc(x.name)}</b><small>${esc(x.near)}, ${depth(x).toLowerCase()}</small></div>`).join('');
    list.hidden = false; list.scrollTop = 0; input.setAttribute('aria-expanded', 'true');
  }
  const choose = o => { const input = o.parentElement.previousElementSibling, [i, j] = input.dataset.own.split(','); input.value = trip.own[i][j] = o.dataset.name; shut() };
  $('detail').addEventListener('click', e => { if (e.target.dataset.own) names(e.target, true) });
  $('detail').addEventListener('mousedown', e => { if (e.target.closest('.names')) e.preventDefault() }); // keeps the box focused while scrolling or picking
  $('detail').addEventListener('click', e => { const o = e.target.closest('.names [role=option]'); if (o) choose(o) });
  $('detail').addEventListener('focusout', e => { if (e.target.dataset.own) shut() });
  $('detail').addEventListener('keydown', e => {
    if (e.key === 'Escape' && e.target.closest('.choose')) { const b = $('days').querySelector('[data-swap][aria-expanded=true]'); shutSwap(); b.focus() }
    if (!e.target.dataset.own) return;
    const list = e.target.nextElementSibling, now = list.querySelector('[aria-selected=true]');
    if (e.key === 'Escape') shut();
    if (e.key === 'Enter' && !list.hidden && now) { e.preventDefault(); choose(now) }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (list.hidden) return names(e.target, true);
      const o = e.key === 'ArrowDown' ? now ? now.nextElementSibling || now : list.firstElementChild : now?.previousElementSibling || now; if (!o) return;
      now?.setAttribute('aria-selected', 'false'); o.setAttribute('aria-selected', 'true'); o.scrollIntoView({ block: 'nearest' }); e.target.setAttribute('aria-activedescendant', o.id);
    }
  });
  // The form and the finished trip take turns in the same place
  function face() { $('trip-form').hidden = trip.planned; $('trip-plan').hidden = !trip.planned; $('days').querySelector('h3').textContent = trip.planned ? 'Your trip' : 'Plan a trip' }
  const toTop = () => { $('days').querySelector('h3').focus({ preventScroll: true }); $('days').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }) };
  function planTrip(easier) {
    const msg = $('trip-msg'); msg.textContent = '';
    if (trip.mode === 'us' && tooHard() && !easier) { $('trip-limit').firstElementChild.focus(); msg.textContent = 'Choose one of the options above first.'; return }
    if (trip.mode === 'us') { if (!fillTrip()) { msg.textContent = `We don’t have ${trip.base.cave ? 'another spring' : `any ${LEVELS[trip.level]} dives`} close by. Try a longer trip or pick another spot on the map.`; return } }
    else {
      const find = v => { const hits = SITES.filter(x => x.name.toLowerCase().replace(/’/g, "'") === v.toLowerCase().replace(/’/g, "'")); return hits.sort((a, b) => miles(trip.base.lat, trip.base.lng, a.lat, a.lng) - miles(trip.base.lat, trip.base.lng, b.lat, b.lng))[0] || { name: v, own: true } };
      const days = trip.own.slice(0, trip.n).map(d => d.map(v => v.trim()).filter(Boolean).map(find));
      if (!days.flat().length) { msg.textContent = 'Add at least one dive first.'; $('own-0-0').focus(); return }
      trip.days = days;
    }
    trip.first = trip.days.map(d => [...d]); // so a swapped dive can go back to the original
    trip.planned = true; trip.dated = true;
    drawTrip(); forecast(byId.get(current)); toTop();
  }
  // One set of dates drives the plan, the forecast and the trip form
  function setDates(start) {
    trip.start = start; trip.dated = true;
    if ($('trip-start').value !== start) $('trip-start').value = start;
    $('plan-date').value = start;
    if (trip.planned) drawTrip();
    forecast(byId.get(current));
  }
  // Swap: the closest spots that aren't in the trip yet, or anything they type
  function shutSwap() { $('days').querySelectorAll('.choose').forEach(x => x.remove()); $('days').querySelectorAll('[data-swap]').forEach(x => { x.textContent = 'add' in x.dataset ? 'Add a dive' : 'Swap'; x.setAttribute('aria-expanded', 'false') }) }
  function options(i, j) {
    const taken = new Set(trip.days.flat()), today = new Set(trip.days[i]), from = trip.days[i].find((x, k) => k !== j && !x.own) || trip.base;
    const all = [...(tooHard() ? [] : [trip.base]), ...tripPool(trip.base, trip.level, 75)], fresh = all.filter(x => !taken.has(x)); // once every spot is used, offer the other days' spots again
    return [from, (fresh.length ? fresh : all.filter(x => !today.has(x))).map(x => [x, miles(from.lat, from.lng, x.lat, x.lng)]).sort((a, b) => a[1] - b[1])];
  }
  // Surprise me: a random spot within 15 miles of the day's other dive, or one of the three closest if none are
  function pickAny(i, j) { const every = options(i, j)[1], other = every.filter(x => x[0] !== trip.first[i][j]), all = other.length ? other : every, close = all.filter(x => x[1] <= 15), from = close.length ? close : all.slice(0, 3); return from[Math.floor(Math.random() * from.length)][0] }
  function choices(at) {
    const [i, j] = at.split(',').map(Number), typed = $('swap-find').value.trim(), q = typed.toLowerCase(), [from, all] = options(i, j);
    $('take-any').hidden = !all.length;
    const has = ([x]) => x !== trip.first[i][j] && x.name.toLowerCase().includes(q), list = all.filter(has).slice(0, 30), taken = new Set(trip.days.flat());
    // harder dives are theirs to choose, but they're labeled and Surprise me never picks one
    const hard = [...(tooHard() && !trip.base.cave ? [trip.base] : []), ...tripPool(trip.base, 'advanced', 75)].filter(x => ORDER.indexOf(x.level) > ORDER.indexOf(trip.level) && !taken.has(x)).map(x => [x, miles(from.lat, from.lng, x.lat, x.lng)]).sort((a, b) => a[1] - b[1]).filter(has).slice(0, 15);
    const old = trip.first[i][j], back = old && old !== trip.days[i][j] && old.name.toLowerCase().includes(q); // the dive that was here first
    const row = ([x, d]) => `<li><button type="button" data-take="${x.id}">${icon(x.type)}<span><b>${esc(x.name)}</b><small>${TYPES[x.type][1]}, ${depth(x).replace(/^[A-Z]/, c => c.toLowerCase())}</small><small>${d < .1 ? 'Under 0.1' : d < 10 ? d.toFixed(1) : Math.round(d)} miles from ${esc(from.name)}</small></span></button></li>`;
    $('days').querySelector('.choose ul').innerHTML = (back ? `<li class="first"><button type="button" data-undo="${at}">${old.own ? '' : icon(old.type)}<span><b>${esc(old.name)}</b><small>Your original dive</small></span></button></li>` : '') + list.map(row).join('') + (hard.length ? `<li class="harder">Advanced dives nearby</li>${hard.map(row).join('')}` : '')
      + (typed && ![...list, ...hard, ...(back ? [[old]] : [])].some(([x]) => x.name.toLowerCase() === q) ? `<li><button type="button" id="take-own"><span><b>Use “${esc(typed)}”</b><small>Add it as your own dive</small></span></button></li>` : '') || '<li><p>No other spots close by. Type your own above.</p></li>';
  }
  const real = () => [...new Set(trip.days.flat())].filter(x => !x.own); // the dives we have on our map
  function drawTrip() {
    const box = $('trip-plan'), n = trip.days.length, us = trip.mode === 'us', NTH = ['First', 'Second', 'Third', 'Fourth']; face();
    const apart = d => {
      const k = d.filter(x => !x.own); if (d.length < 2 || k.length < d.length) return '';
      const gap = Math.max(...k.flatMap(a => k.map(b => miles(a.lat, a.lng, b.lat, b.lng))));
      return gap ? `${d.length > 2 ? 'Up to ' : ''}${gap < .1 ? 'Under 0.1' : gap < 10 ? gap.toFixed(1) : Math.round(gap)} miles apart`.replace('Up to Under', 'Under') : d.length > 2 ? 'Same spot each time' : 'Same spot twice';
    };
    const dive = (x, i, j) => `<li>${x.own ? `<div class="mine"><b>${esc(x.name)}</b><small>${NTH[j]} dive</small></div>` : `<a href="#${x.id}">${icon(x.type)}<span><b>${esc(x.name)}</b><small>${NTH[j]} dive, ${depth(x).replace(/^[A-Z]/, c => c.toLowerCase())}</small></span></a>`}<button type="button" data-swap="${i},${j}" aria-expanded="false" aria-label="Swap ${esc(x.name)} for another spot">Swap</button></li>`;
    box.innerHTML = `<p>${us ? `Our picks for ${n > 1 ? n + ' days' : 'one day'} near ${esc(trip.base.name)}` : 'The dives you chose'}. Swap any dive for another, or add more to a day.</p><ol class="trip-days">${trip.days.map((d, i) => `<li><h4>${n > 1 ? `Day ${i + 1}<small>${day(plusDays(trip.start, i))}</small>` : day(trip.start)}</h4><p class="trip-sky" data-day="${i}"></p>
        <ul class="spots">${d.map((x, j) => dive(x, i, j)).join('') || '<li class="none">No dives this day</li>'}${d.length < MOST ? `<li class="add"><button type="button" data-swap="${i},${d.length}" data-add aria-expanded="false"${n > 1 ? ` aria-label="Add a dive to day ${i + 1}"` : ''}>Add a dive</button></li>` : ''}</ul><p class="gap">${apart(d)}</p></li>`).join('')}</ol>
      <div class="trip-acts"><button type="button" class="go" id="trip-share">Find dive friends for this trip</button>${real().length ? '<button type="button" id="trip-map">See these on the map</button>' : ''}<button type="button" id="trip-edit">Change my trip</button></div>
      <p class="fine">Go over this with your boat or dive shop, who decide what’s safe that day.${trip.days.some(d => d.length > 2) ? ' With three or more dives in a day, plan each one with your dive computer and leave time at the surface in between.' : ''}${n > 1 ? ' Flying home? <a href="https://dan.org/health-medicine/health-resource/health-safety-guidelines/guidelines-for-flying-after-diving/">Divers Alert Network</a> suggests waiting at least 18 hours after several days of diving.' : ''}</p>`;
    const mine = trip;
    trip.days.forEach((d, i) => { const a = d.find(x => !x.own), el = box.querySelector(`[data-day="${i}"]`), date = plusDays(trip.start, i);
      if (!a) return;
      loadForecast(a).then(f => { const w = f.days.find(x => x.date === date); if (mine === trip && el.isConnected) el.textContent = w && w.high !== null ? `${w.sky}, ${Math.round(w.high)}°F, wind ${Math.round(w.wind)} kn${w.wave === null || a.type === 'spring' ? '' : `, waves ${feet(w.wave)} ft`}` : tooFar(date) }).catch(() => { if (el.isConnected) el.textContent = 'No forecast for this spot right now' }) });
  }
  $('detail').addEventListener('input', e => { if (e.target.id === 'swap-find') choices($('days').querySelector('[data-swap][aria-expanded=true]').dataset.swap); if (e.target.dataset.own) { const [i, j] = e.target.dataset.own.split(','); trip.own[i][j] = e.target.value; names(e.target) } });
  $('detail').addEventListener('change', e => {
    if (e.target.id === 'trip-start' && e.target.value) setDates(e.target.value);
    if (e.target.id === 'trip-level') { trip.level = e.target.value; $('trip-msg').textContent = ''; drawLimit() }
    if (e.target.id === 'trip-per') trip.per = +e.target.value;
    if (e.target.id === 'trip-n') { trip.n = +e.target.value; drawOwn(); if (trip.dated) forecast(byId.get(current)) }
    if (e.target.name === 'trip-mode') { trip.mode = e.target.value; $('trip-msg').textContent = ''; drawOwn(); drawLimit() }
  });
  $('detail').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'limit-up') { if (trip.base.cave) trip.certified = true; else { trip.level = trip.base.level; $('trip-level').value = trip.level } $('trip-msg').textContent = ''; drawLimit(); $('trip-form').querySelector('[type=submit]').focus(); return }
    if (b.id === 'limit-other') return planTrip(true);
    if (b.dataset.more) { const i = +b.dataset.more; trip.own[i].push(''); drawOwn(); $(`own-${i}-${trip.own[i].length - 1}`).focus() }
    if (b.id === 'trip-edit') { // back to the form, with these dives filled in under "I'll add my own"
      trip.own = trip.days.map(d => { const v = d.map(x => x.name); while (v.length < 2) v.push(''); return v });
      trip.planned = false; face(); drawOwn(); toTop();
    }
    if ('add' in b.dataset && trip.mode === 'us') { // put in the closest spot we'd recommend; they can swap or remove it
      const [i, j] = b.dataset.swap.split(',').map(Number), all = options(i, j)[1], pick = all.find(x => x[1] <= 15 && FEATURED.includes(x[0])) || all[0];
      if (pick) { trip.days[i][j] = trip.first[i][j] = pick[0]; drawTrip(); $('days').querySelector(`[data-swap="${i},${j}"]`).focus(); return }
    }
    if (b.dataset.swap) { // open the list to choose from, or close it if it's already open
      const was = b.getAttribute('aria-expanded') === 'true'; shutSwap(); if (was) return;
      b.setAttribute('aria-expanded', 'true'); b.textContent = 'Close';
      const adding = 'add' in b.dataset, alone = trip.days[+b.dataset.swap.split(',')[0]].length < 2;
      b.closest('li').insertAdjacentHTML('beforeend', `<div class="choose"><button type="button" id="take-any">Surprise me</button>${adding || alone ? '' : '<button type="button" id="drop-dive">Remove this dive</button>'}<label for="swap-find">Choose ${adding ? 'a' : 'another'} dive</label><input id="swap-find" maxlength="60" autocomplete="off" placeholder="Search, or type your own"><ul></ul></div>`);
      choices(b.dataset.swap); $('swap-find').focus({ preventScroll: true });
      // a list opened low on the screen looks like nothing happened; check again in case the page was still gliding
      const li = b.closest('li'), see = () => li.isConnected && li.scrollIntoView({ block: 'nearest', behavior: 'instant' }); see(); setTimeout(see, 450);
    }
    if (b.id === 'drop-dive') {
      const [i, j] = $('days').querySelector('[data-swap][aria-expanded=true]').dataset.swap.split(',').map(Number);
      trip.days[i].splice(j, 1); trip.first[i].splice(j, 1); drawTrip(); $('days').querySelector(`[data-swap="${i},${trip.days[i].length}"]`).focus();
    }
    if (b.dataset.undo) {
      const [i, j] = b.dataset.undo.split(',').map(Number);
      trip.days[i][j] = trip.first[i][j]; drawTrip(); $('days').querySelector(`[data-swap="${i},${j}"]`).focus();
    }
    if (b.dataset.take || b.id === 'take-own' || b.id === 'take-any') {
      const at = $('days').querySelector('[data-swap][aria-expanded=true]').dataset.swap, [i, j] = at.split(',').map(Number);
      trip.days[i][j] = b.id === 'take-any' ? pickAny(i, j) : b.dataset.take ? byId.get(b.dataset.take) : { name: $('swap-find').value.trim(), own: true };
      trip.first[i][j] ??= trip.days[i][j]; // an added dive is its own original
      drawTrip(); $('days').querySelector(`[data-swap="${at}"]`).focus();
    }
    if (b.id === 'trip-map') {
      const spots = real();
      shown = spots; onlyTrip = true; cluster.clearLayers(); cluster.addLayers(spots.filter(x => x.id !== current).map(x => marks[x.id]));
      $('count').textContent = `${spots.length} ${spots.length === 1 ? 'spot' : 'spots'} in your trip`; $('all-spots').hidden = false; here = spots; list();
      map.fitBounds(spots.map(x => [x.lat, x.lng]), { padding: [44, 44], maxZoom: 12 });
      document.querySelector('.app').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    }
    if (b.id === 'trip-share') {
      const n = trip.days.length, count = trip.days.flat().length;
      pickSpot(real()[0] || trip.base); $('plan-date').value = trip.start; if (trip.mode === 'us') $('plan-level').value = trip.level;
      let note = `${n > 1 ? n + '-day trip' : count > 1 ? 'Dives' : 'Dive'}: `; const names = [...new Set(trip.days.flat().map(x => x.name))];
      while (names.length && note.length + names[0].length + 14 < 200) note += names.shift() + (names.length ? ', ' : '');
      $('plan-note').value = names.length ? note + 'and more' : note;
      openPlan();
    }
  });
  // ---- one dive spot ----
  const SOURCES = { 'en.wikipedia.org': 'Wikipedia', 'dan.org': 'Divers Alert Network', 'visitfloridakeys.com': 'the Florida Keys Wreck Trek', 'fla-keys.com': 'the Florida Keys tourism council', 'www.scubadiversworld.com': 'Scuba Divers World', 'myfwc.com': 'Florida Fish and Wildlife', 'myescambia.com': 'Escambia County', 'www.floridastateparks.org': 'Florida State Parks', 'www.mywaltonfl.gov': 'Walton County', 'www.nps.gov': 'the National Park Service', 'www.scubadiving.com': 'Scuba Diving magazine', 'www.visitflorida.com': 'Visit Florida', 'www.puravidadivers.com': 'Pura Vida Divers' };
  const sourceName = u => { const h = new URL(u).hostname; return SOURCES[h] || h };
  // Springs: what it costs, when it's open and what's there
  function visit(s) {
    const v = (window.SPRINGS || {})[s.id]; if (!v) return '';
    const tick = '<svg class="li" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 4 4L19 7"/></svg>';
    return `<section id="visit"><h3>Fees and amenities</h3>${v.now && local(new Date()) <= v.now[0] ? `<p class="now"><b>Right now:</b> ${esc(v.now[1])}</p>` : ''}
      <div class="visit"><div><h4>What it costs</h4><ul class="fees">${v.fees.map(([a, b]) => `<li><span>${esc(a)}</span><b>${esc(b)}</b></li>`).join('')}</ul><p>${esc(v.note)}</p></div>
      <div><h4>What’s there</h4><ul class="has">${v.has.map(a => `<li>${tick}${esc(a)}</li>`).join('')}</ul>${v.none ? `<p>${esc(v.none)}</p>` : ''}<h4>Hours</h4><p>${esc(v.hours)}</p></div></div>
      <p class="fine">Prices from <a href="${esc(v.url)}">${esc(v.from)}</a>, checked ${SPRINGS.checked}. They can change, so check before you go.</p></section>`;
  }
  function show(id) {
    const s = byId.get(id);
    if (!s || current === id) return; // already open, so keep their dates, plan and anything they typed
    close();
    current = id;
    if (!shown.includes(s)) { $('filters').reset(); [...only].forEach(k => setOnly(k, false)); Object.keys(TYPES).forEach(t => { on.add(t); $('type-' + t).setAttribute('aria-pressed', true) }); filter(false) }
    cluster.removeLayer(marks[id]); marks[id].setIcon(pin(s, true)).addTo(map);
    const boat = ['wreck', 'reef', 'artificial'].includes(s.type);
    $('detail').innerHTML = `<div class="spot-top"><div><h2>${esc(s.name)}</h2><p class="where">${icon(s.type)}${TYPES[s.type][1]} near ${esc(s.near)}</p></div>
      <button type="button" id="ask" class="go"><svg class="li" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Plan a trip here</button></div><div id="save" class="save" hidden></div>
      <dl><div><dt>Depth</dt><dd>${depth(s)}</dd></div><div><dt>Best for</dt><dd>${s.cave ? 'Certified cave divers' : LEVELS[s.level]}</dd></div><div><dt>Getting there</dt><dd>${boat ? 'By boat' : 'From shore'}</dd></div></dl>
      <div class="photos" tabindex="0" role="region" aria-label="Photos of ${esc(s.name)}" hidden></div><div class="flip" hidden><button type="button" aria-label="Previous photo">‹</button><span></span><button type="button" aria-label="Next photo">›</button></div>
      <p class="about">${esc(s.about)}</p>${s.drift ? `<p>Drift dive: ${s.drift === 'river' ? 'a boat can take you upriver from KP Hole Park, and the current, about 1½ knots on average, carries you back. Tow a divers-down flag. You can’t dive past the marker buoy at the main springs or get out on private land. <a href="https://parks.marionfl.org/home/showpublisheddocument/6651/635599570500930000">Marion County’s river guide</a>.' : 'the current carries you along while the boat follows.'} <a href="#drift">How drift diving works</a></p>` : ''}${s.overhead ? `<p class="limit"><b>Cave warning.</b> ${s.cave ? 'This is a cave dive. Don’t get in without cavern or cave certification.' : 'Part of this spring is a cavern or cave. Unless you’re certified for it, stay out of the dark and turn back at any sign, gate or grate.'} <a href="#caves">Staying safe around caves</a></p>` : ''}${s.type === 'spring' ? '<p>Hunting: no spearing in fresh water.</p>' : NOTAKE.includes(s.id) ? '<p>Hunting: protected reef. No spearing or taking lobster. <a href="#hunt">See the rules</a></p>' : ''}${boat ? '' : `<p class="links"><a href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}">Directions</a></p>`}
      ${canHunt(s) ? '<section id="in-season"></section>' : ''}
      ${visit(s)}
      <section id="days"></section>
      <section id="forecast"><h3>Forecast</h3><p>Loading the forecast…</p></section>
      <section id="alerts"><h3>Weather warnings</h3><p>Checking for warnings…</p></section>
      <section id="close-by"></section>
      <div id="local"></div><p class="fine">Facts about this spot come from <a href="${esc(s.src)}">${sourceName(s.src)}</a>.</p>`;
    $('detail').hidden = false; markList();
    map.setView([s.lat, s.lng], Math.max(map.getZoom(), s.region === 'keys' || s.region === 'southeast' ? 10 : 8), { animate: !calm });
    $('ask').onclick = () => { $('days').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }); $('days').querySelector('h3').focus({ preventScroll: true }) };
    photos(s); closeBy(s); tripDays(s); forecast(s); warnings(s); community.panel(s, $('local'));
  }
  function pickSpot(s) {
    planFor(false);
    if (![...$('plan-spot').options].some(o => o.value === s.id)) $('plan-spot').add(new Option(`${s.name}, ${s.near}`, s.id));
    $('plan-spot').value = s.id; $('plan-level').value = s.level; if (trip?.dated) $('plan-date').value = trip.start;
  }
  // Photos are stored with the site. Each one keeps its author, licence and link.
  function photos(s) {
    const example = (window.EXAMPLES || {})[s.type], all = (window.PHOTOS || {})[s.id] || (example && [example]);
    if (!all) return;
    const site = all.filter(p => p.here), life = all.filter(p => !p.here);
    const pics = site.length ? [...site, ...life.slice(0, 1)] : all; // the place first, then one of its wildlife
    const box = $('detail').querySelector('.photos');
    box.innerHTML = pics.map(p => `<figure><img src="assets/photos/${p.file}" alt="${esc(p.alt)}" loading="lazy"><figcaption><b>${esc(p.alt)}${p.here ? '' : ', seen near here'}.</b> <a href="${esc(p.page)}">Photo: ${esc(p.by)}</a>, ${p.licurl ? `<a href="${esc(p.licurl)}">${esc(p.lic)}</a>` : esc(p.lic)}</figcaption></figure>`).join('');
    box.hidden = false;
    if (pics.length < 2) return;
    const nav = $('detail').querySelector('.flip');
    nav.hidden = false;
    let at = 0;
    const go = n => { at = (at + n + pics.length) % pics.length; box.scrollTo({ left: at * box.clientWidth, behavior: calm ? 'auto' : 'smooth' }) };
    box.addEventListener('scroll', () => { at = Math.round(box.scrollLeft / box.clientWidth); nav.querySelector('span').textContent = `${at + 1} of ${pics.length}` });
    nav.querySelector('span').textContent = `1 of ${pics.length}`;
    const [back, next] = nav.querySelectorAll('button');
    back.onclick = () => go(-1); next.onclick = () => go(1);
  }

  // ---- forecast (Open-Meteo, no key needed) ----
  const SKY = [[0, 'Clear'], [1, 'Mostly clear'], [2, 'Partly cloudy'], [3, 'Cloudy'], [48, 'Fog'], [57, 'Drizzle'], [67, 'Rain'], [77, 'Snow'], [82, 'Showers'], [86, 'Snow showers'], [99, 'Thunderstorms']];
  const sky = c => (SKY.find(([max]) => c <= max) || [0, ''])[1];
  const from = d => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d / 45) % 8];
  const forecasts = {};
  const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json() };
  function loadForecast(s) {
    const saved = window.SAVED_FORECAST; // set only in previews that can't call out
    if (saved) { // the closest spot we saved one for
      const [x, d] = FEATURED.filter(x => saved[x.id] && (x.type === 'spring') === (s.type === 'spring')).map(x => [x, miles(s.lat, s.lng, x.lat, x.lng)]).sort((a, b) => a[1] - b[1])[0];
      return d <= 40 ? Promise.resolve({ ...saved[x.id], from: x === s ? '' : x.name }) : Promise.reject(new Error('preview'));
    }
    const kept = forecasts[s.id];
    if (kept && Date.now() - kept.at < 36e5) return kept.data;
    const at = `latitude=${s.lat}&longitude=${s.lng}&timezone=America%2FNew_York&forecast_days=16`, sea = s.type !== 'spring';
    const data = Promise.all([
      getJSON(`https://api.open-meteo.com/v1/forecast?${at}&daily=weather_code,temperature_2m_max,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant&temperature_unit=fahrenheit&wind_speed_unit=kn`),
      sea ? getJSON(`https://marine-api.open-meteo.com/v1/marine?${at}&daily=wave_height_max&current=sea_surface_temperature`).catch(() => null) : null
    ]).then(([air, water]) => ({
      days: air.daily.time.map((t, i) => ({ date: t, sky: sky(air.daily.weather_code[i]), high: air.daily.temperature_2m_max[i], rain: air.daily.precipitation_probability_max[i], wind: air.daily.wind_speed_10m_max[i], dir: air.daily.wind_direction_10m_dominant[i], wave: s.type === 'shore' ? null : water?.daily?.wave_height_max?.[water.daily.time.indexOf(t)] ?? null })),
      water: water?.current?.sea_surface_temperature ?? null
    }));
    forecasts[s.id] = { at: Date.now(), data };
    data.catch(() => delete forecasts[s.id]);
    return data;
  }
  const day = t => new Date(t + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const feet = m => (m * 3.281).toFixed(1);
  const REACH = 16; // days the forecast covers, counting today
  const dateAfter = n => plusDays(new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), n); // today in Florida
  const tooFar = date => date < dateAfter(0) ? 'That day has passed' : `Forecast starts showing ${day(plusDays(date, 1 - REACH))}`;
  async function forecast(s) {
    huntDates();
    const box = $('forecast'), start = trip.dated ? trip.start : dateAfter(0), n = trip.dated ? trip.n : 5;
    const dates = Array.from({ length: n }, (_, i) => plusDays(start, i)), short = t => day(t).replace(/^\w+, /, '');
    const title = `<h3>Forecast at ${esc(s.name)}, ${n > 1 ? `${short(dates[0])} to ${short(dates[n - 1])}` : day(dates[0])}</h3>`, mine = box.want = {};
    try {
      const f = await loadForecast(s);
      if (current !== s.id || box.want !== mine) return;
      const days = f.days.filter(d => dates.includes(d.date) && d.high !== null), missing = dates.filter(t => !days.some(d => d.date === t)), sea = !['spring', 'shore'].includes(s.type);
      const now = dates[0] === dateAfter(0);
      box.innerHTML = `${title}${window.SAVED_FORECAST ? `<p class="demo">Preview: a real forecast saved ${esc(window.SAVED_FORECAST.when)}${f.from ? ` for ${esc(f.from)}, close by` : ''}. The live site loads a fresh one.</p>` : ''}
        ${now && f.water !== null ? `<p>Water at the surface: <b>${Math.round(f.water * 1.8 + 32)}°F</b></p>` : ''}
        ${days.length ? `<ul class="sky">${days.map(d => `<li><b>${day(d.date)}</b><span>${d.sky}</span><dl><div><dt>High</dt><dd>${Math.round(d.high)}°F</dd></div><div><dt>Wind</dt><dd>${Math.round(d.wind)} kn ${from(d.dir)}</dd></div><div>${sea ? `<dt>Waves</dt><dd>${d.wave === null ? 'Not yet' : feet(d.wave) + ' ft'}</dd>` : `<dt>Rain</dt><dd>${Math.round(d.rain)}%</dd>`}</div></dl></li>`).join('')}</ul>` : ''}
        ${missing.length ? `<p>${missing[0] < dateAfter(0) ? 'Pick a day from today on.' : missing[0] < dateAfter(REACH) ? 'Some of these days have no forecast right now.' : `The forecast only reaches ${REACH} days ahead. ${days.length ? 'The rest of your dates start' : 'Your dates start'} showing here on ${day(plusDays(missing[0], 1 - REACH))}.`}</p>` : ''}
        ${days.some(d => d.date > dateAfter(6)) ? '<p>Anything more than a week out can change a lot, so check again before you go.</p>' : ''}
        <p class="credit">Daily highs from <a href="https://open-meteo.com/">Open-Meteo</a>, units converted (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>). Less accurate close to shore.</p>`;
    } catch {
      if (current === s.id && box.want === mine) box.innerHTML = `${title}<p>${window.DIVE_DEN.demo ? 'This preview can’t load a forecast for this spot. It works on the live site.' : 'We can’t load the forecast right now. Try again in a few minutes.'}</p>`;
    }
  }
  // ---- official warnings in effect now (National Weather Service, no key needed) ----
  async function warnings(s) {
    const box = $('alerts'), title = '<h3>Weather warnings</h3>', official = `<a href="https://forecast.weather.gov/MapClick.php?lat=${s.lat}&lon=${s.lng}">National Weather Service</a>`;
    const saved = window.SAVED_ALERTS; // previews only
    if (window.DIVE_DEN.demo && !saved?.[s.id]) { box.innerHTML = `${title}<p class="demo">Preview: warnings are saved for our featured spots only. The live site checks every spot.</p>`; return }
    try {
      const all = saved ? saved[s.id] : (await getJSON(`https://api.weather.gov/alerts/active?point=${s.lat},${s.lng}`)).features.map(x => x.properties);
      if (current !== s.id) return;
      const till = t => new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
      box.innerHTML = title + (saved ? `<p class="demo">Preview: real warnings saved ${esc(saved.when)}. The live site loads fresh ones.</p>` : '') + (all.length ? `<ul class="alerts">${all.map(a => `<li><b>${esc(a.event)}</b> until ${a.ends ? till(a.ends) : 'further notice'}</li>`).join('')}</ul><p class="fine">From the ${official}.</p>` : `<p>None listed right now by the ${official}. Check again the morning you go.</p>`);
    } catch { if (current === s.id) box.innerHTML = `${title}<p>We can’t load warnings right now. Check the ${official} before you go.</p>` }
  }

  // ---- invite a friend ----
  const two = n => String(n).padStart(2, '0'), local = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  let turn = 0;
  // A heading and a few dive spots to try, for pages other than the map
  function ideas(at, title, text, spots) {
    const list = spots.filter(Boolean); $(at).hidden = !list.length;
    $(at).innerHTML = `<h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}<ul class="spots picks">${list.map(x => `<li><a href="#${x.id}">${icon(x.type)}<span><b>${esc(x.name)}</b><small>${TYPES[x.type][1]} ${x.near.endsWith(' County') ? 'in' : 'near'} ${esc(x.near)}</small></span><em>${depth(x)}</em></a></li>`).join('')}</ul>`;
  }
  const ids = (...x) => x.map(i => byId.get(i));
  ideas('ideas-friends', 'Need an idea for a trip?', 'These are good for newer divers and snorkelers.', ids('blue-heron-bridge', 'alexander-springs', 'rainbow-river', 'looe-key'));
  ideas('ideas-caves', 'Springs for Open Water divers', 'These have caverns or caves too, so stay in the open and in the daylight.', ids('ginnie-springs', 'devils-den', 'blue-grotto'));
  ideas('ideas-drift', 'Shallow drifts to start with', '', ids('separated-rocks', 'hillsboro-ledge', 'rainbow-river'));
  // Two of these are state reef records, which load a moment later
  const huntIdeas = () => ideas('ideas-hunt', 'Places to start', 'Two in the Gulf and two in the Atlantic. We don’t know of a hunting ban at these, but check the rules before you go.', ids('fwc-pi0327', 'fwc-ok0052', 'breakers-reef', 'labonte-reef').filter(x => x && canHunt(x)));
  const community = window.Community({ $, esc, byId, FEATURED, LEVELS, tripNote, icon, tripCost, costText, miles, ideas });
  async function invite() {
    const s = byId.get($('plan-spot').value), date = $('plan-date').value, time = $('plan-time').value, n = ++turn;
    const when = date ? ' on ' + new Date(date + 'T12:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : '';
    const at = time ? ' at ' + new Date('2000-01-01T' + time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
    const text = extra => { $('plan-text').value = [`Want to dive ${s.name} with me${when}${at}?`, `It’s near ${s.near}. Depth: ${depth(s).toLowerCase()}. Best for: ${LEVELS[s.level]}.`, extra, costText(tripCost()) && costText(tripCost()) + '.', tripNote(), (window.DIVE_DEN.siteUrl || location.href.split('#')[0]) + '#' + s.id].filter(Boolean).join('\n') };
    $('plan-msg').textContent = '';
    text(''); $('plan-sky').textContent = '';
    try {
      const d = (await loadForecast(s)).days.find(x => x.date === date);
      if (n === turn && date) $('plan-sky').textContent = d && d.high !== null ? `Forecast: ${d.sky.toLowerCase()}, ${Math.round(d.high)}°F, wind up to ${Math.round(d.wind)} knots${d.wave === null ? '' : `, waves up to ${feet(d.wave)} ft`}.` : `${tooFar(date)}.`;
      if (n === turn && d && d.high !== null) text(`Forecast: ${d.sky.toLowerCase()}, ${Math.round(d.high)}°F, wind up to ${Math.round(d.wind)} knots${d.wave === null ? '' : `, waves up to ${feet(d.wave)} ft`}.`);
    } catch { /* the invite works without a forecast */ }
  }
  // The form has two versions: any trip, or a hunting trip with only spots where no ban is known.
  let hunting = false;
  // Divers split real costs between themselves. The site never takes a payment.
  const COVERS = { gas: 'boat gas', rental: 'the boat rental', charter: 'a charter seat', other: 'trip costs' };
  function tripCost() { const v = $('plan-cost').value; return v === '' ? { cost: null, cost_for: null } : { cost: +v, cost_for: +v ? $('plan-for').value : null } }
  function costText(t) { return t.cost == null ? '' : t.cost ? `About $${t.cost} each for ${COVERS[t.cost_for] || COVERS.other}` : 'No cost to share' }
  function tripNote() { return [hunting && `Hunting trip: ${$('plan-catch').value.toLowerCase()}.`, $('plan-note').value.trim()].filter(Boolean).join(' ') }
  const opt = s => `<option value="${s.id}">${esc(s.name)}, ${esc(s.near)}</option>`, byName = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true });
  const inBox = (s, a, b, c, d) => s.lat > a && s.lat < b && s.lng > c && s.lng < d;
  const LOOE = FEATURED.find(s => s.id === 'looe-key');
  function canHunt(s) {
    return !['spring', 'shore'].includes(s.type) && !NOTAKE.includes(s.id)
      && !inBox(s, 24.75, 25.35, -80.85, -80)        // Keys from Long Key north, and the Key Largo management area
      && !(Math.hypot((s.lat - LOOE.lat) * 69, (s.lng - LOOE.lng) * 63) < 4) // around the Looe Key management area
      && !inBox(s, 25.2, 25.9, -80.5, -80.12)        // Biscayne Bay lobster sanctuary
      && !inBox(s, 24.5, 24.8, -83.2, -82.7);        // Dry Tortugas
  }
  // Areas are the featured spots of a region, or one county.
  const areaOf = s => FEATURED.includes(s) ? '*' + s.region : s.near;
  function huntSpots() {
    $('plan-spot').innerHTML = SITES.filter(s => canHunt(s) && areaOf(s) === $('plan-area').value).sort(byName).map(s => `<option value="${s.id}">${esc(s.name)}${FEATURED.includes(s) ? ', ' + esc(s.near) : ''}, ${depth(s).toLowerCase()}</option>`).join('');
    huntLevel();
  }
  const huntLevel = () => { const s = byId.get($('plan-spot').value); if (hunting && s) $('plan-level').value = s.level };
  function planFor(hunt) {
    if (hunt === hunting && $('plan-spot').options.length) return;
    hunting = hunt;
    $('hunt-fields').hidden = $('hunt-note').hidden = !hunt;
    $('plan-title').textContent = hunt ? 'Plan a hunting trip' : 'Plan a trip';
    if (hunt) {
      const areas = new Map(); SITES.filter(canHunt).forEach(s => areas.set(s.region, (areas.get(s.region) || new Set()).add(areaOf(s))));
      $('plan-area').innerHTML = [...$('region').options].filter(o => areas.has(o.value)).map(o => `<optgroup label="${o.text}">${[...areas.get(o.value)].sort().map(a => `<option value="${esc(a)}">${a[0] === '*' ? o.text + ' (featured)' : esc(a)}</option>`).join('')}</optgroup>`).join('');
      $('plan-area').value = '*southeast'; huntSpots();
    } else { $('plan-spot').innerHTML = [...FEATURED].sort(byName).map(opt).join(''); $('plan-spot').value = 'blue-heron-bridge'; $('plan-level').value = 'snorkel' }
  }
  planFor(false);
  const soon = new Date(); soon.setDate(soon.getDate() + ((6 - soon.getDay() + 7) % 7 || 7));
  $('plan-date').value = local(soon); $('plan-date').min = local(new Date());
  $('plan').addEventListener('input', e => { if (e.target.id === 'plan-cost') $('cost-what').hidden = !(+$('plan-cost').value > 0); if (e.target.id === 'plan-area') huntSpots(); if (e.target.id === 'plan-spot') huntLevel(); if (e.target.id === 'plan-date' && e.target.value && trip && current) setDates(e.target.value); if (e.target.id !== 'plan-text') invite() });
  $('plan').addEventListener('submit', async e => {
    e.preventDefault();
    const text = $('plan-text').value;
    try { await navigator.clipboard.writeText(text); $('plan-msg').textContent = 'Copied. Paste it into a text, email or group chat.' }
    catch { $('plan-text').select(); $('plan-msg').textContent = 'Press Ctrl+C or ⌘C to copy the selected invite.' }
  });

  function open(id) {
    if (location.hash === '#' + id) show(id); else location.hash = id;
  }
  // ---- pages: each section belongs to one, chosen by the address ----
  const PAGES = { shops: 'shops', friends: 'friends', plan: 'friends', 'plan-hunting': 'friends', hunt: 'hunt', before: 'prep', pack: 'prep', drift: 'prep', caves: 'prep', log: 'log', saved: 'saved', messages: 'messages' };
  const TITLES = { map: 'The Dive Den', shops: 'Dive shops', friends: 'Find dive friends', hunt: 'Lobster and spearfishing', prep: 'Trip prep', log: 'My dive log', saved: 'Saved dives', messages: 'My messages' };
  let page = null, mapSeen = false;
  let mapY = 0; // how far down the map page they were
  function openPlan(hunt = false) {
    planFor(hunt); invite(); $('board-msg').textContent = ''; $('plan').hidden = false; $('plan-done').hidden = true;
    if (!$('planbox').open) $('planbox').showModal();
    $('planbox').scrollTop = 0;
  }
  function goPage(id) {
    const next = PAGES[id] || 'map', first = page === null, moved = page !== next;
    if (moved && page === 'map') mapY = scrollY;
    page = next;
    if (moved) {
      document.querySelectorAll('[data-view]').forEach(e => { e.hidden = e.dataset.view !== next });
      document.querySelectorAll('[data-go]').forEach(a => a.dataset.go === next ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
      document.title = next === 'map' ? TITLES.map : `${TITLES[next]} | ${TITLES.map}`;
      scrollTo({ top: 0, behavior: 'instant' });
      if (next === 'map') { map.invalidateSize({ animate: false }); chart(); if (!mapSeen) fit(); mapSeen = true }
      if (!first && !byId.has(id)) { const h = document.querySelector(`[data-view="${next}"] h1`); h.tabIndex = -1; h.focus({ preventScroll: true }) }
    }
    const wants = id === 'plan' || id === 'plan-hunting';
    if ($('planbox').open && !wants) $('planbox').close();
    if (wants) openPlan(id === 'plan-hunting');
    if (moved && ['pack', 'drift', 'caves', 'depths', 'news'].includes(id)) $(id).scrollIntoView({ behavior: 'instant' });
  }
  function route() {
    let id = location.hash.slice(1);
    const away = page && page !== 'map';
    if (away && current && ['', 'top'].includes(id)) { id = current; history.replaceState(null, '', '#' + id) } // back on the map: their spot is still open
    const held = away && current === id;
    goPage(id);
    if (byId.has(id)) {
      show(id);
      // The details open under the map, so bring them up while leaving the chosen pin in view
      if (held) scrollTo({ top: mapY, behavior: 'instant' });
      const top = $('detail').getBoundingClientRect().top;
      if (!held && top < 0 || top > innerHeight * .5) scrollTo({ top: scrollY + top - (innerWidth > 860 ? Math.round(innerHeight * .4) : 12), behavior: calm || held ? 'instant' : 'smooth' });
      $('detail').focus({ preventScroll: true });
    } else if (current && ['', 'top'].includes(id)) { close(); fit() }
  }

  $('filters').addEventListener('submit', e => { e.preventDefault(); clearTimeout(typing); close(); filter(); if (shown.length && $('q').value.trim()) open(shown[0].id) });
  let typing;
  ['q', 'region', 'level'].forEach(i => $(i).addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { close(); filter() }, i === 'q' ? 150 : 0) }));
  document.querySelectorAll('[data-see]').forEach(b => b.onclick = () => {
    location.hash = 'top';
    setTimeout(() => { Object.keys(ONLY).forEach(k => setOnly(k, k === b.dataset.see)); close(); filter(); $(b.dataset.see + '-only').focus() }, 60);
  });
  let tapped = {}, picking;
  $('types').onclick = $('only').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.only) { setOnly(b.dataset.only, !only.has(b.dataset.only)); close(); return filter() }
    // One click shows only that type, or everything again if it's already the only one. A double-click hides or brings back just that type.
    const t = b.dataset.t, all = Object.keys(TYPES), again = tapped.t === t && (e.detail > 1 || e.timeStamp - tapped.at < 450);
    let next;
    if (again) { next = tapped.before.includes(t) ? tapped.before.filter(x => x !== t) : [...tapped.before, t]; tapped = {} }
    else { next = on.size === 1 && on.has(t) ? all : [t]; tapped = { t, at: e.timeStamp, before: [...on] } }
    if (!next.length) next = all;
    all.forEach(x => { next.includes(x) ? on.add(x) : on.delete(x); $('type-' + x).setAttribute('aria-pressed', on.has(x)) });
    // Wait a moment after the first click, so the map doesn't jump twice on a double-click
    clearTimeout(picking); picking = setTimeout(() => { close(); filter() }, again ? 0 : 260);
  };

  // ---- depth chart ----
  const deep = FEATURED.filter(s => s.max !== null).sort((a, b) => a.max - b.max || a.name.localeCompare(b.name)).reverse();
  function chart() {
    const wrap = $('chart').parentElement, step = Math.max(30, (wrap.clientWidth - 130) / deep.length), w = 130 + step * deep.length, k = 2, top = 14, h = top + 210 * k + 130;
    const y = d => top + d * k;
    const rule = (d, t) => `<line x1="0" x2="${w}" y1="${y(d)}" y2="${y(d)}" class="rule"/><text x="0" y="${y(d) - 28}" class="ruletext"><tspan class="ft">${d} ft</tspan><tspan x="0" dy="19">${t}</tspan></text>`;
    $('key').innerHTML = Object.entries(TYPES).filter(([t]) => deep.some(s => s.type === t)).map(([t, [many]]) => `<li><i class="${t}"></i>${many}</li>`).join('');
    $('chart').innerHTML = `<svg width="${w}" height="${h}" role="group" aria-label="Depth of each dive spot"><line x1="0" x2="${w}" y1="${top}" y2="${top}" class="surface"/>${rule(60, 'Open Water limit')}${rule(130, 'Recreational limit')}` +
      deep.map((s, i) => {
        const x = 130 + step * (i + .5), from = s.min || (s.type === 'wreck' && s.max > 10 ? s.max - 8 : 0); // wreck tops we don't know show as a short mark
        return `<a href="#${s.id}" aria-label="${esc(s.name)}, ${depth(s)}"><rect x="${x - step / 2}" y="0" width="${step}" height="${h}" fill="transparent"/><line x1="${x}" x2="${x}" y1="${top}" y2="${y(s.max)}" class="thin"/><line x1="${x}" x2="${x}" y1="${y(from)}" y2="${y(s.max)}" class="thick ${s.type}"/><text transform="translate(${x + 5} ${y(s.max) + 12}) rotate(90)"><tspan class="ft">${s.max}</tspan> ${esc(s.name)}</text></a>`;
      }).join('') + '</svg>';
  }
  const ro = new ResizeObserver(() => { chart(); map.invalidateSize() });
  ro.observe($('chart').parentElement);

  // ---- lobster and spearfishing ----
  // Season ends are [month, day]. Checked with FWC on 2026-12-28; after RECHECK the page stops saying what is open today.
  const RECHECK = '2027-07-01', SA = 'https://creativecommons.org/licenses/by-sa/4.0/', BY = 'https://creativecommons.org/licenses/by/4.0/', CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
  // name, photo, what the photo shows, [iNaturalist photo id, author, licence, link], [where, season, open dates, limit, size]...
  const CATCH = [
    ['Spiny lobster', 'lobster', 'A spiny lobster on a reef, long antennae spread', ['72788779', 'TheMongrelKoi', 'CC0', CC0],
      ['Regular season', 'Aug 6 to Mar 31', [8, 6, 3, 31], '6 a day', 'body shell over 3 inches'],
      ['Two-day season', 'July 28 and 29, 2027', [7, 28, 7, 29], '12 a day, or 6 in the Keys and Biscayne National Park', 'body shell over 3 inches']],
    ['Hogfish', 'hogfish', 'A hogfish with a long snout and tall fin spines', ['58838322', 'Matteo Cassella', 'CC BY-SA', SA],
      ['Gulf', 'All year', true, '5 a day', 'at least 14 inches to the fork of the tail'],
      ['Atlantic and Keys', 'May 1 to Oct 31', [5, 1, 10, 31], '1 a day', 'at least 16 inches to the fork of the tail']],
    ['Lionfish', 'lionfish', 'A striped lionfish with its spines fanned out', ['44494384', 'Dan Schofield', 'CC BY', BY],
      ['All of Florida', 'All year', true, 'No limit', 'any size. Invasive, so take all you can. The spines are venomous']],
    ['Red grouper', 'red', 'A red grouper swimming over a reef', ['62223123', 'Robert Webster', 'CC BY-SA', SA],
      ['Gulf', 'All year', true, '2 a day', 'at least 20 inches'],
      ['Atlantic and Keys', 'May 1 to Dec 31', [5, 1, 12, 31], '3 a day', 'at least 20 inches']],
    ['Black grouper', 'black', 'A large black grouper with two divers behind it', ['58963183', 'Matteo Cassella', 'CC BY-SA', SA],
      ['Gulf', 'All year', true, '4 a day', 'at least 24 inches'],
      ['Atlantic and Keys', 'May 1 to Dec 31', [5, 1, 12, 31], '1 black or gag a day', 'at least 24 inches']],
    ['Gag grouper', 'gag', 'A young gag grouper held above the water', ['133709895', 'naokitakebayashi', 'CC BY-SA', SA],
      ['Gulf', 'Closed until Sept 1, 2027', false, '2 a day when open', 'at least 24 inches'],
      ['Atlantic and Keys', 'May 1 to Aug 1', [5, 1, 8, 1], '1 black or gag a day', 'at least 24 inches']]
  ];
  function season(w, day) { // day is YYYY-MM-DD in Florida
    if (day >= RECHECK) return null;
    if (typeof w === 'boolean') return w;
    const n = +day.slice(5, 7) * 100 + +day.slice(8), a = w[0] * 100 + w[1], b = w[2] * 100 + w[3];
    return a <= b ? n >= a && n <= b : n >= a || n <= b;
  }
  function seasons() {
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    $('catch').innerHTML = CATCH.map(([name, file, alt, [id, by, lic, link], ...rows]) => `<li><figure><img src="assets/photos/catch-${file}.jpg" alt="${alt}" loading="lazy"><figcaption><a href="https://www.inaturalist.org/photos/${id}">Photo: ${esc(by)}</a>, <a href="${link}">${lic}</a></figcaption></figure>
      <h2>${name}</h2>${rows.map(([where, when, w, bag, size]) => { const o = season(w, day); return `<div class="row"><h3>${where}</h3><b class="${o ? 'yes' : ''}">${o === null ? 'Check FWC' : o ? 'Open now' : 'Closed'}</b><p>${when}</p><p>${bag}, ${size}.</p></div>` }).join('')}</li>`).join('');
    $('notake').innerHTML = NOTAKE.map(i => `<a href="#${i}">${esc(byId.get(i).name)}</a>`).join(', ');
  }
  $('quarry').innerHTML = '<option value="">Anything</option>' + CATCH.map(c => `<option>${c[0]}</option>`).join('');
  $('quarry').oninput = e => { e.stopPropagation(); quarry = e.target.value; onlyNote(); close(); filter() };
  $('plan-open').onclick = () => openPlan();
  $('planbox').addEventListener('close', () => { if (location.hash.startsWith('#plan')) history.replaceState(null, '', '#friends') });
  $('plan-hunt').onclick = () => openPlan(true);
  $('plan-done').onclick = e => { if (e.target.closest('a,button')) $('planbox').close() };

  // ---- packing list ----
  const GEAR = [['Certification card'], ['Mask, snorkel and fins', 'dive mask snorkel fins'], ['Wetsuit', 'scuba wetsuit'], ['Regulator, BCD and computer', 'scuba regulator BCD'], ['Tanks and weights'], ['Divers-down flag', 'divers down flag buoy'], ['Dive light, where allowed', 'dive light'], ['Reef-safe sunscreen, water and a towel']];
  const packed = new Set(store.get('dive-den-packed') || []);
  function gear() {
    $('gear').innerHTML = GEAR.map(([n, q], i) => `<li><label><input type="checkbox" id="gear-${i}" ${packed.has(i) ? 'checked' : ''}><span>${n}</span></label>${q ? `<a href="https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}" aria-label="Shop for ${q} on eBay">Shop</a>` : ''}</li>`).join('');
  }
  $('gear').addEventListener('change', e => { const i = +e.target.id.slice(5); e.target.checked ? packed.add(i) : packed.delete(i); store.set('dive-den-packed', [...packed]) });
  $('unpack').onclick = () => { packed.clear(); store.set('dive-den-packed', []); gear() };

  // ---- email sign-up ----
  const cfg = window.DIVE_DEN, base = !cfg.signupUrl && cfg.supabaseUrl, url = cfg.signupUrl || base && `${base}/rest/v1/rpc/join_list`, form = $('signup'), msg = $('signup-msg'), send = form.querySelector('button');
  if (!url) { $('email').disabled = send.disabled = true; msg.textContent = 'Sign-ups open soon.' }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!url) return;
    const email = $('email');
    if (!email.checkValidity()) { msg.textContent = 'Enter an email address like name@example.com.'; email.setAttribute('aria-invalid', true); email.focus(); return }
    email.removeAttribute('aria-invalid'); send.disabled = true; msg.textContent = 'Signing you up…';
    try {
      const r = await fetch(url, base ? { method: 'POST', headers: { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ address: email.value }) } : { method: 'POST', headers: { Accept: 'application/json' }, body: new FormData(form) });
      if (base && r.status === 404) { msg.textContent = 'Sign-ups open soon.'; return } // setup/email-list.sql hasn't been run yet
      if (!r.ok) throw new Error(r.status);
      form.reset(); msg.textContent = 'You’re signed up. Thanks!';
    } catch { msg.textContent = 'That didn’t go through. Check your connection and try again.' }
    send.disabled = false;
  });

  // The unsubscribe link in our emails. It asks first, because mail scanners open links on their own.
  const leaving = /^#unsubscribe=([0-9a-f-]{36})$/.exec(location.hash)?.[1];
  if (leaving && base) {
    history.replaceState(null, '', location.pathname);
    $('leave').showModal();
    $('leave-form').onsubmit = async e => {
      e.preventDefault();
      const b = e.target.querySelector('[type=submit]'); b.disabled = true; $('leave-msg').textContent = '';
      try {
        const r = await fetch(`${base}/rest/v1/rpc/leave_list`, { method: 'POST', headers: { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ link: leaving }) });
        if (!r.ok) throw new Error(r.status);
        e.target.hidden = true; $('leave-title').textContent = 'You’re off the list'; $('leave-msg').textContent = 'We’ve deleted your address, and we won’t email you about new spots.';
      } catch { b.disabled = false; $('leave-msg').textContent = 'That didn’t go through. Check your connection and try again.' }
    };
  }

  // ---- Florida's public reef records ----
  const AREA = { panhandle: 'Escambia,Santa Rosa,Okaloosa,Walton,Bay,Gulf,Franklin,Wakulla', gulf: 'Taylor,Dixie,Levy,Citrus,Hernando,Pasco,Pinellas,Hillsborough,Manatee,Sarasota,Charlotte,Lee,Collier', northeast: 'Nassau,Duval,St. Johns,Flagler,Volusia,Brevard', southeast: 'Indian River,St. Lucie,Martin,Palm Beach,Broward,Miami-Dade', keys: 'Monroe' };
  const regionOf = c => Object.keys(AREA).find(k => AREA[k].split(',').includes(c));
  getJSON('assets/data/reefs.json').then(rows => {
    const extra = rows.map(([id, name, lat, lng, max, relief, kind, county, year, pieces, note]) => ({
      id: 'fwc-' + id, name, lat, lng, max, min: relief ? max - relief : 0, type: kind === 'w' ? 'wreck' : 'artificial', region: regionOf(county), near: `${county} County`,
      level: max > 60 ? 'advanced' : 'open',
      about: `${kind === 'w' ? 'A vessel or barge placed as a reef' : 'Reef material placed on the seabed'}${year ? ` in ${year}` : ''}${pieces > 1 ? `, with ${pieces - 1} more ${pieces === 2 ? 'drop' : 'drops'} close by` : ''}. State record: ${note}`,
      src: 'https://myfwc.com/fishing/saltwater/artificial-reefs/'
    }));
    extra.forEach(s => { byId.set(s.id, s); addMark(s) });
    SITES = FEATURED.concat(extra); huntIdeas(); community.moreSpots();
    const open = current;
    filter(!open);
    if (open) { cluster.removeLayer(marks[open]); marks[open].addTo(map); closeBy(byId.get(open)); tripDays(byId.get(open)) } else route();
  }).catch(() => { $('all-note').textContent = 'Only our featured spots loaded. Refresh to try the full list again.' });

  gear(); seasons(); filter(); invite(); addEventListener('hashchange', route); route();
  // A direct link to a page would otherwise scroll past the menu
  const settle = () => { if (Object.hasOwn(PAGES, location.hash.slice(1)) && !['#pack', '#drift', '#caves'].includes(location.hash)) scrollTo({ top: 0, behavior: 'instant' }) };
  if (document.readyState === 'complete') settle(); else addEventListener('load', () => requestAnimationFrame(settle), { once: true });
})();
