// Small shared helpers for the reconciliation engine. No dependencies; runs in the browser and in Node.

// Seeded random numbers, so the same sample seed always gives the same made-up data.
export function rngFrom(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
export const int = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

export function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// How two strings of the same kind differ: one character, two swapped neighbours,
// one character missing, or more. Positions are 0-based.
export function stringDiff(a, b) {
  a = String(a ?? ''); b = String(b ?? '');
  if (a === b) return { kind: 'same', pos: [] };
  if (a.length === b.length) {
    const pos = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) pos.push(i);
    if (pos.length === 1) return { kind: 'one-off', pos };
    if (pos.length === 2 && pos[1] === pos[0] + 1 && a[pos[0]] === b[pos[1]] && a[pos[1]] === b[pos[0]]) {
      return { kind: 'transposed', pos };
    }
    return { kind: 'far', pos };
  }
  if (Math.abs(a.length - b.length) === 1) {
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    let i = 0;
    while (i < s.length && s[i] === l[i]) i++;
    if (s.slice(i) === l.slice(i + 1)) return { kind: 'missing-char', pos: [i] };
  }
  return { kind: 'far', pos: [] };
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Sentence-case text inside a sentence: lower-case the first word unless it is all capitals (PO, ISO).
export function lowFirst(s) {
  return String(s ?? '').replace(/^\S+/, (w) => (w === w.toUpperCase() ? w : w.toLowerCase()));
}
