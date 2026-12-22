const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("mailing", {
  loadConfig: () => ipcRenderer.invoke("config:load"),
  saveConfig: (config) => ipcRenderer.invoke("config:save", config),
  importCsv: () => ipcRenderer.invoke("csv:import"),
  sendTest: (request) => ipcRenderer.invoke("mail:test", request),
  sendOne: (request) => ipcRenderer.invoke("mail:send", request),
  loadHistory: () => ipcRenderer.invoke("history:load"),
  exportHistory: () => ipcRenderer.invoke("history:export"),
  pickHtml: () => ipcRenderer.invoke("html:pick"),
  listTemplates: () => ipcRenderer.invoke("templates:list"),
  loadTemplate: (fileName) => ipcRenderer.invoke("templates:load", fileName),
  pathForFile: (file) => webUtils.getPathForFile(file)
});
