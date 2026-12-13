const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('curtain', {
  command: (name) => ipcRenderer.send('curtain:command', name),
  listen(callback) {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('curtain:event', listener);
    return () => ipcRenderer.removeListener('curtain:event', listener);
  },
});
