import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  FileText,
  Home,
  Mic,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  Square,
  Trash2
} from 'lucide-react'
import type { AppSnapshot, ModelDownloadProgress } from '@shared/types'
import { formatBytes } from '@shared/models'
import { PcmAudioRecorder } from './audio-recorder'
import NotetakerView from './NotetakerView'

type Tab = 'home' | 'models' | 'dictionary' | 'snippets' | 'notetaker' | 'settings'

export default function App() {
  const [tab, setTab] = useState<Tab>('home')
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null)
  const [recording, setRecording] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [downloads, setDownloads] = useState<Record<string, ModelDownloadProgress>>({})

  const [dictWrong, setDictWrong] = useState('')
  const [dictRight, setDictRight] = useState('')
  const [snipTrigger, setSnipTrigger] = useState('')
  const [snipExpansion, setSnipExpansion] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [geminiDraft, setGeminiDraft] = useState('')
  const [geminiStatus, setGeminiStatus] = useState<string | null>(null)
  const [meetingPrompt, setMeetingPrompt] = useState<{ appName: string } | null>(null)

  const recorderRef = useRef(new PcmAudioRecorder())
  const streamingRef = useRef(false)

  const refresh = useCallback(async () => {
    const data = await window.vaani.getSnapshot()
    setSnapshot(data)
    setGeminiDraft((prev) => (prev === '' ? data.settings.geminiApiKey : prev))
  }, [])

  useEffect(() => {
    refresh()
    const offSnap = window.vaani.onSnapshotChanged(() => refresh())
    const offMeeting = window.vaani.onMeetingDetected((ev) => {
      setMeetingPrompt({ appName: ev.appName })
    })
    const offProg = window.vaani.onDownloadProgress((p) => {
      setDownloads((prev) => ({ ...prev, [p.modelId]: p }))
    })
    const offToggle = window.vaani.onToggleRecording(async (shouldRecord) => {
      if (shouldRecord) {
        try {
          const streamRes = await window.vaani.streamStart()
          streamingRef.current = streamRes.ok
          await recorderRef.current.start(
            (level) => window.vaani.sendAudioLevel(level),
            streamRes.ok ? (pcm16) => window.vaani.streamChunk(pcm16) : undefined
          )
          setRecording(true)
          setStatusMsg(
            streamRes.ok
              ? 'Live streaming… words appear as you speak (Esc to cancel)'
              : 'Listening… press hotkey again to stop, or Esc to cancel'
          )
        } catch (err) {
          streamingRef.current = false
          setRecording(false)
          setStatusMsg(err instanceof Error ? err.message : 'Microphone error')
        }
      } else {
        setRecording(false)
        setStatusMsg('Finishing…')
        try {
          const { pcm, durationMs } = await recorderRef.current.stop()
          if (streamingRef.current) {
            streamingRef.current = false
            const res = await window.vaani.streamStop(durationMs)
            setStatusMsg(res.ok ? (res.text ? 'Live dictation complete!' : 'No speech detected') : res.error ?? 'Failed')
          } else {
            const res = await window.vaani.submitAudioPcm(pcm, durationMs)
            if (!res.ok) {
              setStatusMsg(res.error ?? 'Failed')
            } else if (!res.text) {
              setStatusMsg('No speech detected')
            } else if (res.pasted) {
              setStatusMsg('Pasted into active app!')
            } else if (res.reason === 'accessibility-missing') {
              setStatusMsg('Copied to clipboard — enable Accessibility in Settings for auto-paste.')
            } else {
              setStatusMsg('Copied to clipboard!')
            }
          }
          await refresh()
        } catch (err) {
          setStatusMsg(err instanceof Error ? err.message : 'Recording error')
        }
      }
    })
    return () => {
      offSnap()
      offMeeting()
      offProg()
      offToggle()
    }
  }, [refresh])

  if (!snapshot) {
    return <div className="empty-state">Loading Vaani…</div>
  }

  const installedCount = snapshot.models.filter((m) => m.installed).length
  const hasModel = installedCount > 0
  const hasMic = snapshot.permissions.microphone === 'granted'
  const hasAx = snapshot.permissions.accessibility
  const setupDone = [hasMic, hasAx, hasModel].filter(Boolean).length
  const setupPercent = Math.round((setupDone / 3) * 100)

  const handleDownload = async (modelId: string) => {
    setStatusMsg(`Downloading ${modelId}…`)
    const res = await window.vaani.downloadModel(modelId)
    setDownloads((prev) => {
      const next = { ...prev }
      delete next[modelId]
      return next
    })
    if (res.ok) {
      await window.vaani.updateSettings({ activeModelId: modelId })
      setStatusMsg('Language pack ready!')
    } else {
      setStatusMsg(res.error ?? 'Download failed')
    }
    await refresh()
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">V</div>
          <span className="brand-name">Vaani</span>
          <span className="brand-pill">Local</span>
        </div>

        <nav className="nav">
          <button
            className={`nav-item ${tab === 'home' ? 'active' : ''}`}
            onClick={() => setTab('home')}
          >
            <Home size={16} /> Home
          </button>
          <button
            className={`nav-item ${tab === 'models' ? 'active' : ''}`}
            onClick={() => setTab('models')}
          >
            <Download size={16} /> Models
            <span className="nav-badge">{installedCount}</span>
          </button>
          <button
            className={`nav-item ${tab === 'dictionary' ? 'active' : ''}`}
            onClick={() => setTab('dictionary')}
          >
            <BookOpen size={16} /> Dictionary
          </button>
          <button
            className={`nav-item ${tab === 'snippets' ? 'active' : ''}`}
            onClick={() => setTab('snippets')}
          >
            <Scissors size={16} /> Snippets
          </button>
          <button
            className={`nav-item ${tab === 'notetaker' ? 'active' : ''}`}
            onClick={() => setTab('notetaker')}
          >
            <FileText size={16} /> Notetaker
          </button>
          <button
            className={`nav-item ${tab === 'settings' ? 'active' : ''}`}
            onClick={() => setTab('settings')}
          >
            <Settings size={16} /> Settings
          </button>
        </nav>

        <div className="setup-box">
          <div className="card-row" style={{ marginBottom: 8 }}>
            <div className="setup-title" style={{ marginBottom: 0 }}>Set up Vaani ({setupDone}/3)</div>
            <button
              className="btn btn-sm"
              style={{ padding: '2px 6px', border: 0, background: 'transparent' }}
              title="Refresh permission status"
              onClick={() => refresh()}
            >
              <RefreshCw size={12} />
            </button>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${setupPercent}%` }} />
          </div>
          <div className={`check-row ${hasMic ? 'done' : ''}`}>
            {hasMic ? <CheckCircle2 size={14} color="#1f7a4c" /> : <Circle size={14} />}
            Microphone access
          </div>
          <div className={`check-row ${hasAx ? 'done' : ''}`}>
            {hasAx ? <CheckCircle2 size={14} color="#1f7a4c" /> : <Circle size={14} />}
            Accessibility (auto-paste)
          </div>
          <div className={`check-row ${hasModel ? 'done' : ''}`}>
            {hasModel ? <CheckCircle2 size={14} color="#1f7a4c" /> : <Circle size={14} />}
            TinyASR language pack
          </div>
        </div>
      </aside>

      <main className="main">
        {meetingPrompt && (
          <div className="banner" style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 13 }}>
              <strong>{meetingPrompt.appName}</strong> detected — want to start Notetaker?
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setMeetingPrompt(null)
                  setTab('notetaker')
                }}
              >
                Open Notetaker
              </button>
              <button className="btn btn-sm" onClick={() => setMeetingPrompt(null)}>
                Ignore
              </button>
            </div>
          </div>
        )}
        {tab === 'home' && (
          <>
            <div className="page-header">
              <div>
                <h1 className="page-title">Dictation</h1>
                <p className="page-sub">
                  Press <span className="kbd">{snapshot.settings.hotkey}</span> anywhere to speak and paste locally.
                </p>
              </div>
              <button
                className={`btn ${recording ? 'btn-recording' : 'btn-primary'}`}
                onClick={() => window.vaani.triggerDictation()}
              >
                {recording ? <Square size={14} /> : <Mic size={14} />}
                {recording ? 'Stop & Transcribe' : 'Start Dictation'}
              </button>
            </div>

            {!snapshot.permissions.sidecarReady && (
              <div className="banner banner-warn">
                <div>
                  <strong>TinyASR sidecar not built yet.</strong> Run{' '}
                  <span className="kbd">npm run build:sidecar</span> in the Vaani folder to compile{' '}
                  <code>vaani-asr</code>.
                </div>
              </div>
            )}

            {statusMsg && (
              <div className="banner">
                <span style={{ fontSize: 13 }}>{statusMsg}</span>
                <button className="btn btn-sm" onClick={() => setStatusMsg(null)}>
                  Dismiss
                </button>
              </div>
            )}

            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-label">Transcripts</div>
                <div className="stat-value">{snapshot.history.length}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Words dictated</div>
                <div className="stat-value">
                  {snapshot.history.reduce(
                    (sum, item) => sum + (item.text.trim() ? item.text.trim().split(/\s+/).length : 0),
                    0
                  )}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Active mode</div>
                <div className="stat-value" style={{ fontSize: 16 }}>
                  {snapshot.settings.activeModelId === 'auto'
                    ? 'Auto (tinylid)'
                    : snapshot.settings.activeModelId}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-row" style={{ marginBottom: 12 }}>
                <strong>Recent transcripts</strong>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {snapshot.history.length > 0 && (
                    <>
                      <div style={{ position: 'relative', width: 200 }}>
                        <Search
                          size={13}
                          style={{
                            position: 'absolute',
                            left: 9,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            color: 'var(--text-muted)'
                          }}
                        />
                        <input
                          className="input"
                          style={{ paddingLeft: 28, paddingTop: 5, paddingBottom: 5, fontSize: 12 }}
                          placeholder="Search transcripts…"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                        />
                      </div>
                      <button className="btn btn-sm" onClick={() => window.vaani.clearHistory()}>
                        <Trash2 size={13} /> Clear
                      </button>
                    </>
                  )}
                </div>
              </div>

              {snapshot.history.length === 0 ? (
                <div className="empty-state">
                  No transcripts yet. Download a language pack in <strong>Models</strong>, then press{' '}
                  <span className="kbd">{snapshot.settings.hotkey}</span> to start dictating.
                </div>
              ) : (
                snapshot.history
                  .filter((item) =>
                    searchQuery.trim()
                      ? item.text.toLowerCase().includes(searchQuery.trim().toLowerCase())
                      : true
                  )
                  .map((item) => (
                    <div key={item.id} className="list-item">
                      <div>
                        <div style={{ fontSize: 14, lineHeight: 1.5 }}>{item.text}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                          {new Date(item.createdAt).toLocaleTimeString()} · {item.modelId} ·{' '}
                          {(item.durationMs / 1000).toFixed(1)}s
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <button
                          className="btn btn-sm"
                          onClick={async () => {
                            await window.vaani.copyText(item.text)
                            setCopiedId(item.id)
                            setTimeout(() => setCopiedId((id) => (id === item.id ? null : id)), 1200)
                          }}
                        >
                          <Copy size={13} /> {copiedId === item.id ? 'Copied!' : 'Copy'}
                        </button>
                        <button
                          className="btn btn-sm"
                          title="Delete transcript"
                          onClick={() => window.vaani.deleteHistoryItem(item.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </>
        )}

        {tab === 'models' && (
          <>
            <div className="page-header">
              <div>
                <h1 className="page-title">Language Models</h1>
                <p className="page-sub">
                  INT4 TinyASR packs (~30–38 MB each). Stored locally in <code>{snapshot.modelsDir}</code>
                </p>
              </div>
            </div>

            {installedCount >= 2 && (
              <div className="card" style={{ borderColor: snapshot.settings.activeModelId === 'auto' ? 'var(--ok)' : 'var(--border)' }}>
                <div className="card-row">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong>Auto-Detect (Use installed packs together)</strong>
                      <span className="tag tag-ok">tinylid</span>
                      {snapshot.settings.activeModelId === 'auto' && <span className="tag">Active</span>}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                      Automatically detects your spoken language per recording and routes between your{' '}
                      {installedCount} installed packs (e.g. English &amp; Hindi).
                    </div>
                  </div>
                  {snapshot.settings.activeModelId !== 'auto' && (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => window.vaani.updateSettings({ activeModelId: 'auto' })}
                    >
                      Use Auto
                    </button>
                  )}
                </div>
              </div>
            )}

            {snapshot.models.map((m) => {
              const prog = downloads[m.id]
              const isActive = snapshot.settings.activeModelId === m.id
              return (
                <div key={m.id} className="card">
                  <div className="card-row">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong>{m.name}</strong>
                        {m.recommended && <span className="tag tag-ok">Recommended</span>}
                        {isActive && m.installed && <span className="tag">Active</span>}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                        {m.filename} · {formatBytes(m.sizeBytes)} · Languages: {m.languages.join(', ')}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8 }}>
                      {m.installed ? (
                        <>
                          {!isActive && (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => window.vaani.updateSettings({ activeModelId: m.id })}
                            >
                              Use pack
                            </button>
                          )}
                          <button
                            className="btn btn-sm"
                            onClick={() => window.vaani.deleteModel(m.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      ) : (
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={Boolean(prog)}
                          onClick={() => handleDownload(m.id)}
                        >
                          <Download size={13} /> {prog ? `${prog.percent}%` : 'Download'}
                        </button>
                      )}
                    </div>
                  </div>
                  {prog && (
                    <div className="progress-track" style={{ marginTop: 12, marginBottom: 0 }}>
                      <div className="progress-fill" style={{ width: `${prog.percent}%` }} />
                    </div>
                  )}
                </div>
              )
            })}
          </>
        )}

        {tab === 'dictionary' && (
          <>
            <div className="page-header">
              <div>
                <h1 className="page-title">Dictionary</h1>
                <p className="page-sub">
                  Fix recurring spellings, names, and Hinglish/tech terms automatically.
                </p>
              </div>
            </div>

            <div className="card">
              <div className="form-row">
                <input
                  className="input"
                  placeholder="Heard as (e.g. vani)"
                  value={dictWrong}
                  onChange={(e) => setDictWrong(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Replace with (e.g. Vaani)"
                  value={dictRight}
                  onChange={(e) => setDictRight(e.target.value)}
                />
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    if (!dictWrong.trim() || !dictRight.trim()) return
                    await window.vaani.addDictionaryEntry(dictWrong, dictRight)
                    setDictWrong('')
                    setDictRight('')
                  }}
                >
                  Add
                </button>
              </div>

              {snapshot.dictionary.map((entry) => (
                <div key={entry.id} className="list-item">
                  <div style={{ fontSize: 13.5 }}>
                    <code>{entry.wrong}</code> → <strong>{entry.right}</strong>
                  </div>
                  <button
                    className="btn btn-sm"
                    onClick={() => window.vaani.removeDictionaryEntry(entry.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'snippets' && (
          <>
            <div className="page-header">
              <div>
                <h1 className="page-title">Snippets</h1>
                <p className="page-sub">
                  Say a short trigger phrase to expand it into full text or links.
                </p>
              </div>
            </div>

            <div className="card">
              <div className="form-row">
                <input
                  className="input"
                  placeholder='Trigger (e.g. "my email")'
                  value={snipTrigger}
                  onChange={(e) => setSnipTrigger(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Expansion text"
                  value={snipExpansion}
                  onChange={(e) => setSnipExpansion(e.target.value)}
                />
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    if (!snipTrigger.trim() || !snipExpansion.trim()) return
                    await window.vaani.addSnippet(snipTrigger, snipExpansion)
                    setSnipTrigger('')
                    setSnipExpansion('')
                  }}
                >
                  Add
                </button>
              </div>

              {snapshot.snippets.length === 0 ? (
                <div className="empty-state">No snippets yet.</div>
              ) : (
                snapshot.snippets.map((s) => (
                  <div key={s.id} className="list-item">
                    <div style={{ fontSize: 13.5 }}>
                      <code>{s.trigger}</code> → <span>{s.expansion}</span>
                    </div>
                    <button
                      className="btn btn-sm"
                      onClick={() => window.vaani.removeSnippet(s.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {tab === 'notetaker' && <NotetakerView />}

        {tab === 'settings' && (
          <>
            <div className="page-header">
              <div>
                <h1 className="page-title">Settings</h1>
                <p className="page-sub">100% offline. No audio or text ever leaves your Mac.</p>
              </div>
            </div>

            <div className="card">
              <div className="card-row" style={{ marginBottom: 14 }}>
                <div>
                  <strong>Microphone permission</strong>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    Status: {snapshot.permissions.microphone}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="btn btn-sm"
                    onClick={() => window.vaani.requestMicrophone()}
                  >
                    Allow
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => window.vaani.openPermissionSettings('microphone')}
                  >
                    Open Settings
                  </button>
                </div>
              </div>

              <div className="card-row">
                <div>
                  <strong>Accessibility permission (auto-paste)</strong>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    Status: {snapshot.permissions.accessibility ? 'granted' : 'not granted'}
                  </div>
                </div>
                <button
                  className="btn btn-sm"
                  onClick={() => window.vaani.openPermissionSettings('accessibility')}
                >
                  Open Settings
                </button>
              </div>
            </div>

            <div className="card">
              <div className="list-item">
                <div className="card-row" style={{ width: '100%' }}>
                  <div>
                    <strong>Global dictation hotkey</strong>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      Press once to start recording, press again to stop &amp; paste.
                    </div>
                  </div>
                  <select
                    className="select"
                    value={snapshot.settings.hotkey}
                    onChange={(e) => window.vaani.updateSettings({ hotkey: e.target.value })}
                  >
                    <option value="Alt+Space">Option + Space</option>
                    <option value="CommandOrControl+Shift+Space">Cmd + Shift + Space</option>
                    <option value="Control+Shift+Space">Ctrl + Shift + Space</option>
                    <option value="Alt+Shift+D">Option + Shift + D</option>
                  </select>
                </div>
              </div>
              <div className="list-item">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={snapshot.settings.romanizeHindi}
                    onChange={(e) =>
                      window.vaani.updateSettings({ romanizeHindi: e.target.checked })
                    }
                  />
                  Write Hindi in English letters (Hinglish: जब से देखा → jab se dekha)
                </label>
              </div>
              <div className="list-item">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={snapshot.settings.liveStream}
                    onChange={(e) =>
                      window.vaani.updateSettings({ liveStream: e.target.checked })
                    }
                  />
                  Live streaming mode (show words as you speak &amp; paste each sentence live)
                </label>
              </div>
              <div className="list-item">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={snapshot.settings.autoPaste}
                    onChange={(e) =>
                      window.vaani.updateSettings({ autoPaste: e.target.checked })
                    }
                  />
                  Auto-paste transcript into active app (Cmd+V)
                </label>
              </div>
              <div className="list-item">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={snapshot.settings.smartCleanup}
                    onChange={(e) =>
                      window.vaani.updateSettings({ smartCleanup: e.target.checked })
                    }
                  />
                  Smart cleanup (fix &quot;Tuesday, no wait, Wednesday&quot; &amp; explicit lists)
                </label>
              </div>
              <div className="list-item">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={snapshot.settings.removeFillers}
                    onChange={(e) =>
                      window.vaani.updateSettings({ removeFillers: e.target.checked })
                    }
                  />
                  Remove basic filler words (um, uh, erm, hmm)
                </label>
              </div>
              <div className="list-item">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={snapshot.settings.restoreClipboard}
                    onChange={(e) =>
                      window.vaani.updateSettings({ restoreClipboard: e.target.checked })
                    }
                  />
                  Restore previous clipboard after pasting
                </label>
              </div>
              <div className="list-item">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={snapshot.settings.autoDetectMeetings}
                    onChange={(e) =>
                      window.vaani.updateSettings({ autoDetectMeetings: e.target.checked })
                    }
                  />
                  Auto-detect meeting apps (Zoom, Teams, Webex, FaceTime) and prompt to start Notetaker
                </label>
              </div>
              <div className="list-item">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={snapshot.settings.launchAtLogin}
                    onChange={(e) =>
                      window.vaani.updateSettings({ launchAtLogin: e.target.checked })
                    }
                  />
                  Launch Vaani automatically at login
                </label>
              </div>
            </div>

            <div className="card">
              <div className="card-row" style={{ marginBottom: 8 }}>
                <div>
                  <strong>Optional AI Polishing (Gemini API Key — Free Tier Recommended)</strong>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                    Leave blank to stay 100% offline. Paste a free Gemini key for smarter dictation
                    cleaning &amp; richer meeting summaries (stored only on your Mac).
                  </div>
                </div>
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    void window.vaani.openExternal('https://aistudio.google.com/apikey')
                  }
                >
                  Get free key
                </button>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <input
                  className="input"
                  type="password"
                  placeholder="Paste Gemini API key (AIza…)"
                  value={geminiDraft}
                  onChange={(e) => setGeminiDraft(e.target.value)}
                />
                <button
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    await window.vaani.updateSettings({ geminiApiKey: geminiDraft.trim() })
                    setGeminiStatus(geminiDraft.trim() ? 'Saved locally!' : 'Key cleared.')
                  }}
                >
                  Save
                </button>
                <button
                  className="btn btn-sm"
                  disabled={!geminiDraft.trim()}
                  onClick={async () => {
                    setGeminiStatus('Testing…')
                    const res = await window.vaani.testGeminiKey(geminiDraft)
                    setGeminiStatus(res.ok ? 'Key works!' : res.error ?? 'Invalid key')
                  }}
                >
                  Test
                </button>
              </div>
              {geminiStatus && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                  {geminiStatus}
                </div>
              )}
              <div className="list-item" style={{ paddingBottom: 0, borderBottom: 0 }}>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={snapshot.settings.useGeminiCleanup}
                    onChange={(e) =>
                      window.vaani.updateSettings({ useGeminiCleanup: e.target.checked })
                    }
                  />
                  Use Gemini to polish dictated text (sends transcript only when enabled)
                </label>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
