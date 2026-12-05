// Inventory pack: what the warehouse system says is on each shelf, against a cycle count.
// Same engine as the load list; only the pack changes. All sample data is made up.

import { rngFrom, pick, int, shuffle } from '../engine/util.js';
import { toCSV } from '../engine/csv.js';

const SIDES = { left: { label: 'System stock (WMS)', short: 'System', phrase: 'the warehouse system' }, right: { label: 'Cycle count', short: 'Count', phrase: 'the cycle count' } };

// "A-03-2" -> { aisle: 'A', bay: 3, level: 2 }
function parseLoc(s) {
  const m = /^([A-Z])-?(\d{1,2})-?(\d)$/.exec(String(s || '').toUpperCase().replace(/\s+/g, ''));
  return m ? { aisle: m[1], bay: Number(m[2]), level: Number(m[3]) } : null;
}
const fmtLoc = (a, bay, level) => `${a}-${String(bay).padStart(2, '0')}-${level}`;

function unitCostFor(sku, ctx) {
  for (const r of [...(ctx?.left || []), ...(ctx?.right || [])]) {
    if (r.f.sku === sku && Number.isFinite(r.f.unitCost)) return r.f.unitCost;
  }
  return 0;
}

export const inventoryPack = {
  id: 'inventory',
  name: 'Warehouse stock count',
  industry: 'Warehousing and logistics',
  blurb: 'What the warehouse system says is on each shelf, against what the counters found.',
  unit: 'stock line',
  unitPlural: 'stock lines',
  sides: SIDES,
  fields: {
    location: { label: 'Location', type: 'code', synonyms: ['loc', 'bin', 'bin location', 'slot', 'location code'] },
    sku: { label: 'Item', type: 'code', synonyms: ['sku', 'item no', 'item number', 'part no', 'part number', 'product code', 'sku code'] },
    desc: { label: 'Description', type: 'text', synonyms: ['item description', 'product', 'product name'] },
    qty: { label: 'Quantity', type: 'number', synonyms: ['qty', 'on hand', 'qty on hand', 'counted', 'counted qty', 'units'] },
    unitCost: { label: 'Unit cost', type: 'number', synonyms: ['cost', 'std cost', 'unit cost usd'] },
  },
  key: ['location', 'sku'],
  nearKinds: { moved: 'Same item found one location over' },
  display: {
    qty: (v) => (v == null ? 'none' : `${v.toLocaleString('en-US')} units`),
    unitCost: (v) => (v == null ? '' : `$${v.toFixed(2)}`),
  },
  context: (rec) => [rec.f.desc, rec.f.qty != null && `${rec.f.qty} units`].filter(Boolean).join(' · '),
  show: ['desc', 'qty', 'unitCost'],
  compare: [{ field: 'qty', label: 'Quantity', severity: 'medium', tol: { abs: 0 } }],
  tolerancesNote: 'Quantities must match exactly.',
  ghost: {
    leftOnly: { title: 'In the system, not found on the shelf', severity: 'high', action: 'Recount the location. If it is really gone, check for a missed pick or shipment before writing it off.' },
    rightOnly: { title: 'On the shelf, not in the system', severity: 'medium', action: 'Find the receipt or transfer that was never booked, then add it to the system.' },
    duplicate: { title: 'Counted twice', severity: 'low', action: 'Keep one count line for this location and item.' },
    suggested: { title: 'Probably moved to a nearby location', severity: 'medium', action: 'Confirm the item now lives in the counted location, then move it in the system.' },
  },
  varianceActions: { qty: 'Recount once. If the count holds, adjust the system and look for the cause: a missed pick, a mis-ship or damage.' },
  costs: {},
  costNote: 'Dollar figures are quantity times the sample unit cost.',
  costShort: 'quantity × sample unit cost',

  costFor(e, costs, ctx) {
    if (e.type === 'variance') {
      const d = e.diffs.find((x) => x.field === 'qty');
      return d ? Math.abs(d.delta) * unitCostFor(e.left.f.sku, ctx) : 0;
    }
    if (e.type === 'leftOnly') return (e.left.f.qty || 0) * unitCostFor(e.left.f.sku, ctx);
    if (e.type === 'rightOnly') return (e.right.f.qty || 0) * unitCostFor(e.right.f.sku, ctx);
    return 0;
  },

  validate(rec) {
    if (rec.f.location && !parseLoc(rec.f.location)) return [{ code: 'location', msg: 'Has a location the warehouse map does not know' }];
    return [];
  },

  // Same item, found one bay or one level away in the same aisle.
  nearMatch(a, b) {
    if (!a.f.sku || a.f.sku !== b.f.sku) return null;
    const la = parseLoc(a.f.location), lb = parseLoc(b.f.location);
    if (!la || !lb || la.aisle !== lb.aisle) return null;
    const steps = Math.abs(la.bay - lb.bay) + Math.abs(la.level - lb.level);
    if (steps === 0 || steps > 2) return null;
    let score = steps === 1 ? 0.72 : 0.62;
    const why = [steps === 1 ? 'Same item, one location over' : 'Same item, two locations over'];
    if (a.f.qty === b.f.qty) { score += 0.15; why.push('same quantity'); }
    return { kind: 'moved', score: Math.min(0.99, Number(score.toFixed(2))), reason: why.join('; '), wrongSide: 'left', agrees: a.f.qty === b.f.qty ? ['quantity'] : [] };
  },

  connectors: {},
  sample: sampleInventory,
};

// ---------- made-up sample: one cycle count ----------

const ITEMS = [
  ['Folding chair, black', 18], ['Banquet table, 6 ft', 64], ['Pallet wrap, 18 in', 22], ['Cable ties, 200 pack', 7],
  ['Safety vest, size L', 9], ['LED work light', 41], ['Extension cord, 50 ft', 28], ['Packing tape, 36 rolls', 46],
  ['Stretch film, 20 in', 31], ['Shelf bin, small', 4], ['Hand truck', 89], ['Moving blanket', 15], ['Corner protector, 100', 24],
  ['Shipping labels, 4x6 roll', 12], ['Box cutter', 6], ['Nitrile gloves, size L', 14], ['Ratchet strap, 15 ft', 17],
  ['Tarp, 10 x 12 ft', 21], ['Foam roll, 1/4 in', 38], ['Pallet jack wheel', 55], ['Drum dolly', 72], ['Bubble wrap, 12 in', 27],
  ['Stackable crate', 11], ['Wire shelf, 48 in', 96], ['Floor tape, yellow', 8], ['Heavy-duty bag, 50', 19],
];

const SYSTEM_HEADERS = ['Bin Location', 'Item No', 'Item Description', 'Qty On Hand', 'Unit Cost'];
const COUNT_HEADERS = ['Location', 'SKU', 'Description', 'Counted Qty', 'Counter'];

export function sampleInventory(seed = 21, opts = {}) {
  const rng = rngFrom(seed);
  const n = opts.count || 120;
  const skus = shuffle(rng, ITEMS).map(([desc, cost], i) => ({ sku: `SKU-${10200 + i * 37 + int(rng, 0, 30)}`, desc, cost }));
  const used = new Set();
  const lines = [];
  while (lines.length < n) {
    const loc = fmtLoc(pick(rng, ['A', 'B', 'C', 'D', 'E']), int(rng, 1, 18), int(rng, 1, 4));
    const it = pick(rng, skus);
    if (used.has(loc)) continue;
    used.add(loc);
    lines.push({ location: loc, sku: it.sku, desc: it.desc, qty: int(rng, 2, 60), unitCost: it.cost });
  }
  lines.sort((a, b) => a.location.localeCompare(b.location));

  const order = shuffle(rng, lines.map((_, i) => i));
  let k = 0;
  const take = (want) => {
    while (k < order.length) { const i = order[k++]; if (!want || want(lines[i])) return i; }
    throw new Error('sample ran out of lines');
  };
  const counted = new Map(lines.map((l, i) => [i, { ...l }]));
  const planted = [];

  for (let j = 0; j < 2; j++) {
    const i = take();
    counted.delete(i);
    planted.push({ type: 'leftOnly', key: `${lines[i].location} | ${lines[i].sku}`, note: 'Not found on the shelf' });
  }
  for (let j = 0; j < 2; j++) {
    const i = take((l) => {
      const p = parseLoc(l.location);
      const to = fmtLoc(p.aisle, p.bay < 18 ? p.bay + 1 : p.bay - 1, p.level);
      return !used.has(to);
    });
    const p = parseLoc(lines[i].location);
    const to = fmtLoc(p.aisle, p.bay < 18 ? p.bay + 1 : p.bay - 1, p.level);
    used.add(to);
    counted.get(i).location = to;
    planted.push({ type: 'suggested', kind: 'moved', key: `${lines[i].location} | ${lines[i].sku}`, other: `${to} | ${lines[i].sku}`, note: 'Moved one bay over' });
  }
  for (const delta of [-4, 2, -12]) {
    const i = take((l) => l.qty > 12);
    counted.get(i).qty += delta;
    planted.push({ type: 'variance', field: 'qty', key: `${lines[i].location} | ${lines[i].sku}`, note: `Counted ${delta > 0 ? '+' : ''}${delta}` });
  }
  // one item found in an aisle where the system has none
  const extra = (() => {
    for (;;) {
      const loc = fmtLoc('F', int(rng, 1, 10), int(rng, 1, 4));
      if (!used.has(loc)) { used.add(loc); const it = pick(rng, skus); return { location: loc, sku: it.sku, desc: it.desc, qty: int(rng, 4, 30), unitCost: it.cost }; }
    }
  })();
  planted.push({ type: 'rightOnly', key: `${extra.location} | ${extra.sku}`, note: 'Found where the system has nothing' });

  const counters = ['Counter 1', 'Counter 2', 'Counter 3'];
  const countRows = [...counted.values(), extra].map((l) => [
    rng() < 0.08 ? l.location.toLowerCase() : l.location, l.sku, l.desc, l.qty, pick(rng, counters),
  ]);
  countRows.sort((a, b) => String(a[0]).toUpperCase().localeCompare(String(b[0]).toUpperCase()));
  const dupAt = int(rng, 10, countRows.length - 10);
  countRows.splice(dupAt + 1, 0, countRows[dupAt].slice());
  planted.push({ type: 'duplicate', side: 'right', key: `${String(countRows[dupAt][0]).toUpperCase()} | ${countRows[dupAt][1]}`, note: 'Same line counted twice' });

  return {
    title: 'Warehouse W1 (simulated), cycle count',
    left: { name: 'system-stock-W1.csv', format: 'csv', text: toCSV(SYSTEM_HEADERS, lines.map((l) => [l.location, l.sku, l.desc, l.qty, l.unitCost.toFixed(2)])) },
    right: { name: 'cycle-count-W1.csv', format: 'csv', text: toCSV(COUNT_HEADERS, countRows) },
    planted,
    meta: {},
  };
}
