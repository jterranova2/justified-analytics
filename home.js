// The constellation as string art: brass nails in a painted board, thread wound between them, one lamp.
// Everything is drawn from the <article class="project"> list in index.html. No libraries, nothing sent anywhere.
(() => {
  const forced = location.hash.slice(1);
  if (forced === 'dark' || forced === 'light') document.documentElement.dataset.theme = forced;
  const $ = id => document.getElementById(id);
  const sky = $('sky'), title = $('title'), list = $('stars'), card = $('card'), lamp = $('lamp'), cv = $('threads'), g = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const TAU = Math.PI * 2, CREAM = '#fff3dc', GOLD = '#ffc54d', RED = '#ff6b3f', SKYB = '#9fdcff', MINT = '#8ff2d2', LILAC = '#dccfff', WHITE = '#ffffff';
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
  const on = (r, a, x = 0, y = 0) => [x + r * Math.cos(a), y + r * Math.sin(a)];

  // --- the string pictures. Each fits a circle of radius 1 around 0,0 and returns nails (n) and strands (s: from, to, colour).
  //     a: 0 at rest, 1 while someone is on it. t: seconds it has been moving.
  const ring = (count, r, step, c, x = 0, y = 0, turn = 0) => {
    const n = Array.from({ length: count }, (_, i) => on(r, turn + i / count * TAU - Math.PI / 2, x, y));
    return { n, s: n.map((p, i) => [p, n[(i + step) % count], c]) };
  };
  const join = (...f) => ({ n: f.flatMap(o => o.n), s: f.flatMap(o => o.s) });
  const FIGS = {
    plain: (a, t) => join(ring(8, .9, 3, CREAM, 0, 0, t * .3), ring(8, .5, 3, GOLD, 0, 0, -t * .3)),
    // two columns of records strung straight across, and the one that doesn't agree. Go near it and it falls into line.
    lines: a => {
      const n = [], s = [], N = 15, L = [], R = [];
      for (let i = 0; i < N; i++) { const y = -.86 + 1.72 * i / (N - 1), x = Math.sqrt(1 - y * y) * .98; L.push([-x, y]); R.push([x, y]); }
      n.push(...L, ...R);
      for (let i = 0; i < N; i++) if (i !== 5) s.push([L[i], R[i], CREAM]);
      const b = [lerp(R[11][0], R[5][0], a), lerp(R[11][1], R[5][1], a)];
      s.push([L[5], b, RED], [L[5], b, RED]);
      return { n, s };
    },
    bars: (a, t) => {
      const h = [.5, .85, .62, 1.2, .95, 1.5, 1.28, 1.72], n = [], s = [];
      h.forEach((v, i) => {
        const x = -.92 + i * .245, top = .84 - v * (1 - a * .3 * (1 + Math.sin(t * 2.4 + i * 1.3)) / 1.2), c = i === 7 ? GOLD : i % 2 ? SKYB : CREAM;
        const A = [x, .84], B = [x + .13, .84], C = [x, top], D = [x + .13, top];
        n.push(A, B, C, D); s.push([A, C, c], [B, D, c], [A, D, c], [B, C, c]);
        s.push([[x + .043, .84], [x + .043, top], c], [[x + .087, .84], [x + .087, top], c]);
      });
      return { n, s };
    },
    comet: (a, t) => {
      const H = [.56, -.52], P = [-.98, .12], Q = [-.2, .96], N = 17, A = [], B = [], s = [], run = Math.floor(t * 14) % N;
      for (let i = 0; i <= N; i++) { A.push([lerp(H[0], P[0], i / N), lerp(H[1], P[1], i / N)]); B.push([lerp(H[0], Q[0], i / N), lerp(H[1], Q[1], i / N)]); }
      for (let i = 0; i <= N; i++) s.push([A[i], B[N - i], a > .05 && i === run ? GOLD : SKYB]);
      const head = ring(10, .36, 3, CREAM, H[0], H[1], t * .8);
      return join({ n: [...A, ...B], s }, head);
    },
    // seven small stars, one for each public map
    cluster: (a, t) => join(...[[0, 0, .3], ...Array.from({ length: 6 }, (_, i) => [...on(.68, i * TAU / 6 + .26), [.27, .3, .23, .29, .25, .3][i]])]
      .map(([x, y, r], i) => ring(7, r, 3, [CREAM, GOLD, MINT, SKYB, RED, LILAC, CREAM][i], x, y, i * .4 + t * (i % 2 ? .5 : -.5)))),
    // the first Ferris wheel
    wheel: (a, t) => {
      const y = -.06, turn = t * .22, rim = ring(24, .92, 7, GOLD, 0, y, turn), hub = ring(12, .15, 5, CREAM, 0, y, turn);
      const s = [...rim.s, ...rim.n.map((p, i) => [p, rim.n[(i + 1) % 24], CREAM]), ...rim.n.filter((_, i) => i % 2 === 0).map((p, i) => [p, hub.n[i], CREAM])];
      return { n: [...rim.n, ...hub.n], s };
    },
    // a snow globe: glass, a hill of thread, and snow that stirs
    globe: (a, t) => {
      const N = 40, n = Array.from({ length: N }, (_, i) => on(.94, i / N * TAU)), s = n.map((p, i) => [p, n[(i + 3) % N], SKYB]);
      const lift = a * .05 * Math.sin(t * 2);
      for (let i = -3; i <= 9; i++) { const p = n[(i + N) % N], q = n[i + 14]; s.push([p, q, WHITE]); }
      const star = ring(6, .16, 2, CREAM, -.12, -.44 + lift, t * .9), two = ring(5, .1, 2, CREAM, .34, -.3 - lift * 2, -t * .9), three = ring(5, .08, 2, CREAM, .1, -.68 + lift * 2, t);
      return join({ n, s }, star, two, three);
    },
    flake: (a, t) => {
      const N = 7, turn = -Math.PI / 2 + t * .16, tip = [], n = [[0, 0]], s = [], arms = Array.from({ length: 6 }, (_, j) => Array.from({ length: N }, (_, i) => on(.6 * (i + 1) / N, turn + j * TAU / 6)));
      arms.forEach((A, j) => { const B = arms[(j + 1) % 6]; for (let i = 0; i < N; i++) s.push([A[i], B[N - 1 - i], LILAC]); });
      arms.forEach((A, j) => {
        const d = turn + j * TAU / 6, end = on(1, d), side = on(.012, d + Math.PI / 2); tip.push(end);
        s.push([[0, 0], end, WHITE], [side, [end[0] + side[0], end[1] + side[1]], WHITE]);
        for (const [r, l] of [[.6, .3], [.74, .2]]) { const o = on(r, d); n.push(o); for (const k of [-1, 1]) { const e = on(l, d + k * .95, o[0], o[1]); n.push(e); s.push([o, e, WHITE], [on(r - .05, d), e, WHITE]); } }
      });
      return { n: [...tip, ...n, ...arms.flat()], s };
    },
    // Tinker's face, and it blinks
    eyes: (a, t) => {
      const n = [], N = 32, s = [], shut = a ? Math.max(.12, Math.min(1, Math.abs(Math.sin(t * 1.5)) * 4)) : 1;
      for (let i = 0; i < N; i++) { const q = i / N * TAU, c = Math.cos(q), d = Math.sin(q), k = .84 / Math.pow(Math.pow(Math.abs(c), 4.5) + Math.pow(Math.abs(d), 4.5), 1 / 4.5); n.push([c * k * 1.08, d * k]); }
      n.forEach((p, i) => s.push([p, n[(i + 5) % N], MINT]));
      for (const x of [-.3, .3]) {
        const P = [], Q = []; for (let i = 0; i < 6; i++) { const y = (-.3 + i * .12) * shut - .02; P.push([x - .11, y]); Q.push([x + .11, y]); }
        n.push(...P, ...Q); for (let i = 0; i < 6; i++) { s.push([P[i], Q[i], WHITE]); if (i < 5) s.push([P[i], Q[i + 1], WHITE], [Q[i], P[i + 1], WHITE]); }
      }
      return { n, s };
    },
    // Justified Analytics itself: straight threads that add up to a curved star
    main: () => {
      const N = 20, n = [], s = [], arm = (d, r) => Array.from({ length: N }, (_, i) => on(r * (i + 1) / N, d));
      const small = [1, 3, 5, 7].map(k => arm(k * TAU / 8, .5)), big = [0, 1, 2, 3].map(k => arm(k * TAU / 4, 1));
      for (const [set, c, step] of [[small, GOLD, 2], [big, CREAM, 1]]) set.forEach((A, j) => { const B = set[(j + 1) % 4]; for (let i = 0; i < N; i += step) s.push([A[i], B[N - 1 - i], c]); });
      big.forEach(A => n.push(...A)); small.forEach(A => n.push(A[N - 1], A[N - 5], A[N - 9]));
      return { n: [[0, 0], ...n], s };
    }
  };

  // --- drawing: shadows first, then thread, then nails ---
  const light = { x: 0, y: 0, tx: 0, ty: 0, reach: 460 };
  const cast = (x, y, h) => { let dx = (x - light.x) / light.reach * h, dy = (y - light.y) / light.reach * h; const m = Math.hypot(dx, dy), k = m > h * 1.9 ? h * 1.9 / m : 1; return [x + dx * k, y + dy * k + h * .12]; };
  function strandsPath(c, items, h) {
    c.beginPath();
    for (const q of items) {
      const [x1, y1, x2, y2, bx, by] = q, A = h ? cast(x1, y1, h) : q, B = h ? cast(x2, y2, h) : [x2, y2];
      c.moveTo(A[0], A[1]);
      if (bx || by) c.quadraticCurveTo((A[0] + B[0]) / 2 + bx * 2, (A[1] + B[1]) / 2 + by * 2, B[0], B[1]); else c.lineTo(B[0], B[1]);
    }
  }
  function render(c, strands, nails, size) {
    const thin = strands.filter(q => !q[7]), cord = strands.filter(q => q[7]);
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(8,18,86,.34)'; c.lineWidth = 1.5 * size; strandsPath(c, thin, 8 * size); c.stroke();
    c.lineWidth = 3 * size; strandsPath(c, cord, 11 * size); c.stroke();
    c.strokeStyle = 'rgba(8,18,86,.42)'; c.lineWidth = 3.2 * size; c.beginPath();
    for (const [x, y] of nails) { const p = cast(x, y, 11 * size); c.moveTo(x, y); c.lineTo(p[0], p[1]); } c.stroke();
    const by = new Map(); for (const q of thin) (by.get(q[6]) || by.set(q[6], []).get(q[6])).push(q);
    for (const [col, items] of by) { c.strokeStyle = col; c.lineWidth = 1.05 * size; strandsPath(c, items, 0); c.stroke(); }
    if (cord.length) { // a thicker, two-ply cord
      c.strokeStyle = '#d9c7a2'; c.lineWidth = 2.6 * size; strandsPath(c, cord, 0); c.stroke();
      c.strokeStyle = '#fffaf0'; c.lineWidth = 1.7 * size; c.lineCap = 'butt'; c.setLineDash([3.4 * size, 2 * size]); strandsPath(c, cord, 0); c.stroke(); c.setLineDash([]);
    }
    const r = 1.95 * size;
    c.fillStyle = '#8a5a17'; c.beginPath(); for (const [x, y] of nails) { c.moveTo(x + r, y + .5); c.arc(x, y + .5, r, 0, TAU); } c.fill();
    c.fillStyle = '#e9b862'; c.beginPath(); for (const [x, y] of nails) { c.moveTo(x + r * .86, y); c.arc(x, y, r * .86, 0, TAU); } c.fill();
    c.fillStyle = '#fff8e2'; c.beginPath();
    for (const [x, y] of nails) { const d = Math.hypot(light.x - x, light.y - y) || 1, X = x + (light.x - x) / d * r * .36, Y = y + (light.y - y) / d * r * .36; c.moveTo(X + r * .38, Y); c.arc(X, Y, r * .38, 0, TAU); } c.fill();
  }

  // --- read the list ---
  const pair = s => s ? s.trim().split(/\s+/).map(Number) : null;
  const projects = [...document.querySelectorAll('.project')].map(el => ({
    el, id: el.id, name: el.querySelector('h3').textContent, fig: FIGS[el.dataset.star] || FIGS.plain,
    wide: pair(el.dataset.at), tall: pair(el.dataset.atTall), to: (el.dataset.to || '').split(/\s+/).filter(Boolean), a: 0, t: 0, v: 0, want: 0
  }));
  projects.forEach(p => {
    const li = document.createElement('li'), a = document.createElement('a'); a.className = 'star'; a.href = '#' + p.id;
    a.setAttribute('role', 'button'); a.setAttribute('aria-expanded', 'false'); a.setAttribute('aria-controls', 'card');
    a.innerHTML = '<i></i><span></span>'; a.lastChild.textContent = p.name;
    li.append(a); list.append(li); p.li = li; p.btn = a;
    a.addEventListener('click', e => { e.preventDefault(); open === p ? close(true) : show(p); });
    a.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); a.click(); } });
    for (const [w, ev] of [[1, 'pointerenter'], [1, 'focus'], [0, 'pointerleave'], [0, 'blur']]) a.addEventListener(ev, () => { if (w && !p.want) p.v = 1; p.want = w; wake(); });
  });
  // the same pictures, small, beside each entry in the list
  function tiles() {
    for (const p of projects) {
      const S = 92, k = Math.min(devicePixelRatio || 1, 2), c = document.createElement('canvas'); c.className = 'eye'; c.width = c.height = S * k; c.setAttribute('aria-hidden', 'true');
      const x = c.getContext('2d'); x.scale(k, k); board(x, S, S, 7);
      const keep = { ...light }; light.x = -40; light.y = -120;
      const f = p.fig(0, 0), R = 33, at = ([u, v]) => [S / 2 + u * R, S / 2 + v * R];
      render(x, f.s.map(([m, n, col]) => [...at(m), ...at(n), 0, 0, col]), f.n.map(at), .62);
      Object.assign(light, keep); p.el.prepend(c);
    }
  }

  // --- place everything ---
  const isTall = () => sky.clientWidth <= 760 || sky.clientWidth < sky.clientHeight * .9;
  let W = 0, H = 0, R = 60, open = null, cords = [], main = { x: 0, y: 0, rx: 0, ry: 0 }, box = '';
  function layout() {
    W = sky.clientWidth; H = sky.clientHeight;
    const tall = isTall(), key = tall ? 'tall' : 'wide', phone = W <= 760;
    R = phone ? clamp(Math.min(W * .1, H * .052), 32, 52) : clamp(Math.min(W * .046, H * .076), 44, 84);
    sky.style.setProperty('--R', R + 'px');
    main = { x: W / 2, y: H * (tall ? .345 : .325), rx: tall ? Math.min(W * .3, 230) : clamp(W * .165, 150, 300), ry: H * (tall ? .1 : .165) };
    title.style.left = main.x + 'px'; title.style.top = main.y + main.ry + (phone ? 14 : 16) + 'px';
    const T = { x0: main.x - title.offsetWidth / 2 - 14, x1: main.x + title.offsetWidth / 2 + 14, y0: title.offsetTop - 2, y1: title.offsetTop + title.offsetHeight + 10 };
    const put = [];
    for (const p of projects) if (p[key]) { p.x = p[key][0] / 100 * W; p.y = p[key][1] / 100 * H; put.push(p); }
    for (const p of projects) if (!p[key]) { place(p, put, { ...T, y0: main.y - main.ry }); put.push(p); }
    for (const p of projects) {
      const name = p.btn.lastChild, half = Math.max(name.offsetWidth / 2, R) + 6; p.x = clamp(p.x, half, W - half);
      p.li.style.left = p.x + 'px'; p.li.style.top = p.y + 'px';
      p.tag = { x0: p.x - name.offsetWidth / 2 - 6, x1: p.x + name.offsetWidth / 2 + 6, y0: p.y + R + 3, y1: p.y + R + 12 + name.offsetHeight };
      p.rest = p.fig(0, 0).n.map(([u, v]) => [p.x + u * R, p.y + v * R]);
      p.below = [.1, .3, .5, .7, .9].map(f => [lerp(p.tag.x0, p.tag.x1, f), p.tag.y1 + 3]); // or hang from just under the name
    }
    // cords: the shortest run between two nails that crosses no name and no other picture
    const under = [.12, .32, .5, .68, .88].map(f => [lerp(T.x0, T.x1, f), T.y1 + 4]);
    const mid = { id: 'center', rest: [[main.x - main.rx, main.y], [main.x + main.rx, main.y], [main.x, main.y - main.ry], ...under] };
    const walls = [T, ...projects.map(p => p.tag)]; cords = [];
    projects.forEach(p => { for (const id of p.to.length ? p.to : [near(p, put)]) {
      const q = id === 'center' ? mid : projects.find(o => o.id === id); if (!q) continue;
      let best = 1e9, hit;
      const A = q.below ? [...q.rest, ...q.below] : q.rest, B = [...p.rest, ...p.below];
      for (const a of A) for (const b of B) {
        let d = Math.hypot(a[0] - b[0], a[1] - b[1]) + (q.below && q.below.includes(a) ? 60 : 0) + (p.below.includes(b) ? 60 : 0); if (d > best) continue;
        if (q !== mid && toLine(main.x, main.y, a, b) < main.rx * .45) d += 900;
        for (const w of walls) if (crosses(a, b, w)) d += 900;
        for (const o of projects) if (o !== p && o !== q && toLine(o.x, o.y, a, b) < R + 4) d += 900;
        if (d < best) { best = d; hit = [a, b]; }
      }
      cords.push({ a: hit[0], b: hit[1], ids: [q.id, p.id], v: 0, i: cords.length });
    } });
    const k = lite ? 1 : Math.min(devicePixelRatio || 1, 2);
    cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0);
    if (box !== W + 'x' + H) {
      box = W + 'x' + H; const f = $('field'), c = f.getContext('2d'); f.width = W * k; f.height = H * k; c.scale(k, k); board(c, W, H, 1893, true);
      light.tx = W * .22; light.ty = -H * .12; if (still || introAt === null) { light.x = light.tx; light.y = light.ty; }
    }
    if (open) aim(open);
    frame(performance.now());
  }
  function crosses(a, b, w) { // does a-b touch the box w
    let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [p, q] of [[-dx, a[0] - w.x0], [dx, w.x1 - a[0]], [-dy, a[1] - w.y0], [dy, w.y1 - a[1]]]) {
      if (!p) { if (q < 0) return false; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); if (t0 > t1) return false; }
    }
    return true;
  }
  function toLine(x, y, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y); }
  // no place given: take the spot farthest from every other picture, its name and the title
  function place(p, put, t) {
    let best = -1;
    for (let y = H * .13; y <= H * .82; y += 14) for (let x = R + 14; x <= W - R - 14; x += 14) {
      let d = Math.min(...put.map(q => Math.hypot(q.x - x, (q.y + 10 - y) * 1.15)), x + 40, W - x + 40);
      d = Math.min(d, Math.hypot(Math.max(t.x0 - x, 0, x - t.x1), Math.max(t.y0 - y, 0, y - t.y1)));
      if (d > best) { best = d; p.x = x; p.y = y; }
    }
  }
  const near = (p, put) => put.filter(q => q !== p).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0].id;

  // --- the board: cobalt paint over wood, flecked with white like a band of stars. Seeded, so it is the same every visit. ---
  function board(c, W, H, seed, big) {
    const r = () => { seed = seed + 0x6D2B79F5 | 0; let n = Math.imul(seed ^ seed >>> 15, 1 | seed); n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n; return ((n ^ n >>> 14) >>> 0) / 4294967296; };
    c.fillStyle = '#2443c4'; c.fillRect(0, 0, W, H); c.lineCap = 'round';
    // the grain, telegraphing through the paint
    for (let i = 0, N = big ? H * .42 : 30; i < N; i++) {
      const y = r() * H, w = .5 + r() * (big ? 2.6 : 1), dark = r() < .6, bend = (r() - .5) * 26, x0 = r() * W * 1.2 - W * .3, len = W * (.15 + r() * .8);
      c.strokeStyle = dark ? `rgba(10,24,110,${.04 + r() * .11})` : `rgba(150,178,255,${.03 + r() * .08})`; c.lineWidth = w;
      c.beginPath(); c.moveTo(x0, y); c.bezierCurveTo(x0 + len * .3, y + bend, x0 + len * .7, y - bend, x0 + len, y + (r() - .5) * 8); c.stroke();
    }
    const nz = document.createElement('canvas'); nz.width = nz.height = 180; const n = nz.getContext('2d'), im = n.createImageData(180, 180);
    for (let i = 0; i < im.data.length; i += 4) { const v = r() < .5 ? 0 : 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = r() * 17; } n.putImageData(im, 0, 0);
    c.fillStyle = c.createPattern(nz, 'repeat'); c.fillRect(0, 0, W, H);
    if (!big) return;
    const gauss = () => (r() + r() + r() + r() - 2) / 1.1, D = Math.hypot(W, H);
    const band = (u, v) => [W / 2 + (u - .5) * D * .92 - v * .5, H / 2 - (u - .5) * D * .5 * (H / W > 1 ? 1.5 : 1) - v * .85];
    const fleck = (x, y, m, a) => { c.globalAlpha = a; c.fillStyle = r() < .82 ? '#ffffff' : '#ffd98a'; c.beginPath(); c.ellipse(x, y, m, m * (.7 + r() * .3), r() * 3, 0, TAU); c.fill(); };
    for (let i = W * H / 1100; i-- > 0;) { const [x, y] = band(r(), gauss() * H * .15); fleck(x, y, .35 + Math.pow(r(), 5) * 1.7, .25 + r() * .6); }
    for (let i = W * H / 5200; i-- > 0;) fleck(r() * W, r() * H, .4 + Math.pow(r(), 6) * 1.7, .3 + r() * .5);
    // chalk circles around the centre, from laying it out
    c.strokeStyle = '#ffffff';
    for (let i = 1; i <= 5; i++) {
      const q = i * Math.max(W, H) * .125; c.lineWidth = 1; c.globalAlpha = .13; c.setLineDash([1, 1.6]); c.beginPath(); c.arc(main.x, main.y, q, 0, TAU); c.stroke(); c.setLineDash([]);
      if (i === 3) for (let d = 0; d < 360; d += 5) { const a = d * Math.PI / 180, l = d % 30 ? 4 : 10; c.globalAlpha = .26; c.beginPath(); c.moveTo(...on(q, a, main.x, main.y)); c.lineTo(...on(q + l, a, main.x, main.y)); c.stroke(); }
    }
    c.globalAlpha = 1;
  }

  // --- one frame ---
  let introAt = null, last = 0, raf = 0, started = false, lite = false, slow = 0, seen = 0;
  const INTRO = 3.4;
  function gather(now) {
    const e = introAt === null ? 99 : (now - introAt) / 1000, strands = [], nails = [];
    const wind = (f, at, delay, dur, v) => {
      const k = clamp((e - delay) / dur, 0, 1); if (e > delay - .25) for (const q of f.n) nails.push(at(q));
      const N = f.s.length * ease(k);
      for (let i = 0; i < N; i++) {
        const [a, b, c] = f.s[i], A = at(a); let B = at(b); const part = Math.min(1, N - i); if (part < 1) B = [lerp(A[0], B[0], part), lerp(A[1], B[1], part)];
        let bx = 0, by = 0; if (v > .01) { const w = v * .055 * Math.sin(now / 21 + i * 1.7); bx = -(B[1] - A[1]) * w; by = (B[0] - A[0]) * w; }
        strands.push([A[0], A[1], B[0], B[1], bx, by, c]);
      }
    };
    cords.forEach(o => {
      const k = ease(clamp((e - 1.1 - o.i * .12) / .7, 0, 1)); if (e > .8 + o.i * .12) nails.push(o.a, o.b); if (!k) return;
      const [x1, y1] = o.a, x2 = lerp(x1, o.b[0], k), y2 = lerp(y1, o.b[1], k), L = Math.hypot(x2 - x1, y2 - y1) || 1, w = Math.sign(o.v) * Math.min(Math.abs(o.v), L * .05) * Math.sin(now / 17);
      strands.push([x1, y1, x2, y2, -(y2 - y1) / L * w, (x2 - x1) / L * w, CREAM, 1]);
    });
    const m = FIGS.main(); wind(m, ([u, v]) => [main.x + u * main.rx * (Math.abs(u * v) > .001 ? .74 : 1), main.y + v * main.ry * (Math.abs(u * v) > .001 ? 1.1 : 1)], 0, 1.5, 0);
    projects.forEach((p, i) => { const s = R * (1 + .1 * ease(p.a)); wind(p.fig(p.a, p.t), ([u, v]) => [p.x + u * s, p.y + v * s], .35 + i * .13, 1.5, p.v); });
    return { strands, nails, busy: e < INTRO };
  }
  function frame(now) {
    raf = 0; const dt = clamp((now - last) / 1000 || 0, 0, .1); last = now; // clamped: a slow browser can hand back an earlier time
    let busy = false;
    if (!lite && started && dt && ++seen < 40 && (slow += dt) > seen * .05 && seen > 14) { lite = true; const k = 1; cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0); } // a slow machine draws it a little softer
    for (const p of projects) {
      const w = p.want || open === p ? 1 : 0;
      if (still) p.a = w; else { p.a = Math.abs(w - p.a) < .01 ? w : p.a + (w - p.a) * Math.min(1, dt * 6); if (p.a > 0) { p.t += dt * p.a; busy = true; } p.v *= Math.exp(-dt * 5); if (p.v > .01) busy = true; else p.v = 0; }
    }
    for (const o of cords) { o.v *= Math.exp(-dt * 3.4); if (Math.abs(o.v) > .15) busy = true; else o.v = 0; }
    const far = Math.hypot(light.tx - light.x, light.ty - light.y);
    if (still) { light.x = light.tx; light.y = light.ty; } else if (far > .6) { const k = 1 - Math.exp(-dt * 4.2); light.x += (light.tx - light.x) * k; light.y += (light.ty - light.y) * k; busy = true; }
    lamp.style.transform = `translate(${light.x.toFixed(1)}px,${light.y.toFixed(1)}px)`;
    const f = gather(now); g.clearRect(0, 0, W, H); render(g, f.strands, f.nails, W <= 760 ? .86 : clamp(R / 62, .9, 1.25));
    if ((busy || f.busy) && started) wake();
  }
  function wake() { if (still) { frame(performance.now()); return; } if (!raf) { if (performance.now() - last > 200) last = performance.now(); raf = requestAnimationFrame(frame); } }

  // --- the lamp follows the pointer; a pointer drawn across a cord plucks it ---
  let from = null;
  if (!still) {
    sky.addEventListener('pointermove', e => {
      const b = sky.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      light.tx = x; light.ty = y - 40;
      if (from) for (const o of cords) {
        const side = (px, py) => (o.b[0] - o.a[0]) * (py - o.a[1]) - (o.b[1] - o.a[1]) * (px - o.a[0]), s0 = side(from[0], from[1]), s1 = side(x, y);
        if (s0 * s1 < 0 && toLine((x + from[0]) / 2, (y + from[1]) / 2, o.a, o.b) < 40) o.v = clamp(Math.hypot(x - from[0], y - from[1]) * .5, 4, 13) * Math.sign(s1);
      }
      from = [x, y]; wake();
    });
    sky.addEventListener('pointerleave', () => { from = null; light.tx = W * .22; light.ty = -H * .12; wake(); });
    sky.addEventListener('pointerdown', e => { const b = sky.getBoundingClientRect(); light.tx = e.clientX - b.left; light.ty = e.clientY - b.top - 40; from = null; wake(); });
  }

  // --- open a star ---
  function aim(p) {
    const w = card.offsetWidth, h = card.offsetHeight;
    if (W <= 760) { card.style.left = ''; const low = p.y > H / 2; card.style.top = (low ? Math.max(84, (p.y - R - h) / 2) : Math.min(H - h - 26, p.y + R + 70)) + 'px'; return; }
    const off = Math.max(R + 34, p.btn.offsetWidth / 2 + 18), x = p.x < W / 2 ? p.x + off : p.x - off - w;
    card.style.left = clamp(x, 16, W - w - 16) + 'px'; card.style.top = clamp(p.y - 40, 96, Math.max(96, H - h - 34)) + 'px';
  }
  function show(p) {
    if (open) { open.btn.setAttribute('aria-expanded', 'false'); open = null; }
    open = p; p.btn.setAttribute('aria-expanded', 'true');
    for (const o of cords) if (o.ids.includes(p.id)) o.v = 9;
    const h = document.createElement('h2'); h.id = 'card-h'; h.textContent = p.name;
    const x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', 'Close');
    x.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15"/></svg>';
    x.addEventListener('click', () => close(true));
    card.replaceChildren(h, ...[...p.el.querySelectorAll('p')].map(n => n.cloneNode(true)), x);
    card.hidden = true; void card.offsetWidth; card.hidden = false; sky.classList.add('opened');
    aim(p); card.focus({ preventScroll: true }); wake();
    if (sky.getBoundingClientRect().top < 0 || sky.getBoundingClientRect().bottom > innerHeight + 4) sky.scrollIntoView({ block: 'start' });
  }
  function close(back) {
    if (!open) return;
    const p = open; open = null; card.hidden = true; sky.classList.remove('opened'); p.btn.setAttribute('aria-expanded', 'false'); wake();
    if (back) p.btn.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(true); });
  sky.addEventListener('click', e => { if (!e.target.closest('.card,.star,.top')) close(false); });
  card.addEventListener('focusout', e => { if (e.relatedTarget && !card.contains(e.relatedTarget) && !e.relatedTarget.closest('.star')) close(false); });

  // wait briefly for the fonts, so names and cords are placed once
  Promise.race([document.fonts ? document.fonts.ready : 0, new Promise(go => setTimeout(go, 700))]).then(() => {
    if (!still) { introAt = performance.now() + 150; light.x = sky.clientWidth * .95; light.y = sky.clientHeight * .1; }
    started = true; layout(); tiles(); sky.classList.add('ready'); wake();
    let wait; new ResizeObserver(() => { cancelAnimationFrame(wait); wait = requestAnimationFrame(() => { if (W !== sky.clientWidth || H !== sky.clientHeight) layout(); }); }).observe(sky);
  });
  if (matchMedia('(pointer:fine)').matches) $('hint').textContent = 'Pick a star to see what it is';
})();
