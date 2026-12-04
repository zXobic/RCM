// transfer-preload.js – Brücke für das Transfer-Fenster (SFTP)
// Bewusst klein: Das Fenster bekommt nur die Funktionen, die es braucht.
// Eine sessionId wird NICHT mitgeschickt – main.js erkennt am Absender,
// zu welcher SSH-Verbindung dieses Fenster gehört.
"use strict";
const { contextBridge, ipcRenderer } = require("electron");

// Hilfsfunktion: auf ein Ereignis aus main.js hören, gibt eine Abmelde-Funktion zurück
function listen(channel, cb) {
  if (typeof cb !== "function") return () => {};
  const fn = (_e, data) => { try { cb(data); } catch {} };
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
}

contextBridge.exposeInMainWorld("transfer", Object.freeze({
  init:       ()    => ipcRenderer.invoke("transfer:init"),
  localList:  (dir) => ipcRenderer.invoke("transfer:localList",  { dir: String(dir ?? "") }),
  remoteList: (dir) => ipcRenderer.invoke("transfer:remoteList", { dir: String(dir ?? "") }),

  // Übertragen: direction "up" (lokal → Server) oder "down" (Server → lokal)
  start: ({ direction, names, srcDir, dstDir }) => ipcRenderer.invoke("transfer:start", {
    direction: String(direction || ""),
    names: Array.isArray(names) ? names.map(String) : [],
    srcDir: String(srcDir || ""),
    dstDir: String(dstDir || ""),
  }),
  cancel: () => ipcRenderer.invoke("transfer:cancel"),
  onProgress: (cb) => listen("transfer:progress", cb),
  onDone:     (cb) => listen("transfer:done", cb),

  onDisconnected: (cb) => {
    if (typeof cb !== "function") return () => {};
    const fn = () => { try { cb(); } catch {} };
    ipcRenderer.on("transfer:disconnected", fn);
    return () => ipcRenderer.removeListener("transfer:disconnected", fn);
  },
}));