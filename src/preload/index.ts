import { contextBridge, ipcRenderer } from 'electron'
import type {
  ModelDownloadProgress,
  PillStatePayload,
  VaaniAPI,
  VaaniSettings
} from '@shared/types'

const api: VaaniAPI = {
  getSnapshot: () => ipcRenderer.invoke('vaani:get-snapshot'),
  updateSettings: (patch: Partial<VaaniSettings>) =>
    ipcRenderer.invoke('vaani:update-settings', patch),
  downloadModel: (modelId: string) => ipcRenderer.invoke('vaani:download-model', modelId),
  deleteModel: (modelId: string) => ipcRenderer.invoke('vaani:delete-model', modelId),
  addDictionaryEntry: (wrong: string, right: string) =>
    ipcRenderer.invoke('vaani:add-dict', wrong, right),
  removeDictionaryEntry: (id: string) => ipcRenderer.invoke('vaani:remove-dict', id),
  addSnippet: (trigger: string, expansion: string) =>
    ipcRenderer.invoke('vaani:add-snippet', trigger, expansion),
  removeSnippet: (id: string) => ipcRenderer.invoke('vaani:remove-snippet', id),
  clearHistory: () => ipcRenderer.invoke('vaani:clear-history'),
  deleteHistoryItem: (id: string) => ipcRenderer.invoke('vaani:delete-history-item', id),
  copyText: (text: string) => ipcRenderer.invoke('vaani:copy-text', text),
  openPermissionSettings: (pane) => ipcRenderer.invoke('vaani:open-permission', pane),
  requestMicrophone: () => ipcRenderer.invoke('vaani:request-mic'),
  triggerDictation: () => ipcRenderer.invoke('vaani:trigger-dictation'),
  cancelDictation: () => ipcRenderer.invoke('vaani:cancel-dictation'),
  sendAudioLevel: (level: number) => ipcRenderer.send('vaani:audio-level', level),
  streamStart: () => ipcRenderer.invoke('vaani:stream-start'),
  streamChunk: (pcm16: ArrayBuffer) => ipcRenderer.send('vaani:stream-chunk', pcm16),
  streamStop: (durationMs: number) => ipcRenderer.invoke('vaani:stream-stop', durationMs),
  submitAudioPcm: (pcm: ArrayBuffer, durationMs: number) =>
    ipcRenderer.invoke('vaani:submit-audio', pcm, durationMs),
  listNotes: (query?: string, folder?: string) =>
    ipcRenderer.invoke('vaani:notes-list', query, folder),
  updateNote: (id, patch) => ipcRenderer.invoke('vaani:notes-update', id, patch),
  deleteNote: (id: string) => ipcRenderer.invoke('vaani:notes-delete', id),
  summarizeNote: (id: string) => ipcRenderer.invoke('vaani:notes-summarize', id),
  notetakerStart: (folder?: string) => ipcRenderer.invoke('vaani:notetaker-start', folder),
  notetakerChunk: (pcm16: ArrayBuffer) => ipcRenderer.send('vaani:notetaker-chunk', pcm16),
  notetakerStop: (micPcm: ArrayBuffer, durationMs: number, folder?: string) =>
    ipcRenderer.invoke('vaani:notetaker-stop', micPcm, durationMs, folder),
  testGeminiKey: (apiKey: string) => ipcRenderer.invoke('vaani:gemini-test', apiKey),
  openExternal: (url: string) => ipcRenderer.invoke('vaani:open-external', url),
  onMeetingDetected: (cb) => {
    const handler = (_e: unknown, ev: { appName: string; detectedAt: number }) => cb(ev)
    ipcRenderer.on('vaani:meeting-detected', handler)
    return () => ipcRenderer.removeListener('vaani:meeting-detected', handler)
  },
  onNotetakerLiveSegment: (cb) => {
    const handler = (_e: unknown, seg: { speaker: 'You' | 'Others'; text: string; timestampSec?: number }) => cb(seg)
    ipcRenderer.on('vaani:notetaker-live-seg', handler)
    return () => ipcRenderer.removeListener('vaani:notetaker-live-seg', handler)
  },
  onPillState: (cb) => {
    const handler = (_e: unknown, state: PillStatePayload) => cb(state)
    ipcRenderer.on('vaani:pill-state', handler)
    return () => ipcRenderer.removeListener('vaani:pill-state', handler)
  },
  onDownloadProgress: (cb) => {
    const handler = (_e: unknown, progress: ModelDownloadProgress) => cb(progress)
    ipcRenderer.on('vaani:download-progress', handler)
    return () => ipcRenderer.removeListener('vaani:download-progress', handler)
  },
  onSnapshotChanged: (cb) => {
    const handler = () => cb()
    ipcRenderer.on('vaani:snapshot-changed', handler)
    return () => ipcRenderer.removeListener('vaani:snapshot-changed', handler)
  },
  onToggleRecording: (cb) => {
    const handler = (_e: unknown, shouldRecord: boolean) => cb(shouldRecord)
    ipcRenderer.on('vaani:toggle-recording', handler)
    return () => ipcRenderer.removeListener('vaani:toggle-recording', handler)
  }
}

contextBridge.exposeInMainWorld('vaani', api)
