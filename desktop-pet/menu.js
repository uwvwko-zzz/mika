const api = window.mikaMenu;
const svg = document.getElementById('disc');
const NS = 'http://www.w3.org/2000/svg';

const SIZE = 408;
const C = SIZE / 2;
const R_IN = 62;      // hub radius
const R_MID = 132;    // inner ring outer edge
const R_OUT = 200;    // outer ring outer edge

let state = null;
let openGroup = null;
let token = 0;
let sizeSent = false;

// Every path is drawn as a single closed segment between two radii.
function sector(r0, r1, a0, a1) {
  const pt = (r, a) => {
    const rad = ((a - 90) * Math.PI) / 180;
    return [C + r * Math.cos(rad), C + r * Math.sin(rad)];
  };
  const large = a1 - a0 > 180 ? 1 : 0;
  const [x0, y0] = pt(r1, a0);
  const [x1, y1] = pt(r1, a1);
  const [x2, y2] = pt(r0, a1);
  const [x3, y3] = pt(r0, a0);
  return [
    'M', x0, y0,
    'A', r1, r1, 0, large, 1, x1, y1,
    'L', x2, y2,
    'A', r0, r0, 0, large, 0, x3, y3,
    'Z',
  ].join(' ');
}

function place(r, a) {
  const rad = ((a - 90) * Math.PI) / 180;
  return [C + r * Math.cos(rad), C + r * Math.sin(rad)];
}

function element(tag, attributes = {}) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

// Long labels do not fit a wedge on one line. Split at a separator when there
// is one, otherwise in the middle.
function lines(label) {
  if (label.length <= 4) return [label];
  const cut = label.indexOf('、') !== -1 ? label.indexOf('、') + 1 : Math.ceil(label.length / 2);
  return [label.slice(0, cut), label.slice(cut)];
}

// One wedge + its label. `mark` adds a small trailing glyph (check / current).
function wedge(r0, r1, a0, a1, label, options = {}) {
  const group = element('g', { class: 'sector' + (options.cls ? ' ' + options.cls : '') });
  group.append(element('path', { d: sector(r0, r1, a0, a1) }));
  const [x, y] = place((r0 + r1) / 2, (a0 + a1) / 2);
  const rows = options.multi ? lines(label) : [label];
  const leading = 15;
  const text = element('text', {
    x, y: y - ((rows.length - 1) * leading) / 2,
    'text-anchor': 'middle', 'dominant-baseline': 'central',
  });
  rows.forEach((row, index) => {
    const span = element('tspan', { x, dy: index ? leading : 0 });
    span.textContent = row;
    if (index === rows.length - 1 && options.mark) {
      const flag = element('tspan', { class: 'mark', dx: 3 });
      flag.textContent = options.mark;
      span.append(flag);
    }
    text.append(span);
  });
  group.append(text);
  if (options.disabled) group.classList.add('off');
  else if (options.onClick) group.addEventListener('click', options.onClick);
  if (options.onHover) {
    group.addEventListener('pointerenter', () => options.onHover());
    group.addEventListener('click', options.onClick);
  }
  return group;
}

function act(payload) {
  return () => api.action(payload);
}

// The four inner-ring groups, each expanding into the outer ring on hover.
function groups() {
  return [
    {
      key: 'actions', label: '动作',
      items: state.actions.map(([label, id]) => ({ label, payload: { type: 'action', id } })),
    },
    {
      key: 'expressions', label: '表情',
      items: state.expressions.map((label, index) => ({
        label, mark: index === state.selected ? '●' : '', payload: { type: 'expression', index },
      })),
      disabled: !state.expressions.length,
    },
    {
      key: 'looks', label: '外观',
      items: [
        { label: state.viewLabel === '全身' ? '返回全身' : '脸部特写', payload: { type: 'view' }, disabled: !state.viewReady },
        { label: '大小调节…', payload: { type: 'size' } },
        { label: '圣诞帽', mark: state.santaHat ? '✓' : '', payload: { type: 'santaHat' } },
        { label: '显示丝袜', mark: state.stockings ? '✓' : '', payload: { type: 'stockings' } },
        { label: '显示鞋子', mark: state.shoes ? '✓' : '', payload: { type: 'shoes' } },
        { label: '显示领结', mark: state.neckBow ? '✓' : '', payload: { type: 'neckBow' } },
      ],
    },
    {
      key: 'window', label: '窗口',
      items: [
        { label: '鼠标穿透', mark: state.passThrough ? '✓' : '', payload: { type: 'pass' } },
        { label: '始终置顶', mark: state.pinned ? '✓' : '', payload: { type: 'pinned' } },
      ],
    },
  ];
}

function render() {
  if (!state) return;
  svg.replaceChildren();

  // Opaque base plate. Without it the wedges are transparent and whatever is
  // behind the window (the pet, other apps) shows through, making labels
  // unreadable. It only grows to the outer radius while a sub-ring is open.
  const list = groups().find(item => item.key === openGroup);
  const open = !!(list && list.items.length);
  svg.append(element('circle', {
    class: 'plate', cx: C, cy: C, r: open ? R_OUT + 4 : R_MID + 4,
  }));

  // Outer ring: either empty, or the hovered group's items.
  if (open) {
    const step = 360 / list.items.length;
    list.items.forEach((item, index) => {
      svg.append(wedge(R_MID, R_OUT, index * step, (index + 1) * step, item.label, {
        mark: item.mark,
        multi: true,
        cls: item.disabled ? 'off' : '',
        onClick: act(item.payload),
      }));
    });
  }

  // Inner ring: chat, panel, the four groups, quit.
  const inner = [
    { label: '聊天', onClick: act({ type: 'chat' }) },
    { label: '控制面板', onClick: act({ type: 'panel' }) },
  ];
  const menuGroups = groups();
  for (const item of menuGroups) {
    const key = item.key;
    inner.push({
      label: item.label,
      disabled: item.disabled,
      active: openGroup === key,
      // Hovering an inner wedge opens its sub-ring. Clicking also toggles it, so
      // it can be pinned open without holding the pointer there; it still
      // collapses once the pointer leaves the outer ring.
      onHover: () => { if (openGroup !== key) { openGroup = key; render(); } },
      onClick: () => { openGroup = openGroup === key ? null : key; render(); },
    });
  }
  inner.push({ label: '退出', cls: 'danger', onClick: act({ type: 'quit' }) });

  const step = 360 / inner.length;
  inner.forEach((item, index) => {
    svg.append(wedge(R_IN, R_MID, index * step, (index + 1) * step, item.label, item));
  });

  // Centre hub doubles as the drag handle.
  const hub = element('g', { id: 'hub' });
  hub.append(element('circle', { class: 'face', cx: C, cy: C, r: R_IN - 6 }));
  for (const dx of [-14, 0, 14]) {
    hub.append(element('circle', { class: 'dot', cx: C + dx, cy: C + 18, r: 2.2 }));
  }
  const title = element('text', { x: C, y: C - 4, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
  title.textContent = 'Mika';
  hub.append(title);
  svg.append(hub);

  if (!sizeSent) {
    sizeSent = true;
    api.size({ width: SIZE, height: SIZE });
  }
}

// The sub-ring only exists while the pointer is inside the inner ring. Track
// distance from the centre rather than relying on pointerleave, because the
// outer wedges are separate elements: without this the outer ring would stay
// open after the pointer moved onto it or out of the disc entirely.
// The sub-ring stays open while the pointer is anywhere inside the disc (inner
// ring, outer ring or hub) and collapses once it leaves the OUTER ring. Distance
// from the centre is used rather than pointerleave, because the rings are
// separate elements: moving onto an outer wedge must not close it.
function collapseIfOutsideDisc(event) {
  if (!openGroup) return;
  const rect = svg.getBoundingClientRect();
  const dx = event.clientX - (rect.left + rect.width / 2);
  const dy = event.clientY - (rect.top + rect.height / 2);
  // Small tolerance so the outer edge does not flicker.
  if (Math.hypot(dx, dy) > R_OUT + 4) {
    openGroup = null;
    render();
  }
}
svg.addEventListener('pointermove', collapseIfOutsideDisc);
svg.addEventListener('pointerleave', () => {
  if (!openGroup) return;
  openGroup = null;
  render();
});

// Dragging is handled by the main process from the absolute cursor position
// (same mechanism as the pet). -webkit-app-region:drag was not reliable on this
// transparent, always-on-top window.
let grabId = null;
svg.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('#hub') === null) return;
  grabId = event.pointerId;
  try { svg.setPointerCapture(grabId); } catch {}
  api.dragStart();
  event.preventDefault();
});
svg.addEventListener('pointermove', event => {
  if (event.pointerId !== grabId) return;
  api.dragMove();
});
const releaseDrag = event => {
  if (event.pointerId !== grabId) return;
  try { svg.releasePointerCapture(grabId); } catch {}
  grabId = null;
  api.dragEnd();
};
svg.addEventListener('pointerup', releaseDrag);
svg.addEventListener('pointercancel', releaseDrag);

api.onState(next => {
  if (next.open !== token) {
    token = next.open;
    openGroup = null;
  }
  state = next;
  render();
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') api.close();
});
