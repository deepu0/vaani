import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type {
  DictionaryEntry,
  SnippetEntry,
  TranscriptItem,
  VaaniSettings
} from '@shared/types'

interface PersistedData {
  settings: VaaniSettings
  history: TranscriptItem[]
  dictionary: DictionaryEntry[]
  snippets: SnippetEntry[]
}

const DEFAULT_SETTINGS: VaaniSettings = {
  hotkey: 'Alt+Space',
  activeModelId: 'hi-mr-ur',
  autoPaste: true,
  removeFillers: true,
  smartCleanup: true,
  romanizeHindi: true,
  restoreClipboard: true,
  liveStream: true,
  launchAtLogin: false,
  onboardingCompleted: false,
  geminiApiKey: '',
  useGeminiCleanup: false,
  autoDetectMeetings: true
}

const DEFAULT_DATA: PersistedData = {
  settings: DEFAULT_SETTINGS,
  history: [],
  dictionary: [
    { id: 'd-vaani', wrong: 'vani', right: 'Vaani' },
    { id: 'd-tinyasr', wrong: 'tiny asr', right: 'TinyASR' }
  ],
  snippets: []
}

export class LocalStore {
  private filePath: string
  private data: PersistedData

  constructor() {
    const dir = app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    this.filePath = join(dir, 'vaani-store.json')
    this.data = this.load()
  }

  private load(): PersistedData {
    if (!existsSync(this.filePath)) return structuredClone(DEFAULT_DATA)
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<PersistedData>
      return {
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
        history: Array.isArray(parsed.history) ? parsed.history : [],
        dictionary: Array.isArray(parsed.dictionary) ? parsed.dictionary : DEFAULT_DATA.dictionary,
        snippets: Array.isArray(parsed.snippets) ? parsed.snippets : []
      }
    } catch {
      return structuredClone(DEFAULT_DATA)
    }
  }

  private save(): void {
    writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf8')
  }

  getSettings(): VaaniSettings {
    return { ...this.data.settings }
  }

  updateSettings(patch: Partial<VaaniSettings>): VaaniSettings {
    this.data.settings = { ...this.data.settings, ...patch }
    this.save()
    return this.getSettings()
  }

  getHistory(): TranscriptItem[] {
    return [...this.data.history]
  }

  addHistoryItem(item: TranscriptItem): TranscriptItem[] {
    this.data.history.unshift(item)
    this.data.history = this.data.history.slice(0, 200)
    this.save()
    return this.getHistory()
  }

  clearHistory(): void {
    this.data.history = []
    this.save()
  }

  deleteHistoryItem(id: string): void {
    this.data.history = this.data.history.filter((h) => h.id !== id)
    this.save()
  }

  getDictionary(): DictionaryEntry[] {
    return [...this.data.dictionary]
  }

  addDictionaryEntry(wrong: string, right: string): DictionaryEntry[] {
    const entry: DictionaryEntry = {
      id: `d-${Date.now()}`,
      wrong: wrong.trim(),
      right: right.trim()
    }
    this.data.dictionary.push(entry)
    this.save()
    return this.getDictionary()
  }

  removeDictionaryEntry(id: string): DictionaryEntry[] {
    this.data.dictionary = this.data.dictionary.filter((e) => e.id !== id)
    this.save()
    return this.getDictionary()
  }

  getSnippets(): SnippetEntry[] {
    return [...this.data.snippets]
  }

  addSnippet(trigger: string, expansion: string): SnippetEntry[] {
    const entry: SnippetEntry = {
      id: `s-${Date.now()}`,
      trigger: trigger.trim(),
      expansion: expansion.trim()
    }
    this.data.snippets.push(entry)
    this.save()
    return this.getSnippets()
  }

  removeSnippet(id: string): SnippetEntry[] {
    this.data.snippets = this.data.snippets.filter((e) => e.id !== id)
    this.save()
    return this.getSnippets()
  }
}
