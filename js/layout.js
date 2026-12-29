// Layout helpers: mouse-following tooltips, resizable side panels,
// and drag-to-rearrange build cards. Everything is remembered in localStorage.

import { getLocal, setLocal } from './store.js?v=1798521097';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Tooltip that follows the mouse ----------
// Any element with data-tip-name (and optional data-tip-kind, data-tip-text, data-tip-el) gets one.
export function initTooltips() {
  const tip = document.createElement('div');
  tip.id = 'tip';
  tip.hidden = true;
  document.body.appendChild(tip);
  let current = null;

  const place = (x, y) => {
    const pad = 16;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let left = x + pad;
    let top = y + pad;
    if (left + w > window.innerWidth - 8) left = x - w - pad;
    if (top + h > window.innerHeight - 8) top = y - h - pad;
    tip.style.transform = `translate(${Math.max(8, left)}px, ${Math.max(8, top)}px)`;
  };

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const t = e.target.closest?.('[data-tip-name]');
    if (t === current) return;
    current = t;
    if (!t) { tip.hidden = true; return; }
    const { tipName, tipKind, tipText, tipEl, tipBest } = t.dataset;
    tip.className = tipEl || '';
    tip.innerHTML = `
      ${tipKind ? `<div class="tip-kind">${esc(tipKind)}</div>` : ''}
      <div class="tip-name">${esc(tipName)}</div>
      ${tipBest ? `<div class="tip-best"><b>Best at</b> ${esc(tipBest)}</div>` : ''}
      ${tipText ? `<div class="tip-text">${esc(tipText)}</div>` : ''}`;
    tip.hidden = false;
    place(e.clientX, e.clientY);
  });
  document.addEventListener('pointermove', (e) => {
    if (!tip.hidden) place(e.clientX, e.clientY);
  });
  document.addEventListener('pointerout', (e) => {
    if (current && !current.contains(e.relatedTarget)) { current = null; tip.hidden = true; }
  });
  window.addEventListener('scroll', () => { tip.hidden = true; current = null; }, true);
}

// ---------- Resizable side panels (desktop) ----------
const MIN_W = 240;
const MAX_W = 760;

export function initSplitters() {
  const layout = document.querySelector('.layout');
  const saved = getLocal('panelWidths', {});
  if (saved.left) layout.style.setProperty('--left-w', saved.left + 'px');
  if (saved.right) layout.style.setProperty('--right-w', saved.right + 'px');

  for (const handle of layout.querySelectorAll('.splitter')) {
    const side = handle.dataset.side;
    handle.title = 'Drag to resize. Double-click to reset.';
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      document.body.classList.add('resizing');
      const rect = layout.getBoundingClientRect();
      const padPx = parseFloat(getComputedStyle(layout).paddingLeft) || 0;
      const move = (ev) => {
        let w = side === 'left' ? ev.clientX - rect.left - padPx : rect.right - padPx - ev.clientX;
        w = Math.round(Math.min(MAX_W, Math.max(MIN_W, w)));
        layout.style.setProperty(side === 'left' ? '--left-w' : '--right-w', w + 'px');
        saved[side] = w;
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        document.body.classList.remove('resizing');
        setLocal('panelWidths', saved);
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
    });
    handle.addEventListener('dblclick', () => {
      delete saved[side];
      layout.style.removeProperty(side === 'left' ? '--left-w' : '--right-w');
      setLocal('panelWidths', saved);
    });
  }
}

// ---------- Build card order ----------
export const DEFAULT_CARD_LAYOUT = { a: ['summary', 'exotic', 'subclass'], b: ['weapons', 'sets', 'links', 'armor'] };

// Returns {a:[keys], b:[keys]} with every known card present exactly once.
export function cardLayout(known) {
  const saved = getLocal('cardLayout', DEFAULT_CARD_LAYOUT);
  const seen = new Set();
  const clean = (list) => (list || []).filter((k) => known.includes(k) && !seen.has(k) && seen.add(k));
  const out = { a: clean(saved.a), b: clean(saved.b) };
  // The armor set card belongs right under Weapons, also in a layout saved before it existed
  if (known.includes('sets') && !seen.has('sets')) {
    const col = [out.a, out.b].find((c) => c.includes('weapons'));
    if (col) { col.splice(col.indexOf('weapons') + 1, 0, 'sets'); seen.add('sets'); }
  }
  for (const k of known) if (!seen.has(k)) (DEFAULT_CARD_LAYOUT.a.includes(k) ? out.a : out.b).push(k);
  return out;
}

// Drag a card by its grip into any spot in either column.
export function enableCardDrag(root) {
  let dragging = null;
  for (const grip of root.querySelectorAll('.grip')) {
    const slot = grip.closest('.slot');
    grip.addEventListener('mousedown', () => { slot.draggable = true; });
    grip.addEventListener('mouseup', () => { slot.draggable = false; });
    slot.addEventListener('dragstart', (e) => {
      if (!slot.draggable) return;
      dragging = slot;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', slot.dataset.card);
      requestAnimationFrame(() => slot.classList.add('dragging'));
    });
    slot.addEventListener('dragend', () => {
      slot.draggable = false;
      slot.classList.remove('dragging');
      dragging = null;
      for (const c of root.querySelectorAll('[data-col]')) c.classList.remove('drop-on');
      save(root);
    });
  }
  for (const col of root.querySelectorAll('[data-col]')) {
    col.addEventListener('dragover', (e) => {
      if (!dragging) return;
      e.preventDefault();
      col.classList.add('drop-on');
      const after = [...col.querySelectorAll('.slot:not(.dragging)')]
        .find((s) => e.clientY < s.getBoundingClientRect().top + s.offsetHeight / 2);
      if (after) col.insertBefore(dragging, after);
      else col.appendChild(dragging);
    });
    col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop-on'); });
    col.addEventListener('drop', (e) => e.preventDefault());
  }
}

function save(root) {
  const read = (c) => [...root.querySelectorAll(`[data-col="${c}"] > .slot`)].map((s) => s.dataset.card);
  setLocal('cardLayout', { a: read('a'), b: read('b') });
}
