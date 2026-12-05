// UN/EDIFACT parsing: turns raw EDI text into segments. Honours the UNA service string
// (separators and release character).

export function parseEdifact(text) {
  let comp = ':', elem = '+', rel = '?', seg = "'";
  let src = String(text ?? '').trim();
  if (src.startsWith('UNA')) {
    comp = src[3]; elem = src[4]; rel = src[6]; seg = src[8];
    src = src.slice(9);
  }
  const segments = [];
  let cur = '', parts = [], el = [];
  const flushComp = () => { el.push(cur); cur = ''; };
  const flushElem = () => { flushComp(); parts.push(el); el = []; };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === rel) { cur += src[++i] ?? ''; continue; }
    if (ch === comp) { flushComp(); continue; }
    if (ch === elem) { flushElem(); continue; }
    if (ch === seg) {
      flushElem();
      const tag = (parts[0]?.[0] || '').trim();
      if (tag) segments.push({ tag, el: parts.slice(1) });
      parts = []; el = []; cur = '';
      continue;
    }
    if (ch === '\n' || ch === '\r') continue;
    cur += ch;
  }
  return segments;
}

export const looksLikeEdifact = (text) => /^\s*(UNA|UNB)/.test(String(text ?? ''));

const escEdi = (s) => String(s ?? '').replace(/([?'+:])/g, '?$1');
export { escEdi };
