// 只暴露几个固定动作给页面上的按钮用，不给页面任何 Node 权限
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('xiaoyuHud', {
  goOnline: () => ipcRenderer.send('hud:go-online'),
  openDiary: () => ipcRenderer.send('hud:open-diary'),
  focusPage: (kind) => ipcRenderer.send('hud:page', String(kind || '')),
  onStatus: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('hud:status', (_e, payload) => { try { cb(payload); } catch {} });
  }
});
