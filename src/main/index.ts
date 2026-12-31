import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  shell,
  systemPreferences,
  Tray
} from 'electron'
import { spawn, type ChildProcess } from 'child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { AsrBridge, type AsrResult, type StreamHandle } from './asr-bridge'
import { polishWithGemini, summarizeWithGemini, testGeminiKey } from './gemini'
import { MeetingDetector } from './meeting-detector'
import { ModelManager } from './model-manager'
import { generateDeterministicSummary, NotetakerStore } from './notetaker-store'
import { cleanTranscript } from './post-processor'
import { LocalStore } from './store'
import { injectText } from './text-injector'
import { createMainWindow, createPillWindow, positionPillOnActiveDisplay } from './windows'
import type {
  MeetingNote,
  ModelDownloadProgress,
  PermissionStatus,
  PillStatePayload,
  TranscriptSegment,
  VaaniSettings
} from '@shared/types'

let mainWindow: BrowserWindow | null = null
let pillWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isRecording = false
let activeStream: StreamHandle | null = null
let streamCommittedParts: string[] = []
let streamRawParts: string[] = []
let streamLivePartial = ''
let sckProc: ChildProcess | null = null
let sckWavPath: string | null = null
let activeMeetingId: string | null = null
let activeMeetingDir: string | null = null
let activeMeetingStream: StreamHandle | null = null
let activeMeetingSegments: TranscriptSegment[] = []

const store = new LocalStore()
const models = new ModelManager()
const asr = new AsrBridge()
const detector = new MeetingDetector()
let notesStore: NotetakerStore | null = null

function getNotesStore(): NotetakerStore {
  if (!notesStore) {
    notesStore = new NotetakerStore(join(app.getPath('userData'), 'notes.db'))
  }
  return notesStore
}

function getSckBinaryPath(): string {
  const packaged = join(process.resourcesPath, 'bin', 'vaani-sck')
  if (existsSync(packaged)) return packaged
  return join(app.getAppPath(), 'resources', 'bin', 'vaani-sck')
}

function sendPillState(state: PillStatePayload): void {
  if (!pillWindow) return
  if (state.status === 'idle') {
    pillWindow.hide()
  } else if (!pillWindow.isVisible()) {
    positionPillOnActiveDisplay(pillWindow)
    pillWindow.showInactive()
  }
  pillWindow.webContents.send('vaani:pill-state', state)
}

function notifySnapshotChanged(): void {
  mainWindow?.webContents.send('vaani:snapshot-changed')
  refreshTrayMenu()
}

function getPermissions(): PermissionStatus {
  const mic =
    process.platform === 'darwin'
      ? (systemPreferences.getMediaAccessStatus('microphone') as PermissionStatus['microphone'])
      : 'unknown'
  const accessibility =
    process.platform === 'darwin'
      ? systemPreferences.isTrustedAccessibilityClient(false)
      : true
  return {
    microphone: mic,
    accessibility,
    sidecarReady: asr.isReady()
  }
}

function registerHotkey(accelerator: string): void {
  globalShortcut.unregisterAll()
  try {
    globalShortcut.register(accelerator, () => {
      toggleDictation()
    })
  } catch {
    globalShortcut.register('Alt+Space', () => {
      toggleDictation()
    })
  }
}

function toggleDictation(): void {
  isRecording = !isRecording
  if (isRecording) {
    try {
      globalShortcut.register('Escape', () => cancelDictation())
    } catch {
      // ignore if Escape already claimed
    }
    sendPillState({ status: 'listening', message: 'Listening…', level: 0 })
  } else {
    globalShortcut.unregister('Escape')
    sendPillState({ status: 'transcribing', message: 'Transcribing…' })
  }
  mainWindow?.webContents.send('vaani:toggle-recording', isRecording)
}

function cancelDictation(): void {
  if (!isRecording) return
  isRecording = false
  activeStream?.kill()
  activeStream = null
  streamCommittedParts = []
  streamRawParts = []
  streamLivePartial = ''
  globalShortcut.unregister('Escape')
  mainWindow?.webContents.send('vaani:toggle-recording', false)
  sendPillState({ status: 'idle' })
}

function refreshTrayMenu(): void {
  if (!tray) return
  const settings = store.getSettings()
  const recent = store.getHistory().slice(0, 5)
  const menu = Menu.buildFromTemplate([
    {
      label: isRecording ? 'Stop Dictation' : `Start Dictation (${settings.hotkey})`,
      click: () => toggleDictation()
    },
    { type: 'separator' },
    {
      label: 'Open Vaani',
      click: () => {
        if (!mainWindow) mainWindow = createMainWindow()
        mainWindow.show()
        mainWindow.focus()
      }
    },
    { type: 'separator' },
    ...(recent.length > 0
      ? recent.map((item) => ({
          label: item.text.length > 42 ? `${item.text.slice(0, 42)}…` : item.text,
          click: () => clipboard.writeText(item.text)
        }))
      : [{ label: 'No recent transcripts', enabled: false }]),
    { type: 'separator' },
    { label: 'Quit Vaani', click: () => app.quit() }
  ])
  tray.setContextMenu(menu)
}

function setupIpc(): void {
  ipcMain.handle('vaani:get-snapshot', () => ({
    settings: store.getSettings(),
    models: models.listModels(),
    history: store.getHistory(),
    dictionary: store.getDictionary(),
    snippets: store.getSnippets(),
    permissions: getPermissions(),
    modelsDir: models.modelsDir
  }))

  ipcMain.handle('vaani:update-settings', (_e, patch: Partial<VaaniSettings>) => {
    const prev = store.getSettings()
    const updated = store.updateSettings(patch)
    if (patch.hotkey && patch.hotkey !== prev.hotkey) {
      registerHotkey(updated.hotkey)
    }
    if (patch.launchAtLogin !== undefined && process.platform === 'darwin') {
      app.setLoginItemSettings({ openAtLogin: updated.launchAtLogin })
    }
    if (patch.autoDetectMeetings !== undefined) {
      if (updated.autoDetectMeetings) {
        detector.start((ev) => mainWindow?.webContents.send('vaani:meeting-detected', ev))
      } else {
        detector.stop()
      }
    }
    notifySnapshotChanged()
    return updated
  })

  ipcMain.handle('vaani:gemini-test', (_e, apiKey: string) => testGeminiKey(apiKey))
  ipcMain.handle('vaani:open-external', (_e, url: string) => {
    if (url.startsWith('https://')) {
      return shell.openExternal(url)
    }
    return Promise.resolve()
  })

  ipcMain.handle('vaani:download-model', async (_e, modelId: string) => {
    const result = await models.downloadModel(modelId, (progress: ModelDownloadProgress) => {
      mainWindow?.webContents.send('vaani:download-progress', progress)
    })
    notifySnapshotChanged()
    return result
  })

  ipcMain.handle('vaani:delete-model', (_e, modelId: string) => {
    const res = models.deleteModel(modelId)
    notifySnapshotChanged()
    return res
  })

  ipcMain.handle('vaani:add-dict', (_e, wrong: string, right: string) => {
    const res = store.addDictionaryEntry(wrong, right)
    notifySnapshotChanged()
    return res
  })

  ipcMain.handle('vaani:remove-dict', (_e, id: string) => {
    const res = store.removeDictionaryEntry(id)
    notifySnapshotChanged()
    return res
  })

  ipcMain.handle('vaani:add-snippet', (_e, trigger: string, expansion: string) => {
    const res = store.addSnippet(trigger, expansion)
    notifySnapshotChanged()
    return res
  })

  ipcMain.handle('vaani:remove-snippet', (_e, id: string) => {
    const res = store.removeSnippet(id)
    notifySnapshotChanged()
    return res
  })

  ipcMain.handle('vaani:clear-history', () => {
    store.clearHistory()
    notifySnapshotChanged()
  })

  ipcMain.handle('vaani:delete-history-item', (_e, id: string) => {
    store.deleteHistoryItem(id)
    notifySnapshotChanged()
  })

  ipcMain.on('vaani:audio-level', (_e, level: number) => {
    if (!isRecording || !pillWindow || !pillWindow.isVisible()) return
    pillWindow.webContents.send('vaani:pill-state', {
      status: 'listening',
      message: 'Listening…',
      level,
      previewText: streamLivePartial || undefined
    })
  })

  ipcMain.handle('vaani:stream-start', () => {
    const settings = store.getSettings()
    if (!settings.liveStream || settings.activeModelId === 'auto') {
      return { ok: false, error: 'batch-mode' }
    }
    const activePack = models
      .listModels()
      .find((m) => m.id === settings.activeModelId && m.installed && m.localPath)
    if (!activePack?.localPath) {
      return { ok: false, error: 'Model pack not downloaded' }
    }

    activeStream?.kill()
    streamCommittedParts = []
    streamRawParts = []
    streamLivePartial = ''

    const handle = asr.startStream(activePack.localPath, activePack.languages[0], {
      onPartial: (text) => {
        const display = settings.romanizeHindi
          ? cleanTranscript(text, {
              removeFillers: false,
              romanizeHindi: true,
              dictionary: [],
              snippets: []
            })
          : text
        streamLivePartial = display
        if (isRecording) {
          sendPillState({
            status: 'listening',
            message: 'Listening…',
            previewText: display || undefined
          })
        }
      },
      onCommit: (rawText) => {
        streamLivePartial = ''
        const cleaned = cleanTranscript(rawText, {
          removeFillers: settings.removeFillers,
          smartCleanup: settings.smartCleanup,
          romanizeHindi: settings.romanizeHindi,
          dictionary: store.getDictionary(),
          snippets: store.getSnippets()
        })
        if (!cleaned) return
        streamRawParts.push(rawText)
        streamCommittedParts.push(cleaned)
        // Paste finalized sentence live right as you finish speaking it!
        void injectText(`${cleaned} `, {
          autoPaste: settings.autoPaste,
          restoreClipboard: settings.restoreClipboard
        })
      },
      onError: (err) => {
        sendPillState({ status: 'error', message: err })
      }
    })

    if (!handle) {
      return { ok: false, error: 'TinyASR engine not ready' }
    }
    activeStream = handle
    return { ok: true }
  })

  ipcMain.on('vaani:stream-chunk', (_e, pcm16: ArrayBuffer) => {
    activeStream?.push(Buffer.from(pcm16))
  })

  ipcMain.handle('vaani:stream-stop', async (_e, durationMs: number) => {
    const handle = activeStream
    activeStream = null
    if (!handle) return { ok: false, error: 'No active stream' }

    sendPillState({ status: 'transcribing', message: 'Finishing…' })
    await handle.finish()

    const fullText = streamCommittedParts.join(' ').trim()
    const fullRaw = streamRawParts.join(' ').trim()
    streamCommittedParts = []
    streamRawParts = []
    streamLivePartial = ''

    if (fullText) {
      store.addHistoryItem({
        id: `t-${Date.now()}`,
        text: fullText,
        rawText: fullRaw,
        modelId: `${store.getSettings().activeModelId}:stream`,
        durationMs,
        createdAt: Date.now()
      })
      notifySnapshotChanged()
      sendPillState({ status: 'done', message: 'Done!' })
      setTimeout(() => sendPillState({ status: 'idle' }), 900)
      return { ok: true, text: fullText }
    }

    sendPillState({ status: 'idle' })
    return { ok: true, text: '' }
  })

  ipcMain.handle('vaani:copy-text', (_e, text: string) => {
    clipboard.writeText(text)
  })

  ipcMain.handle('vaani:open-permission', (_e, pane: 'microphone' | 'accessibility') => {
    if (process.platform !== 'darwin') return
    if (pane === 'microphone') {
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone')
    } else {
      shell.openExternal(
        'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
      )
    }
  })

  ipcMain.handle('vaani:request-mic', async () => {
    if (process.platform !== 'darwin') return true
    const granted = await systemPreferences.askForMediaAccess('microphone')
    notifySnapshotChanged()
    return granted
  })

  ipcMain.handle('vaani:trigger-dictation', () => toggleDictation())
  ipcMain.handle('vaani:cancel-dictation', () => cancelDictation())

  // --- Botless Notetaker (SQLite + FTS5 + ScreenCaptureKit) ---
  ipcMain.handle('vaani:notes-list', (_e, query?: string, folder?: string) => {
    const ns = getNotesStore()
    return {
      notes: ns.listNotes(query, folder),
      folders: ns.listFolders()
    }
  })

  ipcMain.handle(
    'vaani:notes-update',
    (
      _e,
      id: string,
      patch: Partial<Pick<MeetingNote, 'title' | 'folder' | 'overview' | 'actionItems'>>
    ) => getNotesStore().updateNote(id, patch)
  )

  ipcMain.handle('vaani:notes-delete', (_e, id: string) => getNotesStore().deleteNote(id))

  ipcMain.handle('vaani:notes-summarize', async (_e, id: string) => {
    const ns = getNotesStore()
    const note = ns.getNote(id)
    if (!note) return { ok: false, error: 'Note not found' }

    const transcript = note.segments.map((s) => `${s.speaker}: ${s.text}`).join('\n')
    const settings = store.getSettings()

    // 1. Try user's BYOK Gemini API key first (free generous tier, recommended)
    if (settings.geminiApiKey.trim()) {
      const gem = await summarizeWithGemini(settings.geminiApiKey, note.segments)
      if (gem) {
        const updated = ns.updateNote(id, {
          title: gem.title,
          overview: gem.overview,
          actionItems: gem.actionItems
        })
        return { ok: true, note: updated ?? note, usedOllama: false }
      }
    }

    // 2. Try optional local Ollama (on-demand, zero RAM when idle)
    try {
      const prompt = `Summarize this meeting transcript concisely. Return strict JSON with keys: "title" (max 7 words), "overview" (2-3 sentences), "actionItems" (array of strings, max 5).\n\nTranscript:\n${transcript}`
      const res = await fetch('http://127.0.0.1:11434/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'llama3.2:3b', prompt, stream: false, format: 'json' }),
        signal: AbortSignal.timeout(15000)
      })
      if (res.ok) {
        const data = (await res.json()) as { response?: string }
        if (data.response) {
          const parsed = JSON.parse(data.response) as {
            title?: string
            overview?: string
            actionItems?: string[]
          }
          const updated = ns.updateNote(id, {
            title: parsed.title,
            overview: parsed.overview,
            actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : []
          })
          return { ok: true, note: updated ?? note, usedOllama: true }
        }
      }
    } catch {
      // Fallback to instant deterministic offline summary
    }

    const fallback = generateDeterministicSummary(note.segments)
    const updated = ns.updateNote(id, {
      title: fallback.title,
      overview: fallback.overview,
      actionItems: fallback.actionItems
    })
    return { ok: true, note: updated ?? note, usedOllama: false }
  })

  ipcMain.handle('vaani:notetaker-start', async (_e, folder?: string) => {
    const meetingId = `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const meetingDir = join(app.getPath('userData'), 'meetings', meetingId)
    mkdirSync(meetingDir, { recursive: true })
    activeMeetingId = meetingId
    activeMeetingDir = meetingDir
    activeMeetingSegments = []

    // Start live mic streaming into vaani-asr so segments appear during the call
    const settings = store.getSettings()
    const installedPacks = models.listModels().filter((m) => m.installed && m.localPath)
    const activePack =
      installedPacks.find((m) => m.id === settings.activeModelId) ?? installedPacks[0]
    if (activePack?.localPath) {
      activeMeetingStream?.kill()
      activeMeetingStream = asr.startStream(activePack.localPath, activePack.languages[0], {
        onPartial: () => {
          // live preview optional in Notetaker
        },
        onCommit: (rawText) => {
          const cleaned = cleanTranscript(rawText, {
            removeFillers: settings.removeFillers,
            smartCleanup: settings.smartCleanup,
            romanizeHindi: settings.romanizeHindi,
            dictionary: store.getDictionary(),
            snippets: store.getSnippets()
          })
          if (!cleaned) return
          const seg: TranscriptSegment = { speaker: 'You', text: cleaned, timestampSec: 0 }
          activeMeetingSegments.push(seg)
          mainWindow?.webContents.send('vaani:notetaker-live-seg', seg)
        },
        onError: () => {
          // fall back to mic.pcm transcription on stop
        }
      })
    }

    if (process.platform !== 'darwin') {
      return {
        ok: true,
        meetingId,
        systemAudio: false,
        warning: 'System audio capture is macOS-only; recording mic only.'
      }
    }
    const sckBin = getSckBinaryPath()
    if (!existsSync(sckBin)) {
      return {
        ok: true,
        meetingId,
        systemAudio: false,
        warning: 'ScreenCaptureKit helper not built; recording mic only.'
      }
    }
    if (sckProc) {
      try { sckProc.kill('SIGTERM') } catch { /* ignore */ }
      sckProc = null
    }
    const wavPath = join(meetingDir, 'system.wav')
    sckWavPath = wavPath
    try {
      const child = spawn(sckBin, ['--out', wavPath])
      sckProc = child
      const ready = await new Promise<boolean>((resolve) => {
        let settled = false
        const finish = (ok: boolean) => {
          if (!settled) { settled = true; resolve(ok) }
        }
        child.stdout.on('data', (chunk: Buffer) => {
          const text = chunk.toString('utf8')
          if (text.includes('"ready"')) finish(true)
          else if (text.includes('"error"')) finish(false)
        })
        child.on('error', () => finish(false))
        child.on('exit', () => finish(false))
        setTimeout(() => finish(false), 2500)
      })
      if (!ready) {
        sckProc = null
        return {
          ok: true,
          meetingId,
          systemAudio: false,
          warning: 'Enable Screen Recording permission for system audio (Others). Recording your mic (You) only.'
        }
      }
      return { ok: true, meetingId, systemAudio: true }
    } catch {
      sckProc = null
      return { ok: true, meetingId, systemAudio: false, warning: 'Could not start system audio; recording mic only.' }
    }
  })

  ipcMain.on('vaani:notetaker-chunk', (_e, pcm16: ArrayBuffer) => {
    const buf = Buffer.from(pcm16)
    // Crash-safe disk backup: append raw 16 kHz Int16 PCM continuously
    if (activeMeetingDir) {
      try {
        appendFileSync(join(activeMeetingDir, 'mic.pcm'), buf)
      } catch {
        // ignore transient write failure
      }
    }
    activeMeetingStream?.push(buf)
  })

  ipcMain.handle(
    'vaani:notetaker-stop',
    async (_e, micPcm: ArrayBuffer, durationMs: number, folder?: string) => {
      // Stop live mic stream cleanly
      if (activeMeetingStream) {
        const stream = activeMeetingStream
        activeMeetingStream = null
        await stream.finish()
      }

      // Stop ScreenCaptureKit system audio cleanly if running
      let sysWav: string | null = null
      if (sckProc && sckWavPath) {
        const proc = sckProc
        sysWav = sckWavPath
        sckProc = null
        sckWavPath = null
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            try { proc.kill('SIGKILL') } catch { /* ignore */ }
            resolve()
          }, 3000)
          proc.once('exit', () => {
            clearTimeout(timer)
            resolve()
          })
          try { proc.kill('SIGTERM') } catch { clearTimeout(timer); resolve() }
        })
      }

      const settings = store.getSettings()
      const installedPacks = models.listModels().filter((m) => m.installed && m.localPath)
      const activePack =
        installedPacks.find((m) => m.id === settings.activeModelId) ?? installedPacks[0]
      if (!activePack?.localPath) {
        return { ok: false, error: 'Download a TinyASR language pack in Models first.' }
      }

      const cleanOpts = {
        removeFillers: settings.removeFillers,
        smartCleanup: settings.smartCleanup,
        romanizeHindi: settings.romanizeHindi,
        dictionary: store.getDictionary(),
        snippets: store.getSnippets()
      }

      const segments: TranscriptSegment[] = [...activeMeetingSegments]
      activeMeetingSegments = []
      activeMeetingId = null
      activeMeetingDir = null

      // Fallback: if live stream captured no segments, transcribe buffered mic PCM
      if (segments.length === 0) {
        const micRes = await asr.transcribePcm(
          Buffer.from(micPcm),
          activePack.localPath,
          16000,
          activePack.languages[0]
        )
        if (micRes.ok && micRes.text?.trim()) {
          const cleaned = cleanTranscript(micRes.text, cleanOpts)
          if (cleaned) segments.push({ speaker: 'You', text: cleaned, timestampSec: 0 })
        }
      }

      // Transcribe System Audio ("Others") if recorded
      if (sysWav && existsSync(sysWav)) {
        try {
          const raw = readFileSync(sysWav)
          if (raw.length > 44) {
            const pcmOnly = raw.subarray(44)
            const sysRes = await asr.transcribePcm(
              pcmOnly,
              activePack.localPath,
              16000,
              activePack.languages[0]
            )
            if (sysRes.ok && sysRes.text?.trim()) {
              const cleaned = cleanTranscript(sysRes.text, cleanOpts)
              if (cleaned) segments.push({ speaker: 'Others', text: cleaned, timestampSec: 0 })
            }
          }
        } catch {
          // keep mic segments even if system track fails
        }
      }

      // Auto-summarize with Gemini if user configured a key; otherwise offline deterministic
      const gem = settings.geminiApiKey.trim()
        ? await summarizeWithGemini(settings.geminiApiKey, segments)
        : null

      const note = getNotesStore().createNote({
        title: gem?.title,
        overview: gem?.overview,
        actionItems: gem?.actionItems,
        folder: folder || 'General',
        segments,
        durationMs
      })
      return { ok: true, note }
    }
  )

  ipcMain.handle('vaani:submit-audio', async (_e, pcm: ArrayBuffer, durationMs: number) => {
    const settings = store.getSettings()
    const installedPacks = models
      .listModels()
      .filter((m) => m.installed && m.localPath)

    if (installedPacks.length === 0) {
      sendPillState({ status: 'error', message: 'Download a model pack first' })
      setTimeout(() => sendPillState({ status: 'idle' }), 2200)
      return { ok: false, error: 'Model pack not downloaded' }
    }

    sendPillState({ status: 'transcribing', message: 'Transcribing…' })

    const result: AsrResult =
      settings.activeModelId === 'auto'
        ? await asr.transcribeAuto(
            Buffer.from(pcm),
            installedPacks.map((p) => ({
              lang: p.languages[0],
              modelPath: p.localPath!
            })),
            16000
          )
        : await (() => {
            const activePack = installedPacks.find((m) => m.id === settings.activeModelId)
            if (!activePack?.localPath) {
              return Promise.resolve<AsrResult>({
                ok: false,
                error: 'Selected language pack is not downloaded yet.'
              })
            }
            return asr.transcribePcm(
              Buffer.from(pcm),
              activePack.localPath,
              16000,
              activePack.languages[0]
            )
          })()

    if (!result.ok) {
      sendPillState({ status: 'error', message: result.error ?? 'Transcription failed' })
      setTimeout(() => sendPillState({ status: 'idle' }), 2600)
      return result
    }

    const usedModel =
      settings.activeModelId === 'auto'
        ? `auto:${result.lang ?? 'unknown'}`
        : settings.activeModelId

    const rawText = result.text ?? ''
  const cleaned = cleanTranscript(rawText, {
    removeFillers: settings.removeFillers,
    smartCleanup: settings.smartCleanup,
    romanizeHindi: settings.romanizeHindi,
    dictionary: store.getDictionary(),
    snippets: store.getSnippets()
  })
  const finalOutput =
    settings.useGeminiCleanup && settings.geminiApiKey.trim() && cleaned
      ? await polishWithGemini(settings.geminiApiKey, cleaned, settings.romanizeHindi)
      : cleaned

    if (!finalOutput) {
      sendPillState({ status: 'idle' })
      return { ok: true, text: '' }
    }

    store.addHistoryItem({
      id: `t-${Date.now()}`,
      text: finalOutput,
      rawText,
      modelId: usedModel,
      durationMs,
      createdAt: Date.now()
    })
    notifySnapshotChanged()

    const injectRes = await injectText(finalOutput, {
      autoPaste: settings.autoPaste,
      restoreClipboard: settings.restoreClipboard
    })

    if (injectRes.pasted) {
      sendPillState({ status: 'done', message: 'Pasted', previewText: finalOutput })
    } else if (injectRes.reason === 'accessibility-missing') {
      sendPillState({ status: 'done', message: 'Copied (allow Accessibility)' })
    } else {
      sendPillState({ status: 'done', message: 'Copied' })
    }
    setTimeout(() => sendPillState({ status: 'idle' }), injectRes.pasted ? 1000 : 1800)
    return { ok: true, text: finalOutput, pasted: injectRes.pasted, reason: injectRes.reason }
  })
}

app.whenReady().then(() => {
  mainWindow = createMainWindow()
  pillWindow = createPillWindow()

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('close', (e) => {
    if (process.platform === 'darwin' && !app.isQuiting) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })

  const icon = nativeImage.createEmpty()
  tray = new Tray(icon)
  tray.setTitle('Vaani')
  tray.setToolTip('Vaani — Offline Speech-to-Text')
  refreshTrayMenu()

  setupIpc()
  registerHotkey(store.getSettings().hotkey)
  if (store.getSettings().autoDetectMeetings) {
    detector.start((ev) => mainWindow?.webContents.send('vaani:meeting-detected', ev))
  }
})

declare global {
  namespace Electron {
    interface App {
      isQuiting?: boolean
    }
  }
}

app.on('before-quit', () => {
  app.isQuiting = true
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})
