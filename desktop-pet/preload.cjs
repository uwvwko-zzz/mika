const { ipcRenderer, contextBridge } = require('electron');
contextBridge.exposeInMainWorld('mikaDrag', {
  move(dx, dy, phase) { ipcRenderer.send('mika:drag', dx, dy, phase); },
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
  style.transformOrigin = 'top left';
  style.width = preview ? preview.width + 'px' : '';
  style.height = preview ? preview.height + 'px' : '';
  style.transform = preview
    ? 'translate(' + preview.x + 'px,' + preview.y + 'px) scale(' + preview.scale + ')'
    : '';
});
