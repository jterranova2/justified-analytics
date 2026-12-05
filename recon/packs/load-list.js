// Load-list pack: the ocean carrier's load list (its export bookings for the sailing, prepared
// with marine operations) against the containers the port's system shows physically at the
// terminal. Run before loading, while there is still time to fix what does not match.
// All data made by sample() is simulated: fictional owner prefixes, bookings, seals and vessel.

import { rngFrom, pick, int, shuffle, stringDiff } from '../engine/util.js';
import { parseEdifact, looksLikeEdifact, escEdi } from '../engine/edifact.js';
import { toCSV } from '../engine/csv.js';

// ---------- container numbers (ISO 6346) ----------

const LETTER = (() => {
  const m = {};
  let v = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (v % 11 === 0) v++;
    m[ch] = v++;
  }
  return m;
})();

export function checkDigit(first10) {
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = first10[i];
    const v = /[0-9]/.test(ch) ? Number(ch) : LETTER[ch];
    sum += v * Math.pow(2, i);
  }
  return (sum % 11) % 10;
}

// Fictional owner prefixes, used only for simulated boxes. All sit in the rarely issued Q range;
// they were not looked up in the BIC register, so treat them as made up, not as cleared.
export const SIM_OWNERS = ['QZXU', 'QJVU', 'QKWU', 'QYRU'];

export function validContainer(c) {
  return typeof c === 'string' && /^[A-Z]{4}\d{7}$/.test(c) && checkDigit(c.slice(0, 10)) === Number(c[10]);
}

function containerNumber(rng, owners = SIM_OWNERS) {
  const own = pick(rng, owners);
  let serial = '';
  for (let i = 0; i < 6; i++) serial += Math.floor(rng() * 10);
  return own + serial + checkDigit(own + serial);
}

function numberer(rng) {
  const seen = new Set();
  return () => {
    let c;
    do { c = containerNumber(rng); } while (seen.has(c));
    seen.add(c);
    return c;
  };
}

// ---------- the pack ----------

const PORT_NAMES = { CNSHA: 'Shanghai', KRPUS: 'Busan', JPTYO: 'Tokyo', TWKHH: 'Kaohsiung', SGSIN: 'Singapore', USOAK: 'Oakland' };

const SIDES = { left: { label: 'Carrier load list', short: 'Carrier', phrase: 'the carrier load list' }, right: { label: 'Boxes at the terminal (port system)', short: 'Terminal', phrase: 'the port system' } };

export const loadListPack = {
  id: 'load-list',
  name: 'Vessel load list',
  industry: 'Shipping and ports',
  blurb: 'The carrier’s load list, built from its export bookings, against the boxes the port system shows at the terminal. Run it before the cargo cutoff.',
  unit: 'container',
  unitPlural: 'containers',
  sides: SIDES,
  fields: {
    unit: { label: 'Container', type: 'id', synonyms: ['container no', 'container number', 'container id', 'cntr', 'cntr no', 'equipment', 'equipment id', 'equipment no', 'box', 'unit no', 'unit number'] },
    booking: { label: 'Booking', type: 'code', synonyms: ['booking no', 'booking ref', 'booking number', 'booking reference', 'bkg', 'bkg no'] },
    size: { label: 'Size/type', type: 'code', synonyms: ['iso', 'iso code', 'iso type', 'size type code', 'eq type', 'equipment type', 'sztp'] },
    kg: { label: 'Weight (kg)', type: 'number', synonyms: ['vgm', 'vgm kg', 'gross weight', 'gross weight kg', 'gross kg', 'gross wt kg', 'weight', 'weight kg', 'wt kg'] },
    pod: { label: 'Port of discharge', type: 'code', synonyms: ['pod', 'discharge port', 'disch port', 'destination port', 'dest port'] },
    seal: { label: 'Seal', type: 'code', synonyms: ['seal no', 'seal number', 'seal id', 'carrier seal'] },
    imo: { label: 'Dangerous goods class', type: 'code', synonyms: ['imo', 'imo class', 'imdg', 'imdg class', 'dg', 'dg class', 'hazmat class', 'hazard class'] },
  },
  key: 'unit',
  nearKinds: { transposed: 'Two digits swapped', 'one-off': 'One digit different', 'missing-char': 'One digit missing' },
  display: {
    pod: (v) => (v ? `${v}${PORT_NAMES[v] ? ` (${PORT_NAMES[v]})` : ''}` : 'none'),
    kg: (v) => (v == null ? 'none' : `${v.toLocaleString('en-US')} kg`),
    imo: (v) => (v ? `class ${v}` : 'none'),
  },
  context: (rec) => [rec.f.booking && `booking ${rec.f.booking}`, rec.f.size, rec.f.pod && `to ${rec.f.pod}`, (rec.raw?.yard || rec.raw?.['Yard Position']) && `yard ${rec.raw.yard || rec.raw['Yard Position']}`].filter(Boolean).join(' · '),
  show: ['booking', 'size', 'kg', 'pod', 'seal', 'imo'],
  compare: [
    { field: 'imo', label: 'Dangerous goods class', severity: 'high' },
    { field: 'pod', label: 'Port of discharge', severity: 'high' },
    { field: 'size', label: 'Size/type', severity: 'high' },
    { field: 'kg', label: 'Weight', severity: 'medium', tol: { pct: 2.5 } },
    { field: 'seal', label: 'Seal', severity: 'medium' },
  ],
  tolerancesNote: 'Weights within 2.5% count as agreeing.',
  ghost: {
    leftOnly: { title: 'On the load list, not at the terminal', severity: 'high', action: 'The box has not gated in. Chase the shipper or trucker before the cargo cutoff, if it will miss, the booking rolls to the next sailing, so tell the customer.' },
    rightOnly: { title: 'At the terminal, not on the load list', severity: 'high', action: 'An export box is in the yard with no place on this sailing. Check its booking: add it to the load list, or it gets left behind.' },
    duplicate: { title: 'Listed twice', severity: 'low', action: 'Delete the extra line so the box is counted once.' },
    suggested: { title: 'Probably the same box, typed differently', severity: 'medium', action: 'Confirm it is the same box, then fix the number on the side that is wrong.' },
  },
  varianceActions: {
    imo: 'Urgent: the dangerous goods class must match the declaration before the box is planned onto the ship. Check the dangerous goods declaration.',
    pod: 'Urgent: the load list and the port system disagree on where the box goes. Fix it before stowage planning, or it gets stowed for the wrong port.',
    size: 'Check the box in the yard. The stowage plan and the freight charge both depend on size and type.',
    kg: 'Check the verified gross mass (VGM). A box without a correct VGM should not be planned onto the ship, and a wrong weight throws off the stability plan.',
    seal: 'Check the seal number taken at the gate against the load list’s. A different seal can mean the box was opened.',
  },
  // Sample assumptions for the demo, in US dollars per exception. Not real rates.
  costs: { leftOnly: 450, rightOnly: 300, size: 600, pod: 2500, kg: 250, seal: 150, imo: 1200, duplicate: 0, suggested: 0 },
  costNote: 'Dollar figures are sample assumptions for the demo, not real rates.',
  costShort: 'sample assumptions, not real rates',

  validate(rec) {
    const c = rec.f.unit;
    if (!c) return [];
    if (!/^[A-Z]{4}\d{7}$/.test(c)) return [{ code: 'format', msg: 'Is not in container number format (4 letters, 7 digits)' }];
    if (!validContainer(c)) return [{ code: 'check-digit', msg: 'Fails the container check digit' }];
    return [];
  },

  // Two leftover boxes that are probably the same one, typed differently.
  nearMatch(a, b) {
    const ka = a.key, kb = b.key;
    if (ka.length < 10 || ka.slice(0, 4) !== kb.slice(0, 4)) return null;
    const d = stringDiff(ka, kb);
    if (!['one-off', 'transposed', 'missing-char'].includes(d.kind)) return null;
    let score = d.kind === 'transposed' ? 0.7 : 0.62;
    const why = [d.kind === 'transposed' ? 'Two digits swapped' : d.kind === 'one-off' ? 'One digit different' : 'One digit missing'];
    const va = validContainer(ka), vb = validContainer(kb);
    let wrongSide = null;
    if (va !== vb) {
      score += 0.12;
      wrongSide = va ? 'right' : 'left';
      why.push(`the ${SIDES[wrongSide].short.toLowerCase()} number fails the check digit`);
    }
    const agrees = [];
    if (a.f.booking && a.f.booking === b.f.booking) { score += 0.08; agrees.push('booking'); }
    if (a.f.size && a.f.size === b.f.size) { score += 0.03; agrees.push('size'); }
    if (a.f.pod && a.f.pod === b.f.pod) { score += 0.03; agrees.push('port'); }
    if (a.f.kg && b.f.kg && Math.abs(a.f.kg - b.f.kg) <= a.f.kg * 0.025) { score += 0.04; agrees.push('weight'); }
    if (agrees.length) why.push(`same ${agrees.join(', ')}`);
    return { kind: d.kind, score: Math.min(0.99, Number(score.toFixed(2))), reason: why.join('; '), pos: d.pos, wrongSide, agrees };
  },

  connectors: {
    edi: {
      label: 'EDIFACT CODECO gate-in reports',
      detect: looksLikeEdifact,
      read: readCodeco,
      write: writeCodeco,
    },
  },

  sample: sampleLoadList,
};

// ---------- EDIFACT CODECO (D.95B) gate-in reports ----------

const pad = (n, w = 2) => String(n).padStart(w, '0');
function ediTime(iso) {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
}
function isoFromEdi(t) {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(t || '');
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00Z` : '';
}

// boxes: [{ unit, booking, size, kg, pod, seal, imo, un, yard, time }]
// One gate-in report (BGM 34) listing the export boxes received for the sailing.
export function writeCodeco(boxes, meta) {
  const ctrl = meta.ctrl || '000001';
  const segs = [
    `UNH+1+CODECO:D:95B:UN:ITG14`,
    `BGM+34+${escEdi(meta.voyage)}GIN+9`,
    `TDT+20+${escEdi(meta.voyage)}+1++CARRIER:172:20+++SIM:103::${escEdi(meta.vessel)}`,
    `LOC+9+${meta.departure}:139:6`,
    `DTM+137:${ediTime(meta.end)}:203`,
    `NAD+CF+CARRIER:160:20`,
  ];
  for (const m of boxes) {
    segs.push(`EQD+CN+${escEdi(m.unit)}+${escEdi(m.size)}:102:5++2+5`);
    if (m.booking) segs.push(`RFF+BN:${escEdi(m.booking)}`);
    segs.push(`DTM+7:${ediTime(m.time)}:203`, `LOC+11+${m.pod}:139:6`, `MEA+AAE+VGM+KGM:${Math.round(m.kg)}`);
    if (m.seal) segs.push(`SEL+${escEdi(m.seal)}+CA`);
    if (m.imo) segs.push(`DGS+IMD+${escEdi(m.imo)}+${m.un || ''}`);
    segs.push(`FTX+AAI+++${escEdi(m.yard)}`);
  }
  segs.push(`CNT+16:${boxes.length}`);
  segs.push(`UNT+${segs.length + 1}+1`);
  const t = ediTime(meta.end);
  return ["UNA:+.? '", `UNB+UNOA:2+TERMINAL+CARRIER+${t.slice(2, 8)}:${t.slice(8, 12)}+${ctrl}'`, ...segs.map((s) => s + "'"), `UNZ+1+${ctrl}'`].join('\n') + '\n';
}

export const CODECO_HEADERS = ['unit', 'booking', 'size', 'kg', 'pod', 'seal', 'imo', 'yard', 'gate_in_at'];

// Reads CODECO gate-in reports into a table whose columns are already the pack's field names.
// Gate-out reports (BGM 36) take the box off the list again, so the table is what is still in.
export function readCodeco(text) {
  const segs = parseEdifact(text);
  const boxes = new Map();
  const meta = { messages: 0 };
  let cur = null, gateOut = false;
  const flush = () => { if (cur) { if (gateOut) boxes.delete(cur.unit); else boxes.set(cur.unit, cur); } cur = null; };
  for (const s of segs) {
    const v = (i, j = 0) => s.el[i]?.[j] ?? '';
    switch (s.tag) {
      case 'UNH': flush(); meta.messages++; meta.type = v(1, 0); break;
      case 'BGM': gateOut = v(0) === '36'; meta.report = v(0) === '34' ? 'gate-in report' : v(0) === '36' ? 'gate-out report' : `BGM ${v(0)}`; break;
      case 'TDT': if (!cur && v(0) === '20') { meta.voyage = v(1); meta.vessel = v(7, 3) || v(7, 0); } break;
      case 'LOC':
        if (!cur && v(0) === '9') meta.departure = v(1, 0);
        if (cur && v(0) === '11') cur.pod = v(1, 0);
        break;
      case 'EQD': flush(); if (v(0) === 'CN') cur = { unit: v(1), size: v(2, 0) }; break;
      case 'RFF': if (cur && v(0, 0) === 'BN') cur.booking = v(0, 1); break;
      case 'DTM': if (cur && v(0, 0) === '7') cur.gate_in_at = isoFromEdi(v(0, 1)); break;
      case 'MEA': if (cur && v(1) === 'VGM') cur.kg = v(2, 1); break;
      case 'SEL': if (cur) cur.seal = v(0); break;
      case 'DGS': if (cur && v(0) === 'IMD') cur.imo = v(1); break;
      case 'FTX': if (cur && v(0) === 'AAI') cur.yard = v(3); break;
      case 'CNT': case 'UNT': flush(); break;
    }
  }
  flush();
  const rows = [...boxes.values()].map((b) => CODECO_HEADERS.map((h) => b[h] ?? ''));
  return { headers: CODECO_HEADERS.slice(), rows, meta };
}

// ---------- made-up sample: one simulated sailing ----------

const SIZES = [['45G1', 0.42], ['42G1', 0.24], ['22G1', 0.22], ['45R1', 0.07], ['22T6', 0.05]];
const PODS = [['CNSHA', 0.3], ['KRPUS', 0.22], ['JPTYO', 0.18], ['TWKHH', 0.16], ['SGSIN', 0.14]];
const DG = [['3', '1263'], ['8', '1760'], ['9', '3077'], ['2.1', '1950']];

function weighted(rng, list) {
  let x = rng();
  for (const [v, w] of list) { if ((x -= w) <= 0) return v; }
  return list[list.length - 1][0];
}

function weightFor(rng, size) {
  const twenty = size.startsWith('2');
  const kg = twenty ? int(rng, 9000, 24000) : int(rng, 11000, 27500);
  return Math.round(kg / 10) * 10;
}

const sealNo = (rng) => 'QX' + String(int(rng, 0, 999999)).padStart(6, '0');

// Changes one serial digit so the number no longer passes its check digit.
function typoOneOff(rng, c) {
  for (let tries = 0; tries < 50; tries++) {
    const i = int(rng, 4, 9);
    const d = (Number(c[i]) + int(rng, 1, 9)) % 10;
    const t = c.slice(0, i) + d + c.slice(i + 1);
    if (!validContainer(t)) return t;
  }
  return c.slice(0, 4) + '0000000';
}

// Swaps two neighbouring serial digits so the number no longer passes its check digit.
function typoSwap(rng, c) {
  for (let tries = 0; tries < 50; tries++) {
    const i = int(rng, 4, 8);
    if (c[i] === c[i + 1]) continue;
    const t = c.slice(0, i) + c[i + 1] + c[i] + c.slice(i + 2);
    if (!validContainer(t)) return t;
  }
  return typoOneOff(rng, c);
}

// How people type container numbers in spreadsheets: sometimes with spaces and a dash.
const looseFormat = (c) => `${c.slice(0, 4)} ${c.slice(4, 10)}-${c[10]}`;

const CARRIER_HEADERS = ['Container No', 'Booking No', 'Size/Type', 'Gross Weight (kg)', 'POD', 'Seal No', 'IMO Class'];
const TERMINAL_CSV_HEADERS = ['Equipment ID', 'Booking Ref', 'ISO Code', 'VGM (kg)', 'Discharge Port', 'Seal Number', 'IMDG Class', 'Yard Position', 'Gate-In Time'];

// opts.rightFormat: 'edi' (default) or 'csv'
export function sampleLoadList(seed = 12, opts = {}) {
  const rng = rngFrom(seed);
  const next = numberer(rng);
  const n = opts.count || 140;
  const voyage = `SIM${pad(int(rng, 10, 99))}E`;
  const meta = {
    vessel: 'Vessel A (simulated)', voyage, departure: 'USOAK',
    start: '2026-11-30T15:00:00Z', end: '2026-12-03T01:00:00Z', ctrl: String(100000 + int(rng, 0, 899999)),
  };

  // the carrier's plan
  const plan = [];
  let booking = null, left = 0;
  for (let i = 0; i < n; i++) {
    if (left <= 0) { booking = 'BK' + String(int(rng, 100000, 999999)); left = int(rng, 1, 5); }
    left--;
    const size = weighted(rng, SIZES);
    const box = { unit: next(), booking, size, kg: weightFor(rng, size), pod: weighted(rng, PODS), seal: sealNo(rng), imo: '', un: '' };
    if (rng() < 0.05 && size !== '45R1') { const [cls, un] = pick(rng, DG); box.imo = cls; box.un = un; }
    plan.push(box);
  }
  if (!plan.some((b) => b.imo)) { plan[3].imo = '3'; plan[3].un = '1263'; }

  // what the port system shows in the yard: a copy of the plan, then the planted problems
  const order = shuffle(rng, plan.map((_, i) => i));
  let k = 0;
  const take = (want) => {
    while (k < order.length) {
      const i = order[k++];
      if (!want || want(plan[i])) return i;
    }
    throw new Error('sample ran out of boxes');
  };
  const planted = [];
  const inYard = new Map(plan.map((b, i) => [i, { ...b }]));
  const carrierRows = plan.map((b) => ({ ...b }));

  for (let j = 0; j < 3; j++) {
    const i = take();
    inYard.delete(i);
    planted.push({ type: 'leftOnly', key: plan[i].unit, note: 'On the load list, never gated in' });
  }
  const extras = [];
  for (let j = 0; j < 2; j++) {
    const size = weighted(rng, SIZES);
    const box = { unit: next(), booking: 'BK' + String(int(rng, 100000, 999999)), size, kg: weightFor(rng, size), pod: weighted(rng, PODS), seal: sealNo(rng), imo: '', un: '' };
    extras.push(box);
    planted.push({ type: 'rightOnly', key: box.unit, note: 'In the yard, not on the load list' });
  }
  {
    const i = take();
    const wrong = typoSwap(rng, plan[i].unit);
    inYard.get(i).unit = wrong;
    planted.push({ type: 'suggested', kind: 'transposed', key: plan[i].unit, other: wrong, wrongSide: 'right', note: 'Gate clerk swapped two digits' });
  }
  {
    const i = take();
    const wrong = typoOneOff(rng, plan[i].unit);
    carrierRows[i].unit = wrong;
    planted.push({ type: 'suggested', kind: 'one-off', key: wrong, other: plan[i].unit, wrongSide: 'left', note: 'Carrier typed one digit wrong' });
  }
  {
    const i = take();
    carrierRows.splice(int(rng, Math.floor(n / 2), n - 1), 0, { ...plan[i] });
    planted.push({ type: 'duplicate', side: 'left', key: plan[i].unit, note: 'Same box on the carrier list twice' });
  }
  for (const pct of [8.4, -11.7]) {
    const i = take();
    const b = inYard.get(i);
    b.kg = Math.round((b.kg * (1 + pct / 100)) / 10) * 10;
    planted.push({ type: 'variance', field: 'kg', key: plan[i].unit, note: `Weight off by ${pct}%` });
  }
  for (const pct of [1.2, -1.6, 0.5]) {
    const i = take();
    const b = inYard.get(i);
    b.kg = Math.round((b.kg * (1 + pct / 100)) / 10) * 10;
    planted.push({ type: 'within', field: 'kg', key: plan[i].unit, note: `Weight off by ${pct}%, within tolerance` });
  }
  {
    const i = take();
    const b = inYard.get(i);
    b.pod = PODS.map((p) => p[0]).find((p) => p !== b.pod);
    planted.push({ type: 'variance', field: 'pod', key: plan[i].unit, note: `Port of discharge ${plan[i].pod} vs ${b.pod}` });
  }
  {
    const i = take((x) => x.size === '45G1' || x.size === '42G1');
    const b = inYard.get(i);
    b.size = b.size === '45G1' ? '42G1' : '45G1';
    planted.push({ type: 'variance', field: 'size', key: plan[i].unit, note: `Size/type ${plan[i].size} vs ${b.size}` });
  }
  {
    const i = take();
    const b = inYard.get(i);
    b.seal = sealNo(rng);
    planted.push({ type: 'variance', field: 'seal', key: plan[i].unit, note: 'Different seal number' });
  }
  {
    const i = take((x) => x.imo);
    const b = inYard.get(i);
    b.imo = ''; b.un = '';
    planted.push({ type: 'variance', field: 'imo', key: plan[i].unit, note: `Dangerous goods class ${plan[i].imo} missing in the port system` });
  }

  // the port system's yard inventory, in gate-in order, with yard positions and gate times
  const moves = shuffle(rng, [...inYard.values(), ...extras]);
  const span = Date.parse(meta.end) - Date.parse(meta.start);
  const step = Math.floor(span / (moves.length + 1) / 60000);
  let t = Date.parse(meta.start);
  moves.forEach((m) => {
    m.yard = `${'ABCDEF'[int(rng, 0, 5)]}${pad(int(rng, 1, 24))}-${pad(int(rng, 1, 8))}-${int(rng, 1, 5)}`;
    t += int(rng, Math.max(1, step - 10), step + 10) * 60000;
    m.time = new Date(Math.min(t, Date.parse(meta.end) - 60000)).toISOString();
  });

  const carrierText = toCSV(CARRIER_HEADERS, carrierRows.map((b, j) => [
    j % 9 === 4 ? looseFormat(b.unit) : b.unit, b.booking, b.size, b.kg.toLocaleString('en-US'), b.pod, b.seal, b.imo,
  ]));

  let right;
  if ((opts.rightFormat || 'edi') === 'csv') {
    right = {
      name: `terminal-yard-inventory-${voyage}.csv`, format: 'csv',
      text: toCSV(TERMINAL_CSV_HEADERS, moves.map((m) => [m.unit, m.booking, m.size, m.kg, m.pod, m.seal, m.imo, m.yard, m.time])),
    };
  } else {
    right = { name: `terminal-CODECO-gate-in-${voyage}.edi`, format: 'edi', text: writeCodeco(moves, meta) };
  }

  return {
    title: `${meta.vessel}, voyage ${voyage}, Oakland, checked before the cargo cutoff`,
    left: { name: `carrier-load-list-${voyage}.csv`, format: 'csv', text: carrierText },
    right,
    planted,
    meta,
  };
}
