const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dd', {
  saveMarkdown: (payload) => ipcRenderer.invoke('save-markdown', payload),
  onExportMd: (cb) => ipcRenderer.on('menu:export-md', cb),
});
