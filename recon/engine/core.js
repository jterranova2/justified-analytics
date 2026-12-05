// Reconciliation engine core: one engine, a pack per industry.
//
// A pack says what the records are (fields, which fields make the key, how to compare,
// what each kind of ghost means and costs). The core does the same work for every pack:
//   1. map each source's columns onto the pack's fields
//   2. apply rules learned from people (aliases, auto-accepts, rejections)
//   3. find duplicates on each side
//   4. match on the key
//   5. suggest near matches for what's left, for a person to confirm
//   6. compare the fields of every matched pair, within tolerances
//   7. call whatever is still unmatched a ghost
// Every step writes to an audit trail, so each result says how it was reached.

import { stringDiff } from './util.js';

export const ENGINE_VERSION = '0.1.0';

const SEV_RANK = { high: 3, medium: 2, low: 1 };

// ---------- columns onto fields ----------

export const normHeader = (h) => String(h ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Guess which column holds which field, from the header names.
export function autoMap(headers, pack) {
  const map = {};
  const used = new Set();
  const entries = Object.entries(pack.fields);
  const names = (field, def) => [field, def.label, ...(def.synonyms || [])].map(normHeader).filter(Boolean);
  // exact names first, for every field, before any partial guesses
  for (const [field, def] of entries) {
    const want = names(field, def);
    const h = headers.find((x) => !used.has(x) && want.includes(normHeader(x)));
    if (h) { map[field] = h; used.add(h); }
  }
  for (const [field, def] of entries) {
    if (map[field]) continue;
    const want = names(field, def).filter((s) => s.length >= 3);
    const h = headers.find((x) => {
      if (used.has(x)) return false;
      const n = normHeader(x);
      return n.length >= 3 && want.some((s) => n.split(' ').includes(s) || s.split(' ').includes(n));
    });
    if (h) { map[field] = h; used.add(h); }
  }
  return map;
}

export function normValue(v, type) {
  const s = String(v ?? '').trim();
  if (type === 'number') {
    if (s === '') return null;
    const n = Number(s.replace(/[,\s]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  if (type === 'id') return s.toUpperCase().replace(/[\s\-_.\/]/g, '');
  if (type === 'code') return s.toUpperCase().replace(/\s+/g, ' ');
  return s;
}

// table = { headers, rows } ; mapping = { field: header }
export function toRecords(table, mapping, pack, side) {
  const idx = {};
  for (const [field, header] of Object.entries(mapping || {})) {
    const i = table.headers.indexOf(header);
    if (i >= 0) idx[field] = i;
  }
  return table.rows.map((row, r) => {
    const f = {};
    for (const [field, def] of Object.entries(pack.fields)) {
      if (idx[field] !== undefined) f[field] = normValue(row[idx[field]], def.type);
    }
    const raw = {};
    table.headers.forEach((h, i) => { raw[h] = row[i]; });
    return { id: `${side === 'left' ? 'L' : 'R'}${r + 1}`, side, line: r + 2, f, raw };
  });
}

export const keyFields = (pack) => (Array.isArray(pack.key) ? pack.key : [pack.key]);
export const keyOf = (rec, pack) => keyFields(pack).map((k) => rec.f[k] ?? '').join(' | ');

export const emptyRules = () => ({ aliases: [], autoAccept: {}, rejected: [] });

// ---------- near matches ----------

// Used when a pack has no near-match rule of its own: keys one keystroke apart.
export function defaultNearMatch(a, b, pack) {
  const ka = keyOf(a, pack), kb = keyOf(b, pack);
  if (ka.length < 5) return null;
  const d = stringDiff(ka, kb);
  if (d.kind === 'same' || d.kind === 'far') return null;
  return { kind: d.kind, score: 0.6, reason: d.kind === 'transposed' ? 'Two characters swapped' : 'One character different', pos: d.pos };
}

// ---------- the run ----------

export function reconcile({ pack, left, right, rules = emptyRules(), costs = pack.costs || {} }) {
  const audit = [];
  const log = (step, text, extra = {}) => audit.push({ n: audit.length + 1, step, text, ...extra });
  const label = (side) => pack.sides[side].short;
  const cost = (k) => Number(costs[k] || 0);
  const exceptions = [];
  const keyName = keyFields(pack).map((k) => pack.fields[k].label).join(' + ');

  log('Load', `${left.records.length} rows from ${left.name || label('left')}, ${right.records.length} rows from ${right.name || label('right')}.`);

  // 1. validation notes (kept on the record; they feed near matches and the queue)
  for (const rec of [...left.records, ...right.records]) {
    rec.issues = pack.validate ? pack.validate(rec) : [];
    rec.key = keyOf(rec, pack);
    rec.aliasOf = null;
    for (const iss of rec.issues) log('Check', `${label(rec.side)} line ${rec.line}: ${rec.key} ${iss.msg.toLowerCase()}.`, { ref: rec.id });
  }

  // 2. learned aliases: "on this side, X means Y"
  for (const a of rules.aliases || []) {
    const recs = (a.side === 'left' ? left : right).records.filter((r) => r.key === a.from);
    for (const r of recs) {
      r.aliasOf = r.key; r.key = a.to;
      log('Rule', `Learned rule applied: ${label(a.side)} ${a.from} is read as ${a.to}.`, { ref: r.id, rule: 'alias' });
    }
  }

  // 3. duplicates on each side
  const firsts = { left: new Map(), right: new Map() };
  for (const side of ['left', 'right']) {
    const recs = side === 'left' ? left.records : right.records;
    for (const r of recs) {
      if (!r.key.replace(/[\s|]/g, '')) { log('Skip', `${label(side)} line ${r.line} has no ${keyName}; left out.`, { ref: r.id }); r.skipped = true; continue; }
      const first = firsts[side].get(r.key);
      if (!first) { firsts[side].set(r.key, r); continue; }
      r.duplicateOf = first.id;
      const g = pack.ghost.duplicate;
      exceptions.push({ type: 'duplicate', side, severity: g.severity, title: g.title, action: g.action, key: r.key,
        [side]: r, note: `${label(side)} lines ${first.line} and ${r.line}`, cost: cost('duplicate') });
      log('Duplicate', `${label(side)} has ${r.key} twice (lines ${first.line} and ${r.line}).`, { ref: r.id });
    }
  }

  // 4. match on the key
  const pairs = [];
  const leftOver = [], rightUsed = new Set();
  for (const [k, l] of firsts.left) {
    const r = firsts.right.get(k);
    if (r) { pairs.push({ left: l, right: r, via: l.aliasOf || r.aliasOf ? 'rule' : 'key' }); rightUsed.add(k); }
    else leftOver.push(l);
  }
  const rightOver = [...firsts.right.values()].filter((r) => !rightUsed.has(r.key));
  log('Match', `${pairs.length} matched on ${keyName}. ${leftOver.length} ${label('left')} and ${rightOver.length} ${label('right')} rows left over.`);

  // 5. near matches among what's left
  const rejected = new Set((rules.rejected || []).map((x) => `${x.leftKey}~${x.rightKey}`));
  const near = pack.nearMatch || defaultNearMatch;
  const cands = [];
  for (const l of leftOver) for (const r of rightOver) {
    if (rejected.has(`${l.key}~${r.key}`)) continue;
    const m = near(l, r, pack);
    if (m && m.score >= 0.6) cands.push({ l, r, m });
  }
  cands.sort((a, b) => b.m.score - a.m.score);
  const takenL = new Set(), takenR = new Set();
  const suggestions = [];
  for (const c of cands) {
    if (takenL.has(c.l.id) || takenR.has(c.r.id)) continue;
    takenL.add(c.l.id); takenR.add(c.r.id);
    if (rules.autoAccept?.[c.m.kind]) {
      pairs.push({ left: c.l, right: c.r, via: `auto:${c.m.kind}`, near: c.m });
      log('Rule', `Auto-accepted by learned rule (${c.m.reason.toLowerCase()}): ${c.l.key} = ${c.r.key}.`, { ref: c.l.id, rule: 'autoAccept' });
    } else {
      suggestions.push(c);
      log('Suggest', `Possible match (score ${Math.round(c.m.score * 100)}): ${label('left')} ${c.l.key} and ${label('right')} ${c.r.key} (${c.m.reason.toLowerCase()}).`, { ref: c.l.id });
    }
  }
  for (const s of suggestions) {
    const g = pack.ghost.suggested;
    exceptions.push({ type: 'suggested', severity: g.severity, title: g.title, action: g.action, key: s.l.key,
      left: s.l, right: s.r, near: s.m, cost: cost('suggested') });
  }

  // 6. compare fields on every pair
  let clean = 0, withVariance = 0, withinTolerance = 0;
  const compared = (pack.compare || []).filter((c) => left.records.some((r) => c.field in r.f) && right.records.some((r) => c.field in r.f));
  for (const p of pairs) {
    const diffs = [];
    for (const c of compared) {
      const a = p.left.f[c.field], b = p.right.f[c.field];
      if (a === undefined || b === undefined) continue;
      if (c.tol && typeof a === 'number' && typeof b === 'number') {
        const delta = b - a;
        const allowed = Math.max(c.tol.abs ?? 0, c.tol.pct ? Math.abs(a) * c.tol.pct / 100 : 0);
        if (Math.abs(delta) > allowed) diffs.push({ field: c.field, label: c.label, left: a, right: b, delta, severity: c.severity });
        else if (delta !== 0) withinTolerance++;
        continue;
      }
      if ((a ?? '') !== (b ?? '')) diffs.push({ field: c.field, label: c.label, left: a, right: b, severity: c.severity });
    }
    p.diffs = diffs;
    if (!diffs.length) { clean++; continue; }
    withVariance++;
    diffs.sort((x, y) => SEV_RANK[y.severity] - SEV_RANK[x.severity]);
    const sev = diffs[0].severity;
    exceptions.push({ type: 'variance', severity: sev, title: diffs.length > 1 ? `${diffs[0].label}, and ${diffs.length - 1} more` : diffs[0].label,
      action: (pack.varianceActions || {})[diffs[0].field] || 'Check which side is right and correct the other.',
      key: p.left.key, left: p.left, right: p.right, diffs, via: p.via,
      cost: diffs.reduce((s, d) => s + cost(d.field), 0) });
    log('Compare', `${p.left.key}: ${diffs.map((d) => `${d.label.toLowerCase()} (${fmt(d.left)} vs ${fmt(d.right)})`).join('; ')}.`, { ref: p.left.id });
  }
  log('Compare', `${clean} pairs agree on every field${withinTolerance ? `; ${withinTolerance} small differences were within tolerance` : ''}. ${withVariance} pairs differ.`);

  // 7. ghosts
  for (const l of leftOver) if (!takenL.has(l.id)) {
    const g = pack.ghost.leftOnly;
    exceptions.push({ type: 'leftOnly', severity: g.severity, title: g.title, action: g.action, key: l.key, left: l, cost: cost('leftOnly') });
    log('Ghost', `${l.key} is on the ${label('left')} side only.`, { ref: l.id });
  }
  for (const r of rightOver) if (!takenR.has(r.id)) {
    const g = pack.ghost.rightOnly;
    exceptions.push({ type: 'rightOnly', severity: g.severity, title: g.title, action: g.action, key: r.key, right: r, cost: cost('rightOnly') });
    log('Ghost', `${r.key} is on the ${label('right')} side only.`, { ref: r.id });
  }

  if (pack.costFor) for (const e of exceptions) {
    const c = pack.costFor(e, costs, { left: left.records, right: right.records });
    if (Number.isFinite(c)) e.cost = c;
  }

  exceptions.sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity] || b.cost - a.cost || String(a.key).localeCompare(String(b.key)));
  exceptions.forEach((e, i) => { e.id = `E${String(i + 1).padStart(2, '0')}`; });

  const count = (t) => exceptions.filter((e) => e.type === t).length;
  const items = pairs.length + suggestions.length + count('leftOnly') + count('rightOnly');
  const bySeverity = { high: 0, medium: 0, low: 0 };
  for (const e of exceptions) bySeverity[e.severity]++;
  const valueAtRisk = exceptions.reduce((s, e) => s + (e.cost || 0), 0);
  const summary = {
    leftRows: left.records.length, rightRows: right.records.length, items,
    pairs: pairs.length, clean, withVariance, withinTolerance,
    suggested: suggestions.length, leftOnly: count('leftOnly'), rightOnly: count('rightOnly'), duplicates: count('duplicate'),
    exceptions: exceptions.length, bySeverity, valueAtRisk,
    agreement: items ? clean / items : 1,
    headline: exceptions.length
      ? `${exceptions.length} exceptions across ${items.toLocaleString('en-US')} ${pack.unitPlural}, ${bySeverity.high} high priority`
      : `All ${items.toLocaleString('en-US')} ${pack.unitPlural} agree`,
  };
  log('Done', summary.headline + '.');
  return { pack: pack.id, engine: ENGINE_VERSION, pairs, exceptions, summary, audit, compared: compared.map((c) => c.field) };
}

function fmt(v) {
  if (typeof v === 'number') return v.toLocaleString('en-US');
  return v === '' || v == null ? 'blank' : String(v);
}
