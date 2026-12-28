(() => {
  const SITES = window.SITES, $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const TYPES = { spring: ['Springs', 'Spring'], wreck: ['Wrecks', 'Wreck'], reef: ['Reefs', 'Reef'], shore: ['Shore dives', 'Shore dive'] };
  const LEVELS = { snorkel: 'Snorkelers and beginners', open: 'Open Water', advanced: 'Advanced' };
  const ICONS = {
    spring: '<path d="M12 4c3.6 4.300 5.500 7 5.500 9.700a5.500 5.500 0 0 1-11 0C6.500 11 8.400 8.300 12 4z"/>',
    wreck: '<path d="M4 13h16l-2.500 5.500h-11zM11 5h2v7h-2zM14 7l4 5h-4z"/>',
    reef: '<path d="M11 20v-5L6 11V7h2v3l3 2.300V4h2v6l3-2V5h2v4l-5 3.600V20z"/>',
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
    iconCreateFunction: c => L.divIcon({ className: 'bunch', html: `<b>${c.getChildCount()}</b>`, iconSize: [38, 38] })
  }).addTo(map);
  const pin = (s, on) => L.divIcon({ className: `pin ${s.type}${on ? ' on' : ''}`, html: icon(s.type), iconSize: [32, 32] });
  const marks = {};
  SITES.forEach(s => {
    marks[s.id] = L.marker([s.lat, s.lng], { icon: pin(s), title: s.name, alt: `${s.name}, ${TYPES[s.type][1]}` }).on('click', () => open(s.id));
  });

  // ---- filters and list ----
  const on = new Set(Object.keys(TYPES));
  $('types').innerHTML = Object.entries(TYPES).map(([k, [many]]) => `<button type="button" id="type-${k}" data-t="${k}" aria-pressed="true">${icon(k)}${many}</button>`).join('');
  let shown = SITES, current = null;
  const words = s => [s.name, s.near, TYPES[s.type].join(' '), $('region').querySelector(`[value=${s.region}]`).textContent, LEVELS[s.level], s.about].join(' ').toLowerCase().replace(/’/g, "'");

  function fit() {
    const pts = shown.map(s => [s.lat, s.lng]);
    if (!pts.length || pts.length === SITES.length) map.fitBounds([[24.3, -87.7], [31, -79.8]], { padding: [8, 8] });
    else map.fitBounds(pts, { padding: [44, 44], maxZoom: 10 });
  }
  function filter(move = true) {
    const q = $('q').value.trim().toLowerCase().replace(/’/g, "'").split(/\s+/).filter(Boolean), r = $('region').value, l = $('level').value;
    shown = SITES.filter(s => on.has(s.type) && (!r || s.region === r) && (!l || s.level === l) && q.every(w => words(s).includes(w)));
    cluster.clearLayers(); cluster.addLayers(shown.map(s => marks[s.id]));
    $('count').textContent = shown.length ? `${shown.length} dive ${shown.length === 1 ? 'spot' : 'spots'}` : 'No spots match. Try fewer filters.';
    $('list').innerHTML = shown.map(s => `<li><a href="#${s.id}">${icon(s.type)}<span><b>${esc(s.name)}</b><small>${esc(s.near)}</small></span><em>${depth(s)}</em></a></li>`).join('');
    if (move) fit();
  }
  function close(focus) {
    if (current) { // put the chosen pin back in its group
      const m = marks[current], s = SITES.find(x => x.id === current);
      m.remove(); m.setIcon(pin(s)); if (shown.includes(s)) cluster.addLayer(m);
    }
    const was = current; current = null;
    $('detail').hidden = true; $('list-view').hidden = false;
    if (focus && was) document.querySelector(`#list a[href="#${was}"]`)?.focus();
  }

  // ---- one dive spot ----
  function show(id) {
    const s = SITES.find(x => x.id === id);
    if (!s) return;
    close();
    current = id;
    if (!shown.includes(s)) { $('filters').reset(); Object.keys(TYPES).forEach(t => { on.add(t); $('type-' + t).setAttribute('aria-pressed', true) }); filter(false) }
    cluster.removeLayer(marks[id]); marks[id].setIcon(pin(s, true)).addTo(map);
    const boat = s.type === 'wreck' || s.type === 'reef';
    $('detail').innerHTML = `<button type="button" id="back">All dive spots</button>
      <figure hidden></figure>
      <h2>${esc(s.name)}</h2><p class="where">${icon(s.type)}${TYPES[s.type][1]} near ${esc(s.near)}</p>
      <dl><div><dt>Depth</dt><dd>${depth(s)}</dd></div><div><dt>Best for</dt><dd>${LEVELS[s.level]}</dd></div><div><dt>Getting there</dt><dd>${boat ? 'By boat' : 'From shore'}</dd></div></dl>
      <p>${esc(s.about)}</p>
      <p class="links"><a href="https://forecast.weather.gov/MapClick.php?lat=${s.lat}&lon=${s.lng}">${boat ? 'Marine forecast' : 'Weather'}</a>${boat ? '' : `<a href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}">Directions</a>`}<a href="${esc(s.src)}">Source</a></p>`;
    $('list-view').hidden = true; $('detail').hidden = false; $('side').scrollTop = 0;
    $('back').onclick = () => { history.pushState(null, '', '#top'); close(true); fit() };
    map.setView([s.lat, s.lng], Math.max(map.getZoom(), s.region === 'keys' || s.region === 'southeast' ? 10 : 8), { animate: !calm });
    photo(s);
  }
  // Photo and credit come from Wikipedia. Without a connection the page simply has no photo.
  async function photo(s) {
    if (!s.wiki) return;
    try {
      const r = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(s.wiki));
      if (!r.ok) return;
      const d = await r.json(), src = d.thumbnail?.source;
      if (!src || current !== s.id) return;
      const img = new Image(), fig = $('detail').querySelector('figure');
      img.alt = s.name;
      img.onload = () => { fig.hidden = false };
      img.src = src;
      const a = document.createElement('a');
      a.href = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(s.wiki); a.textContent = 'Photo from Wikipedia';
      const cap = document.createElement('figcaption'); cap.append(a);
      fig.replaceChildren(img, cap);
    } catch { /* offline */ }
  }
  function open(id) {
    if (location.hash === '#' + id) show(id); else location.hash = id;
  }
  function route() {
    const id = location.hash.slice(1);
    if (SITES.some(s => s.id === id)) {
      show(id);
      const app = document.querySelector('.app'), narrow = innerWidth <= 860, target = narrow ? $('side') : app, box = target.getBoundingClientRect();
      if (box.top < 0 || box.top > innerHeight * .5) target.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: narrow ? 'center' : 'start' });
      $('detail').focus({ preventScroll: true });
    } else if (current) close();
  }

  $('filters').addEventListener('submit', e => { e.preventDefault(); if (shown.length === 1) open(shown[0].id) });
  ['q', 'region', 'level'].forEach(i => $(i).addEventListener('input', () => { close(); filter() }));
  $('types').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const t = b.dataset.t; on.has(t) ? on.delete(t) : on.add(t);
    b.setAttribute('aria-pressed', on.has(t)); close(); filter();
  });

  // ---- depth chart ----
  const deep = SITES.filter(s => s.max !== null).sort((a, b) => a.max - b.max || a.name.localeCompare(b.name)).reverse();
  function chart() {
    const wrap = $('chart').parentElement, step = Math.max(30, (wrap.clientWidth - 130) / deep.length), w = 130 + step * deep.length, k = 2, top = 14, h = top + 210 * k + 130;
    const y = d => top + d * k;
    const rule = (d, t) => `<line x1="0" x2="${w}" y1="${y(d)}" y2="${y(d)}" class="rule"/><text x="0" y="${y(d) - 28}" class="ruletext"><tspan class="ft">${d} ft</tspan><tspan x="0" dy="19">${t}</tspan></text>`;
    $('chart').innerHTML = `<svg width="${w}" height="${h}" role="group" aria-label="Depth of each dive spot"><line x1="0" x2="${w}" y1="${top}" y2="${top}" class="surface"/>${rule(60, 'Open Water limit')}${rule(130, 'Recreational limit')}` +
      deep.map((s, i) => {
        const x = 130 + step * (i + .5), from = s.min || (s.type === 'wreck' && s.max > 10 ? s.max - 8 : 0); // wreck tops we don't know show as a short mark
        return `<a href="#${s.id}" aria-label="${esc(s.name)}, ${depth(s)}"><rect x="${x - step / 2}" y="0" width="${step}" height="${h}" fill="transparent"/><line x1="${x}" x2="${x}" y1="${top}" y2="${y(s.max)}" class="thin"/><line x1="${x}" x2="${x}" y1="${y(from)}" y2="${y(s.max)}" class="thick ${s.type}"/><text transform="translate(${x + 5} ${y(s.max) + 12}) rotate(90)"><tspan class="ft">${s.max}</tspan> ${esc(s.name)}</text></a>`;
      }).join('') + '</svg>';
  }
  const ro = new ResizeObserver(() => { chart(); map.invalidateSize() });
  ro.observe($('chart').parentElement);

  // ---- packing list ----
  const GEAR = [['Certification card'], ['Mask, snorkel and fins', 'dive mask snorkel fins'], ['Wetsuit', 'scuba wetsuit'], ['Regulator, BCD and computer', 'scuba regulator BCD'], ['Tanks and weights'], ['Divers-down flag', 'divers down flag buoy'], ['Dive light, where allowed', 'dive light'], ['Reef-safe sunscreen, water and a towel']];
  const packed = new Set(store.get('dive-den-packed') || []);
  function gear() {
    $('gear').innerHTML = GEAR.map(([n, q], i) => `<li><label><input type="checkbox" id="gear-${i}" ${packed.has(i) ? 'checked' : ''}><span>${n}</span></label>${q ? `<a href="https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}" aria-label="Shop for ${q} on eBay">Shop</a>` : ''}</li>`).join('');
  }
  $('gear').addEventListener('change', e => { const i = +e.target.id.slice(5); e.target.checked ? packed.add(i) : packed.delete(i); store.set('dive-den-packed', [...packed]) });
  $('unpack').onclick = () => { packed.clear(); store.set('dive-den-packed', []); gear() };

  // ---- email sign-up ----
  const url = window.DIVE_DEN.signupUrl, form = $('signup'), msg = $('signup-msg'), send = form.querySelector('button');
  if (!url) { $('email').disabled = send.disabled = true; msg.textContent = 'Sign-ups open soon.' }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!url) return;
    const email = $('email');
    if (!email.checkValidity()) { msg.textContent = 'Enter an email address like name@example.com.'; email.setAttribute('aria-invalid', true); email.focus(); return }
    email.removeAttribute('aria-invalid'); send.disabled = true; msg.textContent = 'Signing you up…';
    try {
      const r = await fetch(url, { method: 'POST', headers: { Accept: 'application/json' }, body: new FormData(form) });
      if (!r.ok) throw new Error(r.status);
      form.reset(); msg.textContent = 'You’re signed up. Thanks!';
    } catch { msg.textContent = 'That didn’t go through. Check your connection and try again.' }
    send.disabled = false;
  });

  gear(); filter(); addEventListener('hashchange', route); route();
})();
