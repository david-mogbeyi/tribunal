import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { DebateEvent, TribunalApi } from '../shared/types'

const api: TribunalApi = {
  getState: () => ipcRenderer.invoke('getState'),
  saveSettings: (settings) => ipcRenderer.invoke('saveSettings', settings),
  saveKey: (key) => ipcRenderer.invoke('saveKey', key),
  removeKey: () => ipcRenderer.invoke('removeKey'),
  openKeyPage: () => ipcRenderer.invoke('openKeyPage'),
  startDebate: (input) => ipcRenderer.invoke('startDebate', input),
  getDebate: (id) => ipcRenderer.invoke('getDebate', id),
  addNote: (id, text) => ipcRenderer.invoke('addNote', id, text),
  stopDebate: (id) => ipcRenderer.invoke('stopDebate', id),
  resumeDebate: (id) => ipcRenderer.invoke('resumeDebate', id),
  deleteDebate: (id) => ipcRenderer.invoke('deleteDebate', id),
  onDebateEvent(listener) {
    const forward = (_event: IpcRendererEvent, payload: DebateEvent) => listener(payload)
    ipcRenderer.on('debate-event', forward)
    return () => ipcRenderer.off('debate-event', forward)
  }
}

contextBridge.exposeInMainWorld('tribunal', api)
