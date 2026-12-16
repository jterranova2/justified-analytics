// The engine's demo screen. Everything runs in the browser; files dropped here are never uploaded.
import { parseCSV, toCSV } from './engine/csv.js';
import { autoMap, toRecords, reconcile, emptyRules, keyFields, ENGINE_VERSION } from './engine/core.js';
import { escapeHtml as esc, stringDiff, lowFirst } from './engine/util.js';
import { PACKS, packById } from './packs/index.js?v=4';

const $ = (id) => document.getElementById(id);
// #dark or #light in the address picks a theme (for screenshots); otherwise it follows the device.
{ const t = location.hash.slice(1); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; }
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be off */ } },
};
const money = (n) => '$' + Math.round(n || 0).toLocaleString('en-US');
const num = (n) => Number(n || 0).toLocaleString('en-US');
const pct = (x) => (x * 100).toFixed(1) + '%';
// A side's short name inside a sentence: lower case, except an all-caps one like PO.
const low = (s) => (s === s.toUpperCase() ? s : s.toLowerCase());

const SOON = [
  { name: 'Trucking', blurb: 'Stops on the route against what the driver scanned. Next pack.' },
  { name: 'Event rental', blurb: 'Kit that went out against kit that came back. Next pack.' },
];

const state = {
  packId: packById(store.get('ja-recon:pack-v2', 'load-list')).id,
  seed: { invoice: 7, 'load-list': 12, inventory: 21 },
  rightFormat: 'edi',
  sources: null, tables: null, mapping: { left: null, right: null },
  rules: emptyRules(), result: null, filter: 'all', open: new Set(), ms: 0, sampleTitle: '',
};
const pack = () => packById(state.packId);

// ---------- data in ----------

const rulesKey = () => 'ja-recon:rules:' + state.packId;
function loadRules() { const r = store.get(rulesKey(), null); state.rules = r && Array.isArray(r.aliases) ? { ...emptyRules(), ...r } : emptyRules(); }
const saveRules = () => store.set(rulesKey(), state.rules);

function loadSample() {
  const p = pack();
  const s = p.sample(state.seed[p.id], { rightFormat: state.rightFormat });
  state.sampleTitle = s.title;
  state.sources = { left: { ...s.left, sample: true }, right: { ...s.right, sample: true } };
  state.mapping = { left: null, right: null };
  readTables();
}

function readTable(src) {
  const edi = pack().connectors?.edi;
  if (edi && (src.format === 'edi' || edi.detect(src.text))) {
    const t = edi.read(src.text);
    return { ...t, kind: `EDI ${t.meta?.type || ''}`.trim() };
  }
  return { ...parseCSV(src.text), kind: 'CSV' };
}

function readTables() {
  state.tables = { left: readTable(state.sources.left), right: readTable(state.sources.right) };
  for (const side of ['left', 'right']) {
    if (!state.mapping[side]) state.mapping[side] = autoMap(state.tables[side].headers, pack());
  }
}

function run() {
  const p = pack();
  const missing = ['left', 'right'].filter((side) => !keyFields(p).every((k) => state.mapping[side][k]));
  if (missing.length) { state.result = null; state.missing = missing; render(); $('mapping').open = true; return; }
  state.missing = null;
  const t0 = performance.now();
  state.result = reconcile({
    pack: p, rules: state.rules,
    left: { name: state.sources.left.name, records: toRecords(state.tables.left, state.mapping.left, p, 'left') },
    right: { name: state.sources.right.name, records: toRecords(state.tables.right, state.mapping.right, p, 'right') },
  });
  state.ms = performance.now() - t0;
  render();
}

// ---------- drawing ----------

function render() {
  const p = pack();
  $('ver').textContent = 'v' + ENGINE_VERSION;
  $('packs').innerHTML = PACKS.map((x) => `<button class="pack" role="tab" type="button" data-pack="${x.id}" aria-selected="${x.id === p.id}"><b>${esc(x.industry)}</b><span>${esc(x.name)}. ${esc(x.blurb)}</span></button>`).join('')
    + SOON.map((x) => `<div class="pack soon" aria-disabled="true"><b>${esc(x.name)}</b><span>${esc(x.blurb)}</span></div>`).join('');
  $('fmtWrap').innerHTML = p.connectors?.edi && state.sources.right.sample
    ? `<label class="fine" for="fmt">Terminal file as </label><select id="fmt"><option value="edi"${state.rightFormat === 'edi' ? ' selected' : ''}>EDIFACT (CODECO gate-in)</option><option value="csv"${state.rightFormat === 'csv' ? ' selected' : ''}>CSV</option></select>`
    : '';
  renderSources(p);
  renderMapping(p);
  renderResults(p);
  $('foot').textContent = `Engine ${ENGINE_VERSION} · ${p.name} pack · ${state.sources.left.sample && state.sources.right.sample ? state.sampleTitle + '. ' : ''}All sample data is made up. ${p.costNote}`;
}

function renderSources(p) {
  $('sources').innerHTML = ['left', 'right'].map((side) => {
    const s = state.sources[side], t = state.tables[side];
    return `<div class="src" data-side="${side}">
      <h3>${esc(p.sides[side].label)}</h3>
      <div class="file">${esc(s.name)}</div>
      <div class="meta"><span class="tag">${esc(t.kind)}</span>${num(t.rows.length)} rows${s.sample ? ' · made-up sample' : ' · your file'}</div>
      <div class="pick"><label class="btn small quiet">Use my own file<input type="file" data-file="${side}" accept=".csv,.txt,.edi,.edifact,text/csv,text/plain"></label><span class="fine">or drop it here</span></div>
    </div>`;
  }).join('');
}

function renderMapping(p) {
  $('mapBody').innerHTML = `<div class="maps">${['left', 'right'].map((side) => {
    const headers = state.tables[side].headers;
    return `<table><caption class="fine" style="text-align:left;padding:4px 6px">${esc(p.sides[side].label)}</caption>${Object.entries(p.fields).map(([f, def]) => `
      <tr><td>${esc(def.label)}${keyFields(p).includes(f) ? ' (key)' : ''}</td><td><select data-map="${side}" data-field="${f}" aria-label="${esc(def.label)}, ${esc(p.sides[side].short)} column">
        <option value="">Not in this file</option>${headers.map((h) => `<option${state.mapping[side][f] === h ? ' selected' : ''}>${esc(h)}</option>`).join('')}
      </select></td></tr>`).join('')}</table>`;
  }).join('')}</div>`;
}

const show = (p, field, v) => (p.display?.[field] ? p.display[field](v) : v === '' || v == null ? 'none' : typeof v === 'number' ? num(v) : String(v));

function detail(p, e) {
  const L = p.sides.left, R = p.sides.right;
  if (e.type === 'variance') {
    return e.diffs.map((d) => {
      const ch = typeof d.delta === 'number' && d.left ? ` (${d.delta > 0 ? '+' : ''}${((d.delta / d.left) * 100).toFixed(1)}%)` : '';
      return `${d.label}: ${low(L.short)} ${show(p, d.field, d.left)}, ${low(R.short)} ${show(p, d.field, d.right)}${ch}`;
    }).join('. ');
  }
  if (e.type === 'leftOnly') return `In ${L.phrase} (line ${e.left.line}), missing from ${R.phrase}. ${p.context(e.left)}`;
  if (e.type === 'rightOnly') return `In ${R.phrase} (line ${e.right.line}), missing from ${L.phrase}. ${p.context(e.right)}`;
  if (e.type === 'duplicate') return `${e.note}. ${p.context(e[e.side])}`;
  if (e.type === 'suggested') return `${L.short} ${e.left.key}, ${low(R.short)} ${e.right.key}. ${e.near.reason}.`;
  return '';
}

function marked(s, other) {
  const d = stringDiff(s, other);
  const pos = new Set(d.kind === 'far' ? [] : d.pos);
  return [...String(s)].map((ch, i) => (pos.has(i) ? `<mark>${esc(ch)}</mark>` : esc(ch))).join('');
}

const TYPE_GROUPS = [
  ['all', 'All', () => true],
  ['high', 'High priority', (e) => e.severity === 'high'],
  ['ghost', 'Missing or extra', (e) => e.type === 'leftOnly' || e.type === 'rightOnly'],
  ['variance', 'Values differ', (e) => e.type === 'variance'],
  ['suggested', 'Likely typos', (e) => e.type === 'suggested'],
  ['duplicate', 'Duplicates', (e) => e.type === 'duplicate'],
];

function renderResults(p) {
  const r = state.result;
  if (!r) {
    const sides = state.missing.map((s) => p.sides[s].phrase).join(' and ');
    const keyName = keyFields(p).map((k) => p.fields[k].label).join(' and ');
    $('headline').textContent = '';
    $('kpis').innerHTML = `<div class="kpi" style="grid-column:1/-1"><small>Waiting for one choice</small><div class="s">Pick which column holds the ${esc(keyName)} in ${esc(sides)}, under "Columns the engine matched up" above.</div></div>`;
    for (const id of ['flow', 'suggest', 'chips', 'queue', 'rules', 'steps', 'audit']) $(id).innerHTML = '';
    return;
  }
  const s = r.summary, L = p.sides.left, R = p.sides.right;
  $('headline').textContent = `${s.headline}. Ran in ${Math.max(1, Math.round(state.ms))} ms.`;
  $('kpis').innerHTML = `
    <div class="kpi good"><small>Agreement</small><div class="n">${pct(s.agreement)}</div><div class="s">${num(s.clean)} of ${num(s.items)} ${esc(p.unitPlural)} agree on every field</div><div class="meter"><i style="width:${(s.agreement * 100).toFixed(1)}%"></i></div></div>
    <div class="kpi flag"><small>Need a look</small><div class="n">${num(s.exceptions)}</div><div class="s">${num(s.bySeverity.high)} high priority</div></div>
    <div class="kpi"><small>Missing or extra</small><div class="n">${num(s.leftOnly)} / ${num(s.rightOnly)}</div><div class="s">only ${esc(low(L.short))} / only ${esc(low(R.short))}</div></div>
    <div class="kpi"><small>Likely typos</small><div class="n">${num(s.suggested)}</div><div class="s">${s.suggested ? 'waiting for your call' : 'none left to confirm'}</div></div>
    <div class="kpi flag"><small>Value in question</small><div class="n">${money(s.valueAtRisk)}</div><div class="s">${esc(p.costShort || 'sample assumptions')}</div></div>`;
  $('flowNote').textContent = `${num(s.pairs)} matched pairs. ${p.tolerancesNote || ''}`;
  drawFlow();

  const sugg = r.exceptions.filter((e) => e.type === 'suggested');
  $('suggest').innerHTML = sugg.length ? `<div class="panel-h"><h3>Confirm these matches</h3><span class="fine">Your answer becomes a rule the next run uses.</span></div><div class="sugg">${sugg.map((e) => {
    const kindLabel = p.nearKinds?.[e.near.kind] || e.near.reason;
    return `<div class="scard"><h3>${esc(p.ghost.suggested.title)}</h3>
      <dl class="pairs"><dt>${esc(L.short)}</dt><dd>${marked(e.left.key, e.right.key)}</dd><dt>${esc(R.short)}</dt><dd>${marked(e.right.key, e.left.key)}</dd></dl>
      <p class="why">${esc(e.near.reason)}. Match score ${Math.round(e.near.score * 100)} of 100.</p>
      <label class="always"><input type="checkbox" data-always="${e.id}"> From now on, accept this kind on its own: ${esc(lowFirst(kindLabel))}</label>
      <div class="go"><button class="btn primary small" type="button" data-accept="${e.id}">Yes, same ${esc(p.unit)}</button><button class="btn small" type="button" data-reject="${e.id}">No, different</button></div>
    </div>`;
  }).join('')}</div>` : '';

  const groups = TYPE_GROUPS.map(([id, label, f]) => [id, label, r.exceptions.filter(f).length]).filter(([id, , n]) => id === 'all' || n);
  if (!groups.some(([id]) => id === state.filter)) state.filter = 'all';
  $('chips').innerHTML = groups.map(([id, label, n]) => `<button class="chip" type="button" data-filter="${id}" aria-pressed="${state.filter === id}">${esc(label)} ${n}</button>`).join('');
  const f = TYPE_GROUPS.find(([id]) => id === state.filter)[2];
  const rows = r.exceptions.filter(f);
  $('queue').innerHTML = rows.length ? rows.map((e) => queueRow(p, r, e)).join('') : `<li class="empty">Nothing here. Every ${esc(p.unit)} lines up.</li>`;

  const rl = [];
  state.rules.aliases.forEach((a, i) => rl.push([`alias:${i}`, `${esc(p.sides[a.side].short)} <code>${esc(a.from)}</code> is read as <code>${esc(a.to)}</code>`]));
  for (const k of Object.keys(state.rules.autoAccept || {})) if (state.rules.autoAccept[k]) rl.push([`auto:${k}`, `Accept on its own: ${esc(lowFirst(p.nearKinds?.[k] || k))}`]);
  state.rules.rejected.forEach((x, i) => rl.push([`rej:${i}`, `<code>${esc(x.leftKey)}</code> and <code>${esc(x.rightKey)}</code> are different`]));
  $('rules').innerHTML = rl.length
    ? rl.map(([id, html]) => `<li><span>${html}</span><button class="btn quiet small" type="button" data-forget="${id}">Forget</button></li>`).join('')
    : `<li class="none">Nothing yet. Confirm or turn down a likely typo above; your answer shows up here and the next run uses it.</li>`;
  $('resetRules').hidden = !rl.length;

  const used = r.audit.filter((a) => a.step === 'Rule').length;
  const keyName = keyFields(p).map((k) => lowFirst(p.fields[k].label)).join(' and ');
  const byKey = r.pairs.filter((x) => x.via === 'key').length;
  $('steps').innerHTML = [
    ['Read both files and match up the columns', `${num(s.leftRows)} + ${num(s.rightRows)} rows`],
    ['Apply what it has learned', `${used} used`],
    ['Find anything listed twice', num(s.duplicates)],
    [`Match on the ${keyName}`, `${num(byKey)} pairs`],
    ['Suggest likely typos for you to confirm', num(s.suggested)],
    ['Compare every field, within tolerances', `${num(s.withVariance)} differ`],
    ['Call what is left missing or extra', num(s.leftOnly + s.rightOnly)],
  ].map(([t, v]) => `<li><span>${esc(t)}</span><span class="v">${esc(v)}</span></li>`).join('');

  $('auditCount').textContent = `${r.audit.length} entries, every decision explained`;
  $('audit').innerHTML = r.audit.map((a) => `<li><b>${esc(a.step)}</b> ${esc(a.text)}</li>`).join('');
}

function queueRow(p, r, e) {
  const open = state.open.has(e.id);
  const recs = [e.left, e.right].filter(Boolean);
  const fields = [...keyFields(p), ...(p.show || [])];
  const diffFields = new Set((e.diffs || []).map((d) => d.field));
  const table = `<table class="side"><tr><th>Field</th><th>${esc(p.sides.left.short)}</th><th>${esc(p.sides.right.short)}</th></tr>${fields.map((f) => `
    <tr><th>${esc(p.fields[f].label)}</th><td class="${diffFields.has(f) ? 'diff' : ''}">${e.left ? esc(show(p, f, e.left.f[f])) : ''}</td><td class="${diffFields.has(f) ? 'diff' : ''}">${e.right ? esc(show(p, f, e.right.f[f])) : ''}</td></tr>`).join('')}</table>`;
  const ids = new Set(recs.map((x) => x.id));
  const trail = r.audit.filter((a) => a.ref && ids.has(a.ref));
  return `<li class="q sev-${e.severity}${open ? ' open' : ''}" data-id="${e.id}">
    <button type="button" aria-expanded="${open}" data-toggle="${e.id}"><span class="dot" aria-label="${e.severity} priority"></span><span class="k">${esc(e.key)}</span><span class="t"><b>${esc(e.title)}</b><span>${esc(detail(p, e))}</span></span><span class="c">${e.cost ? money(e.cost) : ''}</span></button>
    <div class="more"><p class="act"><b>What to do:</b> ${esc(e.action)}</p>${table}${trail.length ? `<ol class="trail">${trail.map((a) => `<li>${esc(a.text)}</li>`).join('')}</ol>` : ''}</div>
  </li>`;
}

// Two lists flowing into matched pairs; leftovers and differences broken out.
function drawFlow() {
  const el = $('flow'), r = state.result;
  if (!r) return;
  const W = el.clientWidth, H = el.clientHeight;
  if (!W || !H) return;
  const p = pack(), s = r.summary, narrow = W < 520;
  const dup = (side) => r.exceptions.filter((e) => e.type === 'duplicate' && e.side === side).length;
  const segs = (side) => [
    ['clean', s.clean, narrow ? 'agree' : 'agree on every field'],
    ['diff', s.withVariance, narrow ? 'differ' : 'matched, values differ'],
    ['sugg', s.suggested, narrow ? 'likely typos' : 'likely typos'],
    ['only', side === 'left' ? s.leftOnly : s.rightOnly, narrow ? 'only here' : `only on the ${low(p.sides[side].short)} side`],
    ['dup', dup(side), narrow ? 'twice' : 'listed twice'],
  ].filter((x) => x[1] > 0);
  const lw = narrow ? Math.min(112, W * 0.33) : Math.min(200, W * 0.27), bw = 16;
  const xL = lw, xR = W - lw - bw, top = 34, bot = H - 8, gap = 6;
  const side = { left: segs('left'), right: segs('right') };
  const tot = (a) => a.reduce((t, x) => t + x[1], 0);
  const most = Math.max(side.left.length, side.right.length);
  const scale = (bot - top - gap * (most - 1)) / Math.max(tot(side.left), tot(side.right), 1);
  const lay = {};
  for (const k of ['left', 'right']) {
    let y = top;
    lay[k] = side[k].map(([id, n, label]) => { const h = Math.max(3, n * scale); const o = { id, n, label, y, h }; y += h + gap; return o; });
  }
  const col = { clean: 'var(--acc)', diff: 'var(--flag)', sugg: 'var(--mid)', only: 'var(--flag)', dup: 'var(--muted)' };
  const op = { clean: 0.16, diff: 0.28, sugg: 0.3 };
  const mid = (xL + bw + xR) / 2;
  let out = '';
  for (const id of ['clean', 'diff', 'sugg']) {
    const a = lay.left.find((x) => x.id === id), b = lay.right.find((x) => x.id === id);
    if (!a || !b) continue;
    out += `<path d="M${xL + bw},${a.y} C${mid},${a.y} ${mid},${b.y} ${xR},${b.y} L${xR},${b.y + b.h} C${mid},${b.y + b.h} ${mid},${a.y + a.h} ${xL + bw},${a.y + a.h} Z" fill="${col[id]}" fill-opacity="${op[id]}"${id === 'sugg' ? ` stroke="${col[id]}" stroke-dasharray="4 3" stroke-width="1"` : ''}/>`;
  }
  const labels = (k, list, x, anchor) => {
    const ys = list.map((o) => o.y + o.h / 2);
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + 18);
    const over = ys.length ? ys[ys.length - 1] - (H - 8) : 0;
    if (over > 0) for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], (i === ys.length - 1 ? H - 8 : ys[i + 1] - 18));
    return list.map((o, i) => {
      const cy = o.y + o.h / 2, ty = ys[i];
      const lead = Math.abs(ty - cy) > 3 ? `<path d="M${anchor === 'end' ? x + 6 : x - 6},${ty - 4} L${anchor === 'end' ? x + 2 + 6 : x - 2 - 6},${cy}" stroke="var(--rule)" fill="none"/>` : '';
      return `${lead}<text x="${x}" y="${ty}" text-anchor="${anchor}" dominant-baseline="middle"><tspan class="n">${num(o.n)}</tspan> ${esc(o.label)}</text>`;
    }).join('');
  };
  for (const k of ['left', 'right']) {
    const x = k === 'left' ? xL : xR;
    out += lay[k].map((o) => `<rect x="${x}" y="${o.y}" width="${bw}" height="${o.h}" rx="2" fill="${col[o.id]}"${o.id === 'only' ? ' fill-opacity=".85"' : ''}/>`).join('');
  }
  out += labels('left', lay.left, xL - 10, 'end') + labels('right', lay.right, xR + bw + 10, 'start');
  const name = (k) => (narrow ? p.sides[k].short : p.sides[k].label);
  out += `<text class="hd" x="${xL + bw}" y="14" text-anchor="end">${esc(name('left'))}</text><text x="${xL + bw}" y="28" text-anchor="end">${num(s.leftRows)} rows</text>`;
  out += `<text class="hd" x="${xR}" y="14">${esc(name('right'))}</text><text x="${xR}" y="28">${num(s.rightRows)} rows</text>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${s.leftRows} ${p.sides.left.label} rows and ${s.rightRows} ${p.sides.right.label} rows: ${s.clean} agree, ${s.withVariance} differ, ${s.suggested} likely typos, ${s.leftOnly} only on the ${p.sides.left.short} side, ${s.rightOnly} only on the ${p.sides.right.short} side`)}">${out}</svg>`;
}

// ---------- actions ----------

let toastTimer = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}

function switchPack(id) {
  if (id === state.packId) return;
  state.packId = id; store.set('ja-recon:pack-v2', id);
  state.filter = 'all'; state.open.clear();
  loadRules(); loadSample(); run();
}

function exceptionById(id) { return state.result?.exceptions.find((x) => x.id === id); }

function accept(id) {
  const p = pack(), e = exceptionById(id);
  if (!e) return;
  const wrong = e.near.wrongSide || 'right';
  const from = wrong === 'left' ? e.left.key : e.right.key;
  const to = wrong === 'left' ? e.right.key : e.left.key;
  state.rules.aliases.push({ side: wrong, from, to });
  const always = document.querySelector(`[data-always="${id}"]`)?.checked;
  if (always) state.rules.autoAccept[e.near.kind] = true;
  saveRules(); run();
  toast(always ? `Learned. From now on: ${lowFirst(p.nearKinds?.[e.near.kind] || '')} is accepted on its own.` : `Learned: ${p.sides[wrong].short} ${from} is read as ${to}.`);
}

function reject(id) {
  const e = exceptionById(id);
  if (!e) return;
  state.rules.rejected.push({ leftKey: e.left.key, rightKey: e.right.key });
  saveRules(); run();
  toast('Noted: different. Both now show as missing or extra.');
}

function forget(tag) {
  const [kind, k] = tag.split(':');
  if (kind === 'alias') state.rules.aliases.splice(Number(k), 1);
  if (kind === 'auto') delete state.rules.autoAccept[k];
  if (kind === 'rej') state.rules.rejected.splice(Number(k), 1);
  saveRules(); run();
}

async function useFile(side, file) {
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) { toast('That file is over 20 MB. Try a smaller export.'); return; }
  let text;
  try { text = await file.text(); } catch { toast('That file could not be read.'); return; }
  state.sources[side] = { name: file.name, format: /\.(edi|edifact)$/i.test(file.name) ? 'edi' : 'csv', text, sample: false };
  state.mapping[side] = null;
  try { readTables(); } catch { toast('That file could not be read as CSV or EDIFACT.'); loadSample(); }
  state.open.clear(); run();
  toast(`Read ${file.name}. It stays on this computer.`);
}

async function copyCsv() {
  const r = state.result, p = pack();
  if (!r) return;
  const csv = toCSV(['Id', 'Priority', 'Problem', 'Key', 'Detail', 'What to do', 'Value in question (sample assumption, USD)'],
    r.exceptions.map((e) => [e.id, e.severity, e.title, e.key, detail(p, e), e.action, Math.round(e.cost || 0)]));
  try { await navigator.clipboard.writeText(csv); toast(`Copied ${r.exceptions.length} exceptions as CSV.`); }
  catch { toast('Copying is not allowed in this window.'); }
}

document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-pack],[data-filter],[data-toggle],[data-accept],[data-reject],[data-forget]');
  if (!t) return;
  if (t.dataset.pack) switchPack(t.dataset.pack);
  else if (t.dataset.filter) { state.filter = t.dataset.filter; renderResults(pack()); }
  else if (t.dataset.toggle) {
    const id = t.dataset.toggle;
    if (state.open.has(id)) state.open.delete(id); else state.open.add(id);
    const li = t.closest('.q'); li.classList.toggle('open'); t.setAttribute('aria-expanded', String(state.open.has(id)));
  } else if (t.dataset.accept) accept(t.dataset.accept);
  else if (t.dataset.reject) reject(t.dataset.reject);
  else if (t.dataset.forget) forget(t.dataset.forget);
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'fmt') { state.rightFormat = t.value; loadSample(); run(); }
  else if (t.dataset.map) { state.mapping[t.dataset.map][t.dataset.field] = t.value || undefined; if (!t.value) delete state.mapping[t.dataset.map][t.dataset.field]; run(); }
  else if (t.dataset.file) useFile(t.dataset.file, t.files?.[0]);
});
$('sources').addEventListener('dragover', (ev) => { const c = ev.target.closest('.src'); if (!c) return; ev.preventDefault(); c.classList.add('over'); });
$('sources').addEventListener('dragleave', (ev) => { ev.target.closest('.src')?.classList.remove('over'); });
$('sources').addEventListener('drop', (ev) => {
  const c = ev.target.closest('.src'); if (!c) return;
  ev.preventDefault(); c.classList.remove('over');
  useFile(c.dataset.side, ev.dataTransfer?.files?.[0]);
});
$('reseed').addEventListener('click', () => {
  const p = pack();
  state.seed[p.id] = (state.seed[p.id] * 7 + 13) % 997 + 1;
  state.open.clear(); loadSample(); run();
  toast('A new made-up day. What the engine learned still applies.');
});
$('resetRules').addEventListener('click', () => { state.rules = emptyRules(); saveRules(); run(); toast('Forgot every learned rule.'); });
$('copyCsv').addEventListener('click', copyCsv);
const flowWatch = new ResizeObserver(() => drawFlow());
flowWatch.observe($('flow'));

loadRules();
loadSample();
run();
