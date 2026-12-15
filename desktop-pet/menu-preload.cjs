const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mikaMenu', {
  action: payload => ipcRenderer.send('mika-menu:action', payload),
  close: () => ipcRenderer.send('mika-menu:close'),
  size: size => ipcRenderer.send('mika-menu:ready', size),
  dragStart: () => ipcRenderer.send('mika-menu:drag', 'start'),
  dragMove: () => ipcRenderer.send('mika-menu:drag', 'move'),
  dragEnd: () => ipcRenderer.send('mika-menu:drag', 'end'),
  onState: listener => { ipcRenderer.on('mika-menu:state', (_, state) => listener(state)); },
});
