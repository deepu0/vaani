import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Copy,
  Folder,
  Mic,
  Search,
  Sparkles,
  Square,
  Trash2
} from 'lucide-react'
import type { MeetingNote } from '@shared/types'
import { PcmAudioRecorder } from './audio-recorder'

function formatDuration(ms: number): string {
  const totalSec = Math.round(ms / 1000)
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

export default function NotetakerView() {
  const [notes, setNotes] = useState<MeetingNote[]>([])
  const [folders, setFolders] = useState<string[]>(['General'])
  const [selectedFolder, setSelectedFolder] = useState<string>('All')
  const [search, setSearch] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [recording, setRecording] = useState(false)
  const [saving, setSaving] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [targetFolder, setTargetFolder] = useState('General')
  const [summarizing, setSummarizing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [liveSegments, setLiveSegments] = useState<Array<{ speaker: 'You' | 'Others'; text: string }>>([])

  const recorderRef = useRef(new PcmAudioRecorder())

  useEffect(() => {
    return window.vaani.onNotetakerLiveSegment((seg) => {
      setLiveSegments((prev) => [...prev, seg])
    })
  }, [])

  const loadNotes = useCallback(async (q = search, f = selectedFolder) => {
    const res = await window.vaani.listNotes(q, f)
    setNotes(res.notes)
    setFolders(res.folders)
    setActiveId((prev) => prev ?? res.notes[0]?.id ?? null)
  }, [search, selectedFolder])

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadNotes(search, selectedFolder)
    }, 120)
    return () => clearTimeout(timer)
  }, [search, selectedFolder, loadNotes])

  useEffect(() => {
    if (!recording) return
    setElapsed(0)
    const id = setInterval(() => setElapsed((t) => t + 1000), 1000)
    return () => clearInterval(id)
  }, [recording])

  const activeNote = notes.find((n) => n.id === activeId) ?? null

  const handleStart = async () => {
    try {
      setLiveSegments([])
      const res = await window.vaani.notetakerStart(targetFolder)
      await recorderRef.current.start(
        undefined,
        (pcm16) => window.vaani.notetakerChunk(pcm16)
      )
      setRecording(true)
      setStatusMsg(
        res.systemAudio
          ? 'Recording mic (You) + system audio (Others) · saving live to disk…'
          : res.warning ?? 'Recording mic (You) · saving live to disk…'
      )
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not start recording')
    }
  }

  const handleStop = async () => {
    setRecording(false)
    setSaving(true)
    setStatusMsg('Transcribing & saving to SQLite…')
    try {
      const { pcm, durationMs } = await recorderRef.current.stop()
      const res = await window.vaani.notetakerStop(pcm, durationMs, targetFolder)
      if (res.ok && res.note) {
        setStatusMsg('Meeting saved!')
        setActiveId(res.note.id)
        await loadNotes(search, selectedFolder)
      } else {
        setStatusMsg(res.error ?? 'Failed to save note')
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Stop failed')
    } finally {
      setSaving(false)
    }
  }

  const handleSummarize = async (id: string) => {
    setSummarizing(true)
    try {
      const res = await window.vaani.summarizeNote(id)
      if (res.ok) {
        setStatusMsg(
          res.usedOllama
            ? 'Summary refreshed via local Ollama!'
            : 'Summary refreshed offline (install Ollama llama3.2:3b for richer AI summaries).'
        )
        await loadNotes(search, selectedFolder)
      } else {
        setStatusMsg(res.error ?? 'Summary failed')
      }
    } finally {
      setSummarizing(false)
    }
  }

  const copyMarkdown = async (note: MeetingNote) => {
    const md = [
      `# ${note.title}`,
      `Folder: ${note.folder} · Duration: ${formatDuration(note.durationMs)}`,
      '',
      '## Overview',
      note.overview,
      ...(note.actionItems.length
        ? ['', '## Action Items', ...note.actionItems.map((a) => `- [ ] ${a}`)]
        : []),
      '',
      '## Transcript',
      ...note.segments.map((s) => `**${s.speaker}:** ${s.text}`)
    ].join('\n')
    await window.vaani.copyText(md)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 84px)' }}>
      <div className="page-header" style={{ marginBottom: 14 }}>
        <div>
          <h1 className="page-title">Notetaker</h1>
          <p className="page-sub">
            Botless dual-track recording · SQLite + FTS5 local search
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {!recording && (
            <input
              className="input"
              style={{ width: 130, padding: '6px 10px', fontSize: 12.5 }}
              placeholder="Folder"
              value={targetFolder}
              onChange={(e) => setTargetFolder(e.target.value)}
            />
          )}
          <button
            className={`btn ${recording ? 'btn-recording' : 'btn-primary'}`}
            disabled={saving}
            onClick={() => (recording ? void handleStop() : void handleStart())}
          >
            {recording ? <Square size={14} /> : <Mic size={14} />}
            {saving
              ? 'Saving…'
              : recording
                ? `Stop (${formatDuration(elapsed)})`
                : 'Start Notetaker'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="banner" style={{ padding: '10px 14px', marginBottom: 12 }}>
          <span style={{ fontSize: 12.5 }}>{statusMsg}</span>
          <button className="btn btn-sm" onClick={() => setStatusMsg(null)}>
            Dismiss
          </button>
        </div>
      )}

      {recording && liveSegments.length > 0 && (
        <div className="card" style={{ marginBottom: 12, maxHeight: 130, overflowY: 'auto', padding: '10px 14px' }}>
          <div className="stat-label" style={{ marginBottom: 4 }}>Live Transcript (You)</div>
          {liveSegments.slice(-4).map((seg, i) => (
            <div key={i} style={{ fontSize: 13, lineHeight: 1.5 }}>{seg.text}</div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)'
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 32, fontSize: 13 }}
            placeholder="Search all meetings & transcripts (FTS5)…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="select"
          value={selectedFolder}
          onChange={(e) => setSelectedFolder(e.target.value)}
        >
          <option value="All">All folders</option>
          {folders.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 14, flex: 1, minHeight: 0 }}>
        {/* Left: Past Notes */}
        <div className="card" style={{ overflowY: 'auto', marginBottom: 0, padding: 12 }}>
          {notes.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 12px' }}>
              No meeting notes yet. Click <strong>Start Notetaker</strong> to capture your first call.
            </div>
          ) : (
            notes.map((n) => (
              <button
                key={n.id}
                onClick={() => setActiveId(n.id)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  border: '1px solid',
                  borderColor: n.id === activeId ? 'var(--text)' : 'transparent',
                  background: n.id === activeId ? 'var(--accent-soft)' : 'transparent',
                  borderRadius: 10,
                  padding: '10px 11px',
                  marginBottom: 6,
                  cursor: 'pointer'
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>
                  {n.title}
                </div>
                <div
                  style={{
                    fontSize: 11.5,
                    color: 'var(--text-muted)',
                    marginTop: 4,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <Folder size={11} /> {n.folder} · {formatDuration(n.durationMs)}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Right: Preview Pane */}
        <div className="card" style={{ overflowY: 'auto', marginBottom: 0 }}>
          {!activeNote ? (
            <div className="empty-state">Select a note to view overview, action items, and transcript.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card-row" style={{ alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <input
                    className="input"
                    style={{ fontSize: 18, fontWeight: 700, border: 'none', padding: 0, background: 'transparent' }}
                    value={activeNote.title}
                    onChange={async (e) => {
                      await window.vaani.updateNote(activeNote.id, { title: e.target.value })
                      await loadNotes(search, selectedFolder)
                    }}
                  />
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    {new Date(activeNote.createdAt).toLocaleString()} · Folder: <strong>{activeNote.folder}</strong> ·{' '}
                    {formatDuration(activeNote.durationMs)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    className="btn btn-sm"
                    disabled={summarizing}
                    onClick={() => void handleSummarize(activeNote.id)}
                  >
                    <Sparkles size={13} /> {summarizing ? 'Summarizing…' : 'Summarize'}
                  </button>
                  <button className="btn btn-sm" onClick={() => void copyMarkdown(activeNote)}>
                    <Copy size={13} /> {copied ? 'Copied!' : 'Markdown'}
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      await window.vaani.deleteNote(activeNote.id)
                      setActiveId(null)
                      await loadNotes(search, selectedFolder)
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div>
                <div className="stat-label" style={{ marginBottom: 6 }}>Overview</div>
                <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>{activeNote.overview}</div>
              </div>

              {activeNote.actionItems.length > 0 && (
                <div>
                  <div className="stat-label" style={{ marginBottom: 6 }}>Action Items</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.65 }}>
                    {activeNote.actionItems.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <div className="stat-label" style={{ marginBottom: 8 }}>Transcript</div>
                {activeNote.segments.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No speech recorded.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {activeNote.segments.map((seg, i) => (
                      <div key={i} style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--surface-muted)' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>
                          {seg.speaker}
                        </div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>{seg.text}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
