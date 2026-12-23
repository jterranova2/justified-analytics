// Draws the constellation from the <article class="project"> list in index.html. No libraries, nothing sent anywhere.
(() => {
  const forced = location.hash.slice(1);
  if (forced === 'dark' || forced === 'light') document.documentElement.dataset.theme = forced;
  const $ = id => document.getElementById(id);
  const sky = $('sky'), heavens = $('heavens'), lines = $('lines'), sun = $('sun'), title = $('title'), list = $('stars'), card = $('card');
  const NS = 'http://www.w3.org/2000/svg';

  // --- how each kind of star is drawn, in a 72 x 72 box centred on 36,36 ---
  const tints = new Map();
  const tint = c => { if (!tints.has(c)) tints.set(c, 'tint' + tints.size); return `url(#${tints.get(c)})`; };
  const glow = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r * 5}" fill="${tint(c)}"/><circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`;
  const spikes = (len, x = 36, y = 36) => `<path d="M${x} ${y - len}L${x + .9} ${y - .9} ${x + len} ${y} ${x + .9} ${y + .9} ${x} ${y + len} ${x - .9} ${y + .9} ${x - len} ${y} ${x - .9} ${y - .9}Z" fill="#fff" opacity=".85"/>`;
  const spin = (n, f) => Array.from({ length: n }, (_, i) => f(i * 360 / n)).join('');
  const GLYPHS = {
    plain: () => glow(36, 36, 4, '#a9bcff') + spikes(17),
    // two stars circling each other: two records that should agree
    binary: () => `<ellipse cx="36" cy="36" rx="19" ry="19" fill="none" stroke="#8ea4ff" stroke-opacity=".35"/><g class="orbit">${glow(27, 36, 4.2, '#9db4ff')}${glow(47, 36, 3.4, '#ffb978')}</g>`,
    // light in columns, like a chart
    rays: () => glow(36, 44, 4, '#9fbcff') + spikes(13, 36, 44) + [[-14, 9], [-7, 17], [0, 25], [7, 14], [14, 20]].map(([x, h]) => `<path d="M${36 + x} 33v-${h}" stroke="#bcd0ff" stroke-width="2.2" stroke-linecap="round" opacity="${x ? .7 : 1}"/>`).join(''),
    comet: () => `<path d="M42 32C31 37 20 47 10 62" fill="none" stroke="#9fe0ff" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="11 5 7 5 4 5 2 5" opacity=".75"/><path d="M40 29C30 31 19 38 10 47" fill="none" stroke="#9fe0ff" stroke-width="1.2" stroke-linecap="round" opacity=".4"/>` + glow(45, 29, 4.4, '#7fd4ff') + spikes(15, 45, 29),
    // seven stars, one for each public map
    cluster: () => [[24, 28, 3], [36, 20, 2.4], [47, 27, 3.4], [33, 36, 3.8], [50, 42, 2.4], [40, 51, 3], [22, 45, 2.2]].map(([x, y, r], i) => `<g class="tw" style="--t:${3 + i * .7}s">${glow(x, y, r, i % 3 ? '#a9bcff' : '#ffd59a')}</g>`).join('') + spikes(11, 33, 36),
    wheel: () => `<g class="turn"><circle cx="36" cy="36" r="20" fill="none" stroke="#ffd59a" stroke-width="1.4"/>${spin(12, a => `<path d="M36 36V16" stroke="#ffd59a" stroke-opacity=".5" stroke-width=".9" transform="rotate(${a} 36 36)"/><circle cx="36" cy="16" r="2" fill="#fff1d8" transform="rotate(${a} 36 36)"/>`)}</g>` + glow(36, 36, 3.6, '#ffc987'),
    globe: () => `<circle cx="36" cy="36" r="20" fill="#bfe4ff" fill-opacity=".07" stroke="#cfe6ff" stroke-width="1.4"/><path d="M18.500 45.500Q27 38 36 44T53.500 45.500A20 20 0 0 1 18.500 45.500Z" fill="#e9f3ff" opacity=".85"/><path d="M24 25A16 16 0 0 1 33 20" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>` + glow(38, 31, 2.8, '#cfe0ff'),
    flake: () => `<g stroke="#d9d4ff" stroke-width="1.7" stroke-linecap="round" fill="none">${spin(6, a => `<path d="M36 32V13M36 20l-5-4.500M36 20l5-4.500M36 26.500l-4-3.600M36 26.500l4-3.600" transform="rotate(${a} 36 36)"/>`)}</g>` + glow(36, 36, 3.4, '#b9b0ff'),
    eyes: () => `<rect x="17" y="18" width="38" height="36" rx="12" fill="#7ff0cf" fill-opacity=".06" stroke="#7ff0cf" stroke-opacity=".45" stroke-width="1.2"/><g class="blink"><rect x="26.500" y="28" width="5.600" height="14" rx="2.800" fill="#b8ffe9"/><rect x="40" y="28" width="5.600" height="14" rx="2.800" fill="#b8ffe9"/></g>`
  };
  const glyph = kind => `<svg viewBox="0 0 72 72" aria-hidden="true">${(GLYPHS[kind] || GLYPHS.plain)()}</svg>`;

  // --- read the list ---
  const pair = s => s ? s.trim().split(/\s+/).map(Number) : null;
  const projects = [...document.querySelectorAll('.project')].map(el => ({
    el, id: el.id, name: el.querySelector('h3').textContent, kind: el.dataset.star,
    wide: pair(el.dataset.at), tall: pair(el.dataset.atTall), to: (el.dataset.to || '').split(/\s+/).filter(Boolean)
  }));
  projects.forEach((p, i) => {
    const eye = document.createElement('div'); eye.className = 'eye'; eye.innerHTML = glyph(p.kind); p.el.prepend(eye);
    const li = document.createElement('li'); li.style.setProperty('--d', `${.35 + i * .09}s`);
    const a = document.createElement('a'); a.className = 'star'; a.href = '#' + p.id;
    a.setAttribute('role', 'button'); a.setAttribute('aria-expanded', 'false'); a.setAttribute('aria-controls', 'card');
    a.innerHTML = glyph(p.kind) + '<span></span>'; a.lastChild.textContent = p.name;
    li.append(a); list.append(li); p.li = li; p.a = a;
    a.addEventListener('click', e => { e.preventDefault(); open === p ? close(true) : show(p); });
    a.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); a.click(); } });
    for (const [on, ev] of [[1, 'pointerenter'], [1, 'focus'], [0, 'pointerleave'], [0, 'blur']]) a.addEventListener(ev, () => light(p, on));
  });

  const defs = document.createElementNS(NS, 'svg');
  defs.setAttribute('aria-hidden', 'true'); defs.setAttribute('class', 'defs');
  defs.innerHTML = [...tints].map(([c, id]) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset=".22" stop-color="${c}" stop-opacity=".5"/><stop offset=".5" stop-color="${c}" stop-opacity=".14"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('');
  sky.prepend(defs);

  // --- place everything ---
  const isTall = () => sky.clientWidth <= 760 || sky.clientWidth < sky.clientHeight * .9;
  const CENTER = { wide: [50, 40], tall: [50, 44] };
  let open = null, box = null, segs = [];
  function layout() {
    const W = sky.clientWidth, H = sky.clientHeight, tall = isTall(), key = tall ? 'tall' : 'wide', phone = W <= 760;
    const c = CENTER[key], cx = c[0] / 100 * W, cy = c[1] / 100 * H;
    sun.style.left = cx + 'px'; sun.style.top = cy + 'px';
    title.style.left = cx + 'px'; title.style.top = cy + (phone ? 26 : 34) + 'px';
    const t = { x0: cx - title.offsetWidth / 2 - 12, x1: cx + title.offsetWidth / 2 + 12, y0: cy, y1: cy + (phone ? 26 : 34) + title.offsetHeight + 12 };
    const put = [];
    for (const p of projects) if (p[key]) { p.x = p[key][0] / 100 * W; p.y = p[key][1] / 100 * H; put.push(p); }
    for (const p of projects) if (!p[key]) { place(p, put, W, H, t); put.push(p); }
    for (const p of projects) { const half = p.a.offsetWidth / 2 + 4; p.x = Math.min(Math.max(p.x, half), W - half); p.li.style.left = p.x + 'px'; p.li.style.top = p.y + 'px'; }
    lines.setAttribute('viewBox', `0 0 ${W} ${H}`); lines.replaceChildren(); segs = [];
    const mid = { id: 'center', x: cx, y: cy, r: phone ? 24 : 34 }, r = phone ? 27 : 38;
    for (const p of projects) for (const id of p.to.length ? p.to : [near(p, put)]) {
      const q = id === 'center' ? mid : projects.find(o => o.id === id); if (q) segs.push(draw(q, p, r, t));
    }
    sky.style.setProperty('--w', W);
    if (open) aim(open);
    paint(W, H, cx, cy);
  }
  // no place given: take the spot farthest from every other star, its label and the title
  function place(p, put, W, H, t) {
    let best = -1;
    for (let y = H * .14; y <= H * .82; y += 14) for (let x = 80; x <= W - 80; x += 14) {
      let d = Math.min(...put.map(q => Math.hypot(q.x - x, (q.y + 10 - y) * 1.15)), x + 40, W - x + 40);
      d = Math.min(d, Math.hypot(Math.max(t.x0 - x, 0, x - t.x1), Math.max(t.y0 - y, 0, y - t.y1)));
      if (d > best) { best = d; p.x = x; p.y = y; }
    }
  }
  const near = (p, put) => put.filter(q => q !== p).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0].id;
  // how far a line starts from a star, so it clears the drawing and the name under it
  function leave(n, ux, uy, r) {
    const name = n.a.lastChild, half = name.offsetWidth / 2 + 8, svg = n.a.firstChild.clientHeight / 2;
    const low = n.a.offsetHeight - svg - 2, high = low - name.offsetHeight;
    if (uy <= 0 || Math.abs(ux / uy) * high > half) return r;
    return Math.max(r, Math.min(low / uy, ux ? half / Math.abs(ux) : 1e9));
  }
  function draw(q, p, r, t) {
    const L = Math.hypot(p.x - q.x, p.y - q.y), ux = (p.x - q.x) / L, uy = (p.y - q.y) / L;
    let a = q.r || r;
    if (q.id === 'center' && uy > 0) { // leaving downward: start clear of the title
      const k = Math.min(uy ? (t.y1 - q.y) / uy : 1e9, ux ? ((ux > 0 ? t.x1 : t.x0) - q.x) / ux : 1e9), top = (t.y0 + 20 - q.y) / uy;
      if (top < k) a = Math.max(a, k);
    }
    if (q.a) a = leave(q, ux, uy, r);
    const b = L - leave(p, -ux, -uy, r);
    const l = document.createElementNS(NS, 'line');
    const at = { x1: q.x + ux * a, y1: q.y + uy * a, x2: q.x + ux * b, y2: q.y + uy * b };
    for (const k in at) l.setAttribute(k, at[k].toFixed(1));
    l.style.setProperty('--len', Math.max(0, b - a).toFixed(0)); l.style.setProperty('--d', `${.2 + segs.length * .1}s`);
    lines.append(l);
    return { l, ids: [q.id, p.id] };
  }
  const light = (p, on) => segs.forEach(s => s.ids.includes(p.id) && s.l.classList.toggle('lit', !!on || open === p));

  // --- open a star ---
  function aim(p) {
    const W = sky.clientWidth, H = sky.clientHeight;
    if (W <= 760) { // phone: the sky slides so the star sits above the card
      const free = H - card.offsetHeight - 14, s = 1.12;
      heavens.style.transform = `translate(${W / 2 - p.x * s}px,${Math.max(110, free / 2) - p.y * s}px) scale(${s})`;
      return;
    }
    heavens.style.transform = '';
    const w = card.offsetWidth, h = card.offsetHeight;
    const off = Math.max(64, p.a.offsetWidth / 2 + 14), x = p.x < W / 2 ? p.x + off : p.x - off - w;
    card.style.left = Math.min(Math.max(16, x), W - w - 16) + 'px';
    card.style.top = Math.min(Math.max(70, p.y - 60), H - h - 20) + 'px';
  }
  function show(p) {
    if (open) { const was = open; open = null; was.a.setAttribute('aria-expanded', 'false'); light(was, 0); }
    open = p; p.a.setAttribute('aria-expanded', 'true'); light(p, 1);
    const h = document.createElement('h2'); h.id = 'card-h'; h.textContent = p.name;
    const x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', 'Close');
    x.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15"/></svg>';
    x.addEventListener('click', () => close(true));
    card.replaceChildren(h, ...[...p.el.querySelectorAll('p')].map(n => n.cloneNode(true)), x);
    card.hidden = true; void card.offsetWidth; card.hidden = false; sky.classList.add('opened');
    aim(p); card.focus({ preventScroll: true });
    if (sky.getBoundingClientRect().top < 0 || sky.getBoundingClientRect().bottom > innerHeight + 4) sky.scrollIntoView({ block: 'start' });
  }
  function close(back) {
    if (!open) return;
    const p = open; open = null; card.hidden = true; heavens.style.transform = ''; sky.classList.remove('opened');
    p.a.setAttribute('aria-expanded', 'false'); light(p, 0);
    if (back) p.a.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(true); });
  sky.addEventListener('click', e => { if (!e.target.closest('.card,.star,.top')) close(false); });
  card.addEventListener('focusout', e => { if (e.relatedTarget && !card.contains(e.relatedTarget) && !e.relatedTarget.closest('.star')) close(false); });

  // --- the stars behind: seeded, so the sky is the same every visit ---
  function paint(W, H, cx, cy) {
    if (box && box[0] === W && box[1] === H) return; box = [W, H];
    const cv = $('field'), k = Math.min(devicePixelRatio || 1, 2), g = cv.getContext('2d');
    cv.width = W * k; cv.height = H * k; g.scale(k, k);
    let seed = 1893; const r = () => { seed = seed + 0x6D2B79F5 | 0; let n = Math.imul(seed ^ seed >>> 15, 1 | seed); n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n; return ((n ^ n >>> 14) >>> 0) / 4294967296; };
    const gauss = () => (r() + r() + r() + r() - 2) / 1.1, D = Math.hypot(W, H);
    // a soft band of light from corner to corner
    const band = (u, v) => [W / 2 + (u - .5) * D * .92 - v * .5, H / 2 - (u - .5) * D * .5 * (H / W > 1 ? 1.5 : 1) - v * .85];
    for (let i = 0; i < 46; i++) {
      const [x, y] = band(r(), gauss() * H * .1), R = H * (.08 + r() * .14), c = g.createRadialGradient(x, y, 0, x, y, R);
      c.addColorStop(0, 'rgba(126,150,214,.045)'); c.addColorStop(1, 'rgba(126,150,214,0)');
      g.fillStyle = c; g.fillRect(x - R, y - R, 2 * R, 2 * R);
    }
    const TINT = ['#cfdcff', '#ffffff', '#fff4e2', '#ffd9ae'];
    const dot = (x, y, m, a) => { g.globalAlpha = a; g.fillStyle = TINT[r() * TINT.length | 0]; g.beginPath(); g.arc(x, y, m, 0, 7); g.fill(); };
    for (let i = W * H / 900; i-- > 0;) { const [x, y] = band(r(), gauss() * H * .13); dot(x, y, .3 + r() * .4, .12 + r() * .4); }
    for (let i = W * H / 2600; i-- > 0;) { const m = Math.pow(r(), 7); dot(r() * W, r() * H, .45 + m * 1.2, .25 + r() * .5); }
    // faint chart circles around the centre star
    g.strokeStyle = '#9db0ee'; g.lineWidth = 1;
    for (let i = 1; i <= 5; i++) {
      const R = i * Math.max(W, H) * .125; g.globalAlpha = .085; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
      if (i === 3) for (let d = 0; d < 360; d += 5) { const a = d * Math.PI / 180, l = d % 30 ? 4 : 10; g.globalAlpha = .2; g.beginPath(); g.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.lineTo(cx + Math.cos(a) * (R + l), cy + Math.sin(a) * (R + l)); g.stroke(); }
    }
    g.globalAlpha = 1;
  }

  // wait briefly for the fonts, so names and lines are placed once
  Promise.race([document.fonts ? document.fonts.ready : 0, new Promise(go => setTimeout(go, 700))]).then(() => {
    layout(); sky.classList.add('ready');
    setTimeout(() => sky.classList.add('settled'), 3000);
    let raf; new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(layout); }).observe(sky);
  });
  if (matchMedia('(pointer:fine)').matches) $('hint').textContent = 'Pick a star to see what it is';
})();
