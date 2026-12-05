// Invoice pack: supplier invoices against what was ordered and received, before anything is paid.
// Same engine as the load list and the stock count; only the pack changes. All sample data is made up:
// suppliers are "Supplier A" to "Supplier H", items are generic, amounts and PO numbers are invented.

import { rngFrom, pick, int, shuffle, stringDiff } from '../engine/util.js';
import { toCSV } from '../engine/csv.js';

const SIDES = {
  left: { label: 'Supplier invoices', short: 'Invoice', phrase: 'the invoices' },
  right: { label: 'Purchase orders and receipts', short: 'PO', phrase: 'the purchase orders' },
};

const amount = (rec) => (rec?.f.qty || 0) * (rec?.f.unitPrice || 0);
const usd = (v) => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const invoicePack = {
  id: 'invoice',
  name: 'Invoice match',
  industry: 'Accounts payable, any industry',
  blurb: 'Supplier invoices against what was ordered and received, before anything is paid.',
  unit: 'invoice line',
  unitPlural: 'invoice lines',
  sides: SIDES,
  fields: {
    po: { label: 'PO number', type: 'id', synonyms: ['po', 'po no', 'po number', 'po num', 'purchase order', 'purchase order no', 'purchase order number', 'order no', 'order number'] },
    line: { label: 'PO line', type: 'code', synonyms: ['line', 'po line', 'line no', 'line number', 'po line no', 'po item', 'item line'] },
    vendor: { label: 'Supplier', type: 'code', synonyms: ['supplier', 'vendor', 'supplier name', 'vendor name', 'payee'] },
    invoice: { label: 'Invoice number', type: 'code', synonyms: ['invoice', 'invoice no', 'invoice number', 'invoice num', 'inv no', 'supplier invoice'] },
    desc: { label: 'Description', type: 'text', synonyms: ['item', 'item description', 'line description', 'product'] },
    qty: { label: 'Quantity', type: 'number', synonyms: ['qty', 'quantity', 'qty billed', 'billed qty', 'qty invoiced', 'invoiced qty', 'qty received', 'received qty', 'quantity received'] },
    unitPrice: { label: 'Unit price', type: 'number', synonyms: ['price', 'unit price', 'unit cost', 'po unit price', 'po price', 'invoice price', 'rate'] },
  },
  key: ['po', 'line'],
  nearKinds: { 'po-typo': 'PO number typed wrong on the invoice', 'wrong-line': 'Billed to the wrong PO line' },
  display: {
    unitPrice: (v) => (v == null ? '' : usd(v)),
  },
  context: (rec) => [rec.f.vendor, rec.f.invoice && `invoice ${rec.f.invoice}`, rec.f.desc, rec.f.qty != null && rec.f.unitPrice != null && usd(amount(rec))].filter(Boolean).join(' · '),
  show: ['vendor', 'invoice', 'desc', 'qty', 'unitPrice'],
  compare: [
    { field: 'vendor', label: 'Supplier', severity: 'high' },
    { field: 'qty', label: 'Quantity billed vs received', severity: 'high', tol: { abs: 0 } },
    { field: 'unitPrice', label: 'Price vs PO', severity: 'medium', tol: { abs: 0.01, pct: 2 } },
  ],
  tolerancesNote: 'Prices may differ from the PO by up to 2%. Quantities must match what was received.',
  ghost: {
    leftOnly: { title: 'Invoice with no matching PO line', severity: 'high', action: 'Hold it. Ask the requester for the right PO, or send it back to the supplier for a valid PO number.' },
    rightOnly: { title: 'Received, not invoiced yet', severity: 'low', action: 'Nothing to pay yet. If the invoice still has not come by month end, note it as owed.' },
    duplicate: { title: 'Same PO line billed twice', severity: 'high', action: 'Check whether both bills are for the same delivery. If so, pay one and ask the supplier to cancel the other.' },
    suggested: { title: 'Probably the same order line', severity: 'medium', action: 'Confirm the invoice belongs to this PO line, then correct the PO number or line on the invoice.' },
  },
  varianceActions: {
    vendor: 'Hold it. The invoice names a different supplier than the PO. Check with purchasing before anything is paid.',
    qty: 'Pay for what was received. Ask the supplier for a credit, or wait until the rest arrives and is received.',
    unitPrice: 'Check the PO price. If the supplier raised it, get the PO updated and approved; if not, pay the PO price and ask for a corrected invoice.',
  },
  costs: {},
  costNote: 'Dollar figures are made-up invoice amounts that could be paid wrong.',
  costShort: 'made-up amounts that could be paid wrong',

  costFor(e) {
    if (e.type === 'variance') {
      if (e.diffs.some((d) => d.field === 'vendor')) return amount(e.left);
      let c = 0;
      const dp = e.diffs.find((d) => d.field === 'unitPrice');
      if (dp) c += Math.abs(dp.delta) * (e.left.f.qty || 0);
      const dq = e.diffs.find((d) => d.field === 'qty');
      if (dq) c += Math.abs(dq.delta) * (e.left.f.unitPrice || 0);
      return c;
    }
    if (e.type === 'leftOnly') return amount(e.left);
    if (e.type === 'duplicate') return e.side === 'left' ? amount(e.left) : 0;
    return 0;
  },

  validate(rec) {
    if (rec.side === 'left' && (rec.f.qty == null || rec.f.unitPrice == null)) return [{ code: 'amount', msg: 'Has no quantity or no unit price' }];
    return [];
  },

  // a = invoice line, b = PO line. Two ways an invoice line lands on the wrong key.
  nearMatch(a, b) {
    if (!a.f.po || !b.f.po) return null;
    const sameVendor = !!a.f.vendor && a.f.vendor === b.f.vendor;
    const sameQty = a.f.qty != null && a.f.qty === b.f.qty;
    const samePrice = a.f.unitPrice != null && a.f.unitPrice === b.f.unitPrice;
    const agrees = [sameVendor && 'supplier', sameQty && 'quantity', samePrice && 'price'].filter(Boolean);

    // Right PO, wrong line: only when supplier, quantity and price all agree.
    if (a.f.po === b.f.po) {
      if (a.f.line === b.f.line || !sameVendor || !sameQty || !samePrice) return null;
      return { kind: 'wrong-line', score: 0.82, wrongSide: 'left', agrees,
        reason: `Same PO, supplier, quantity and price, but billed to line ${a.f.line} instead of line ${b.f.line}` };
    }

    // Same line, PO number one keystroke off.
    if (a.f.line !== b.f.line) return null;
    const d = stringDiff(a.f.po, b.f.po);
    if (d.kind === 'same' || d.kind === 'far') return null;
    let score = 0.45;
    const why = [d.kind === 'transposed' ? 'Two digits of the PO number swapped' : d.kind === 'missing-char' ? 'One digit of the PO number missing' : 'One digit of the PO number different'];
    if (sameVendor) { score += 0.2; why.push('same supplier'); }
    if (sameQty && samePrice) { score += 0.25; why.push('same quantity and price'); }
    return { kind: 'po-typo', score: Math.min(0.99, Number(score.toFixed(2))), reason: why.join('; '), wrongSide: 'left', agrees, pos: d.pos };
  },

  connectors: {},
  sample: sampleInvoices,
};

// ---------- made-up sample: one week of supplier invoices ----------

const SUPPLIERS = {
  'Supplier A': [['Corrugated box, 18 in', 1.85], ['Pallet wrap, 18 in', 22.4], ['Packing tape, case', 46]],
  'Supplier B': [['Safety vest, size L', 9.2], ['Nitrile gloves, case', 38.5], ['Hard hat, white', 14.75]],
  'Supplier C': [['Freight, one truckload', 1250], ['Freight, partial load', 480]],
  'Supplier D': [['Copy paper, case', 42], ['Toner cartridge', 96], ['Shipping labels, roll', 12.3]],
  'Supplier E': [['Forklift tire', 310], ['Hydraulic hose', 58], ['Charger cable', 74.5]],
  'Supplier F': [['Barcode scanner', 289], ['Label printer', 415]],
  'Supplier G': [['Floor cleaner, 5 gal', 64], ['Trash liners, case', 31.25]],
  'Supplier H': [['Scissor lift rental, week', 520], ['Generator rental, day', 145]],
};
const NAMES = Object.keys(SUPPLIERS);

const INVOICE_HEADERS = ['Supplier', 'Invoice No', 'Invoice Date', 'PO Number', 'PO Line', 'Description', 'Qty Billed', 'Unit Price', 'Line Amount'];
const PO_HEADERS = ['PO Number', 'Line', 'Supplier', 'Item', 'Qty Ordered', 'Qty Received', 'PO Unit Price', 'Received On'];

const norm = (po) => po.replace(/-/g, '');
const keyFor = (po, line) => `${norm(po)} | ${line}`;
const round2 = (n) => Math.round(n * 100) / 100;
const day = (d) => `2026-11-${String(d).padStart(2, '0')}`;

// Every PO number at least two keystrokes from every other, so a typo can only point back to one.
function farFromAll(po, list) {
  return list.every((x) => { const k = stringDiff(norm(po), norm(x)).kind; return k === 'far'; });
}

export function sampleInvoices(seed = 7, opts = {}) {
  const rng = rngFrom(seed);
  const nPo = opts.count || 24;

  // purchase orders
  const pos = [];
  while (pos.length < nPo) {
    const no = `PO-${int(rng, 700000, 799999)}`;
    if (farFromAll(no, pos.map((p) => p.no))) pos.push({ no, vendor: pick(rng, NAMES), lines: [] });
  }
  for (const p of pos) {
    const n = rng() < 0.35 ? 1 : int(rng, 2, 4);
    for (let i = 0; i < n; i++) {
      const [desc, price] = pick(rng, SUPPLIERS[p.vendor]);
      const ordered = price >= 100 ? int(rng, 1, 6) : int(rng, 6, 120);
      p.lines.push({ po: p.no, line: String(i + 1), vendor: p.vendor, desc, price, ordered, received: ordered, recvDay: int(rng, 16, 24) });
    }
  }

  // invoices: one per PO, billing what was received at the PO price
  let invNo = int(rng, 30000, 38000);
  const inv = [];
  for (const p of pos) {
    invNo += int(rng, 3, 40);
    const number = `${p.vendor.slice(-1)}${invNo}`;
    for (const l of p.lines) inv.push({ vendor: l.vendor, number, date: day(Math.min(28, l.recvDay + int(rng, 1, 4))), po: l.po, line: l.line, desc: l.desc, qty: l.received, price: l.price, ref: l });
  }

  // Plant problems, each on its own PO so no two can be mistaken for each other.
  const order = shuffle(rng, pos);
  let k = 0;
  const takePo = (want) => {
    while (k < order.length) { const p = order[k++]; if (!want || want(p)) return p; }
    throw new Error('sample ran out of purchase orders');
  };
  const invFor = (l) => inv.find((x) => x.ref === l);
  const planted = [];

  // received, not invoiced yet
  for (let j = 0; j < 2; j++) {
    const p = takePo();
    const l = pick(rng, p.lines);
    inv.splice(inv.indexOf(invFor(l)), 1);
    planted.push({ type: 'rightOnly', key: keyFor(l.po, l.line), note: 'Received, no invoice yet' });
  }
  // billed twice
  {
    const p = takePo();
    const l = pick(rng, p.lines);
    const first = invFor(l);
    inv.push({ ...first, number: first.number + '-R', date: day(Math.min(28, Number(first.date.slice(-2)) + 3)), ref: null });
    planted.push({ type: 'duplicate', side: 'left', key: keyFor(l.po, l.line), note: 'Same line billed on a second invoice' });
  }
  // price over the PO, beyond tolerance
  {
    const p = takePo();
    const l = pick(rng, p.lines);
    invFor(l).price = round2(l.price * (1 + int(rng, 5, 9) / 100));
    planted.push({ type: 'variance', field: 'unitPrice', key: keyFor(l.po, l.line), note: 'Billed above the PO price' });
  }
  // billed the full order, only part received
  {
    const p = takePo((x) => x.lines.some((l) => l.ordered >= 8));
    const l = p.lines.find((x) => x.ordered >= 8);
    l.received = l.ordered - int(rng, 2, Math.min(6, l.ordered - 2));
    invFor(l).qty = l.ordered;
    planted.push({ type: 'variance', field: 'qty', key: keyFor(l.po, l.line), note: 'Billed for more than was received' });
  }
  // a different supplier billing against the PO
  {
    const p = takePo();
    const l = pick(rng, p.lines);
    const other = pick(rng, NAMES.filter((n) => n !== l.vendor));
    const row = invFor(l);
    invNo += int(rng, 3, 40);
    Object.assign(row, { vendor: other, number: `${other.slice(-1)}${invNo}` });
    planted.push({ type: 'variance', field: 'vendor', key: keyFor(l.po, l.line), note: 'Invoice from a supplier the PO is not with' });
  }
  // a small price difference inside the 2% tolerance
  {
    const p = takePo();
    const l = pick(rng, p.lines);
    invFor(l).price = round2(l.price + Math.max(0.01, round2(l.price * 0.01)));
    planted.push({ type: 'within', key: keyFor(l.po, l.line), note: 'Price 1% over, within tolerance' });
  }
  // PO number with two digits swapped on the invoice
  {
    const p = takePo((x) => x.lines.length === 1) ;
    const l = p.lines[0];
    const digits = l.po.slice(3);
    let typo = null;
    for (let i = 0; i < digits.length - 1 && !typo; i++) {
      if (digits[i] === digits[i + 1]) continue;
      const t = `PO-${digits.slice(0, i)}${digits[i + 1]}${digits[i]}${digits.slice(i + 2)}`;
      if (farFromAll(t, pos.filter((x) => x !== p).map((x) => x.no))) typo = t;
    }
    if (!typo) throw new Error('could not plant a PO typo');
    invFor(l).po = typo;
    planted.push({ type: 'suggested', kind: 'po-typo', key: keyFor(typo, l.line), other: keyFor(l.po, l.line), wrongSide: 'left', note: 'PO number digits swapped on the invoice' });
  }
  // right PO, billed to a line that does not exist
  {
    const p = takePo();
    const l = pick(rng, p.lines);
    const wrong = String(p.lines.length + 1);
    invFor(l).line = wrong;
    planted.push({ type: 'suggested', kind: 'wrong-line', key: keyFor(l.po, wrong), other: keyFor(l.po, l.line), wrongSide: 'left', note: 'Billed to a PO line that does not exist' });
  }
  // invoices for POs the purchasing system has never seen
  for (let j = 0; j < 2; j++) {
    let no;
    do { no = `PO-${int(rng, 810000, 899999)}`; } while (!farFromAll(no, pos.map((x) => x.no)));
    const vendor = pick(rng, NAMES);
    const [desc, price] = pick(rng, SUPPLIERS[vendor]);
    invNo += int(rng, 3, 40);
    inv.push({ vendor, number: `${vendor.slice(-1)}${invNo}`, date: day(int(rng, 18, 27)), po: no, line: '1', desc, qty: price >= 100 ? int(rng, 1, 4) : int(rng, 6, 60), price, ref: null });
    planted.push({ type: 'leftOnly', key: keyFor(no, '1'), note: 'No such PO in the purchasing system' });
  }

  inv.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number) || a.line.localeCompare(b.line));
  const invRows = inv.map((x) => [x.vendor, x.number, x.date, x.po, x.line, x.desc, x.qty, x.price.toFixed(2), (x.qty * x.price).toFixed(2)]);
  const poRows = pos.flatMap((p) => p.lines).map((l) => [l.po, l.line, l.vendor, l.desc, l.ordered, l.received, l.price.toFixed(2), day(l.recvDay)]);

  return {
    title: 'Company 1 (simulated), supplier invoices for late November',
    left: { name: 'supplier-invoices-nov.csv', format: 'csv', text: toCSV(INVOICE_HEADERS, invRows) },
    right: { name: 'po-lines-and-receipts-nov.csv', format: 'csv', text: toCSV(PO_HEADERS, poRows) },
    planted,
    meta: {},
  };
}
