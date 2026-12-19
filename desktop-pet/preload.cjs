const { ipcRenderer, contextBridge } = require('electron');
contextBridge.exposeInMainWorld('mikaDrag', {
  move(dx, dy, phase) { ipcRenderer.send('mika:drag', dx, dy, phase); },
});
contextBridge.exposeInMainWorld('mikaHit', over => ipcRenderer.send('mika:hit', !!over));
ipcRenderer.on('mika:santaHat', (_, enabled) => {
  document.body.dataset.santaHat = String(enabled);
  document.dispatchEvent(new Event('mika-santa-hat'));
});
ipcRenderer.on('mika:shoes', (_, enabled) => {
  document.body.dataset.shoes = String(enabled);
  document.dispatchEvent(new Event('mika-shoes'));
});
ipcRenderer.on('mika:neckBow', (_, enabled) => {
  document.body.dataset.neckBow = String(enabled);
  document.dispatchEvent(new Event('mika-neckBow'));
});
ipcRenderer.on('mika:stockings', (_, enabled) => {
  document.body.dataset.stockings = String(enabled);
  document.dispatchEvent(new Event('mika-stockings'));
});
ipcRenderer.on('mika:eco', (_, enabled) => {
  document.body.dataset.eco = String(enabled);
});
ipcRenderer.on('mika:active', () => document.dispatchEvent(new Event('mika-active')));
ipcRenderer.on('mika:mood', (_, mood) => {
  document.dispatchEvent(new CustomEvent('mika-mood', { detail: mood }));
});
document.addEventListener('mika-interaction', event => ipcRenderer.send('mika:interaction', event.detail));
ipcRenderer.on('mika:reply', (_, reply) => {
  document.dispatchEvent(new CustomEvent('mika-reply', { detail: reply }));
});

ipcRenderer.on('mika:action', (_, id) => document.getElementById(id)?.click());
ipcRenderer.on('mika:expression', (_, index) => {
  const picker = document.getElementById('expression');
  if (!picker || picker.disabled || !Number.isInteger(index) || !picker.options[index]) return;
  picker.selectedIndex = index;
  picker.dispatchEvent(new Event('change', { bubbles: true }));
});

ipcRenderer.on('mika:drag-motion', (_, delta, moving) => {
  document.dispatchEvent(new CustomEvent('mika-drag-motion', { detail: { delta, moving } }));
});

ipcRenderer.on('mika:cursor', (_, point) => {
  const stage = document.getElementById('stage');
  if (!stage) return;
  stage.dispatchEvent(point
    ? new PointerEvent('pointermove', { clientX: point.x, clientY: point.y })
    : new PointerEvent('pointerleave'));
});

ipcRenderer.on('mika:tap', (_, x, y) => {
  document.dispatchEvent(new CustomEvent('mika-tap', { detail: { x, y } }));
});

ipcRenderer.on('mika:preview', (_, preview) => {
  const stage = document.getElementById('stage');
  if (!stage) return;
  const style = stage.style;
  if (!preview) {
    style.width = '';
    style.height = '';
    style.transform = '';
    style.transformOrigin = '';
    return;
  }
  // Scale from the stage's bottom-centre. The window's top-left is pinned,
  // so the character's bottom-centre stays at the exact same screen spot
  // while growing/shrinking — no translate needed, hence no cross-process
  // timing gap and no jump.
  style.width = preview.width + 'px';
  style.height = preview.height + 'px';
  style.transformOrigin = '50% 100%';
  style.transform = 'scale(' + preview.scale + ')';
});
