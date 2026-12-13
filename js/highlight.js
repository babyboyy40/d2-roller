// Highlights item names and game keywords inside any generated text (play loop, reasons...).
// To add a keyword, add a pattern to KEYWORDS below; that's it.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// pattern (regex source, matched as whole words, case-insensitive) -> color group
export const KEYWORDS = {
  solar: ['scorch\\w*', 'ignit\\w*', 'radiant', 'restoration', 'cure[ds]?', 'sunspots?', 'firesprites?', 'solar'],
  arc: ['jolt(?:ed|s)?', 'blind(?:ed|s)?', 'amplified', 'ionic traces?', 'bolt charge', 'arc'],
  void: ['volatile', 'weaken(?:ed|s)?', 'suppress(?:ed|ion)?', 'devour', 'invisib\\w*', 'overshields?', 'void breaches?', 'void'],
  stasis: ['slow(?:ed|s)?', 'freez\\w*', 'frozen', 'shatter\\w*', 'stasis crystals?', 'frost armor', 'stasis shards?', 'stasis'],
  strand: ['sever(?:ed|s)?', 'suspend(?:ed|s)?', 'unravel\\w*', 'threadlings?', 'tangles?', 'woven mail', 'strand'],
  prismatic: ['transcendence', 'prismatic'],
  general: ['orbs? of power', 'armor charge', 'heavy ammo', 'special ammo', 'damage resistance', 'charged with light',
    'powered melee', 'finishers?', 'healing', 'heal(?:s|ed)?', 'precision', 'add-clear', 'add clear', 'set bonuses?'],
};

// items: [{name, kind, text, el}] -> names become highlighted with a hover tooltip
export function makeHighlighter(items = [], element = '') {
  const named = items.filter((i) => i.name && i.name.length > 2);
  const byName = new Map(named.map((i) => [i.name.toLowerCase(), i]));
  const groupOf = [];
  const parts = [];
  for (const i of [...named].sort((a, b) => b.name.length - a.name.length)) {
    parts.push(reEsc(i.name)); groupOf.push('item');
  }
  for (const [group, list] of Object.entries(KEYWORDS)) for (const p of list) { parts.push(p); groupOf.push(group); }
  if (!parts.length) return esc;
  const re = new RegExp(`(?<![\\w'])(${parts.map((p) => `(${p})`).join('|')})(?![\\w'])`, 'gi');

  return (text) => {
    let out = '';
    let last = 0;
    for (const m of String(text ?? '').matchAll(re)) {
      out += esc(text.slice(last, m.index));
      const gi = m.slice(2).findIndex((x) => x !== undefined);
      const group = groupOf[gi];
      if (group === 'item') {
        const it = byName.get(m[0].toLowerCase());
        out += `<span class="hl hl-item ${esc(it?.el || element)}" data-tip-name="${esc(it?.name)}" data-tip-kind="${esc(it?.kind || '')}" data-tip-text="${esc(it?.text || '')}" data-tip-el="${esc(it?.el || element)}">${esc(m[0])}</span>`;
      } else {
        out += `<span class="hl hl-kw ${group}">${esc(m[0])}</span>`;
      }
      last = m.index + m[0].length;
    }
    return out + esc(String(text ?? '').slice(last));
  };
}
