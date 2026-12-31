export type PillStatus = 'idle' | 'listening' | 'transcribing' | 'done' | 'error'

export interface ModelPack {
  id: string
  filename: string
  name: string
  languages: string[]
  sizeBytes: number
  recommended?: boolean
  downloadUrl: string
}

export interface DictionaryEntry {
  id: string
  wrong: string
  right: string
}

export interface SnippetEntry {
  id: string
  trigger: string
  expansion: string
}

export interface TranscriptItem {
  id: string
  text: string
  rawText: string
  modelId: string
  durationMs: number
  createdAt: number
}

export interface VaaniSettings {
  hotkey: string
  activeModelId: string
  autoPaste: boolean
  removeFillers: boolean
  smartCleanup: boolean
  romanizeHindi: boolean
  restoreClipboard: boolean
  liveStream: boolean
  launchAtLogin: boolean
  onboardingCompleted: boolean
  geminiApiKey: string
  useGeminiCleanup: boolean
  autoDetectMeetings: boolean
}

export interface PermissionStatus {
  microphone: 'granted' | 'denied' | 'not-determined' | 'unknown'
  accessibility: boolean
  sidecarReady: boolean
}

export interface PillStatePayload {
  status: PillStatus
  message?: string
  level?: number
  previewText?: string
}

export interface ModelDownloadProgress {
  modelId: string
  receivedBytes: number
  totalBytes: number
  percent: number
}

export interface AppSnapshot {
  settings: VaaniSettings
  models: Array<ModelPack & { installed: boolean; localPath?: string }>
  history: TranscriptItem[]
  dictionary: DictionaryEntry[]
  snippets: SnippetEntry[]
  permissions: PermissionStatus
  modelsDir: string
}

export interface TranscriptSegment {
  speaker: 'You' | 'Others'
  text: string
  timestampSec?: number
}

export interface MeetingNote {
  id: string
  title: string
  folder: string
  overview: string
  actionItems: string[]
  segments: TranscriptSegment[]
  durationMs: number
  createdAt: number
  updatedAt: number
}

export interface VaaniAPI {
  getSnapshot: () => Promise<AppSnapshot>
  updateSettings: (patch: Partial<VaaniSettings>) => Promise<VaaniSettings>
  downloadModel: (modelId: string) => Promise<{ ok: boolean; error?: string }>
  deleteModel: (modelId: string) => Promise<{ ok: boolean }>
  addDictionaryEntry: (wrong: string, right: string) => Promise<DictionaryEntry[]>
  removeDictionaryEntry: (id: string) => Promise<DictionaryEntry[]>
  addSnippet: (trigger: string, expansion: string) => Promise<SnippetEntry[]>
  removeSnippet: (id: string) => Promise<SnippetEntry[]>
  clearHistory: () => Promise<void>
  deleteHistoryItem: (id: string) => Promise<void>
  copyText: (text: string) => Promise<void>
  openPermissionSettings: (pane: 'microphone' | 'accessibility') => Promise<void>
  requestMicrophone: () => Promise<boolean>
  triggerDictation: () => Promise<void>
  cancelDictation: () => Promise<void>
  sendAudioLevel: (level: number) => void
  streamStart: () => Promise<{ ok: boolean; error?: string }>
  streamChunk: (pcm16: ArrayBuffer) => void
  streamStop: (durationMs: number) => Promise<{ ok: boolean; text?: string; error?: string }>
  submitAudioPcm: (pcm: ArrayBuffer, durationMs: number) => Promise<{ ok: boolean; text?: string; error?: string; pasted?: boolean; reason?: string }>
  listNotes: (query?: string, folder?: string) => Promise<{ notes: MeetingNote[]; folders: string[] }>
  updateNote: (
    id: string,
    patch: Partial<Pick<MeetingNote, 'title' | 'folder' | 'overview' | 'actionItems'>>
  ) => Promise<MeetingNote | null>
  deleteNote: (id: string) => Promise<boolean>
  summarizeNote: (id: string) => Promise<{ ok: boolean; note?: MeetingNote; usedOllama?: boolean; error?: string }>
  notetakerStart: (folder?: string) => Promise<{ ok: boolean; meetingId?: string; systemAudio: boolean; warning?: string }>
  notetakerChunk: (pcm16: ArrayBuffer) => void
  notetakerStop: (
    micPcm: ArrayBuffer,
    durationMs: number,
    folder?: string
  ) => Promise<{ ok: boolean; note?: MeetingNote; error?: string }>
  testGeminiKey: (apiKey: string) => Promise<{ ok: boolean; error?: string }>
  openExternal: (url: string) => Promise<void>
  onMeetingDetected: (cb: (ev: { appName: string; detectedAt: number }) => void) => () => void
  onNotetakerLiveSegment: (cb: (seg: TranscriptSegment) => void) => () => void
  onPillState: (cb: (state: PillStatePayload) => void) => () => void
  onDownloadProgress: (cb: (progress: ModelDownloadProgress) => void) => () => void
  onSnapshotChanged: (cb: () => void) => () => void
  onToggleRecording: (cb: (shouldRecord: boolean) => void) => () => void
}
