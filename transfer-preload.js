// transfer-preload.js – Brücke für das Transfer-Fenster (SFTP)
// Bewusst klein: Das Fenster bekommt nur die Funktionen, die es braucht.
// Eine sessionId wird NICHT mitgeschickt – main.js erkennt am Absender,
// zu welcher SSH-Verbindung dieses Fenster gehört.
"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("transfer", Object.freeze({
  init:       ()    => ipcRenderer.invoke("transfer:init"),
  localList:  (dir) => ipcRenderer.invoke("transfer:localList",  { dir: String(dir ?? "") }),
  remoteList: (dir) => ipcRenderer.invoke("transfer:remoteList", { dir: String(dir ?? "") }),
  onDisconnected: (cb) => {
    if (typeof cb !== "function") return () => {};
    const fn = () => { try { cb(); } catch {} };
    ipcRenderer.on("transfer:disconnected", fn);
    return () => ipcRenderer.removeListener("transfer:disconnected", fn);
  },
}));