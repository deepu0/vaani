import { mkdirSync } from 'fs'
import { dirname } from 'path'
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite'
import type { MeetingNote, TranscriptSegment } from '@shared/types'

function loadDatabaseSync(): typeof DatabaseSyncType {
  // Loaded dynamically so Vite/Vitest don't strip the `node:` prefix on `node:sqlite`
  const modName = 'node:' + 'sqlite'
  return (require(modName) as { DatabaseSync: typeof DatabaseSyncType }).DatabaseSync
}

/**
 * Generates an instant, zero-RAM, 100% offline Overview + Action Items
 * summary directly from a meeting transcript (fallback when Ollama isn't running).
 */
export function generateDeterministicSummary(segments: TranscriptSegment[]): {
  title: string
  overview: string
  actionItems: string[]
} {
  const allText = segments
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(' ')

  if (!allText) {
    return {
      title: 'Untitled Meeting',
      overview: 'No speech was detected in this recording.',
      actionItems: []
    }
  }

  const sentences = allText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8)

  const titleWords = (sentences[0] ?? allText)
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .slice(0, 6)
    .join(' ')
  const title = titleWords ? `${titleWords.charAt(0).toUpperCase()}${titleWords.slice(1)}` : 'Meeting Note'

  const overview =
    sentences.slice(0, 3).join(' ') || allText.slice(0, 260)

  const actionCue =
    /\b(need to|will|should|let'?s|todo|to-do|action|follow up|send|schedule|review|build|fix|share|call|email|karna hai|bhejna|milte)\b/i
  const actionItems = sentences
    .filter((s) => actionCue.test(s))
    .slice(0, 5)

  return { title, overview, actionItems }
}

/**
 * Real SQLite + FTS5 persistent store for Vaani Notetaker.
 * Uses Node 22's built-in `node:sqlite` (zero native C++ rebuilds!).
 */
export class NotetakerStore {
  private db: DatabaseSyncType

  constructor(dbPath: string) {
    mkdirSync(dirname(dbPath), { recursive: true })
    const DatabaseSync = loadDatabaseSync()
    this.db = new DatabaseSync(dbPath)
    this.init()
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        folder TEXT NOT NULL DEFAULT 'General',
        overview TEXT NOT NULL DEFAULT '',
        action_items TEXT NOT NULL DEFAULT '[]',
        segments_json TEXT NOT NULL DEFAULT '[]',
        transcript_text TEXT NOT NULL DEFAULT '',
        duration_ms INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
        note_id UNINDEXED,
        title,
        folder,
        overview,
        transcript_text
      );
    `)
  }

  private rowToNote(row: Record<string, unknown>): MeetingNote {
    let actionItems: string[] = []
    let segments: TranscriptSegment[] = []
    try {
      actionItems = JSON.parse(String(row.action_items ?? '[]'))
    } catch {
      actionItems = []
    }
    try {
      segments = JSON.parse(String(row.segments_json ?? '[]'))
    } catch {
      segments = []
    }
    return {
      id: String(row.id),
      title: String(row.title),
      folder: String(row.folder),
      overview: String(row.overview),
      actionItems,
      segments,
      durationMs: Number(row.duration_ms ?? 0),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at)
    }
  }

  private syncFts(note: MeetingNote, transcriptText: string): void {
    this.db.prepare('DELETE FROM notes_fts WHERE note_id = ?').run(note.id)
    this.db
      .prepare(
        'INSERT INTO notes_fts (note_id, title, folder, overview, transcript_text) VALUES (?, ?, ?, ?, ?)'
      )
      .run(note.id, note.title, note.folder, note.overview, transcriptText)
  }

  listNotes(query?: string, folder?: string): MeetingNote[] {
    const q = query?.trim()
    const f = folder?.trim()

    if (q) {
      const ftsQuery = q
        .replace(/["'*]/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .map((tok) => `${tok}*`)
        .join(' ')

      if (f && f !== 'All') {
        const stmt = this.db.prepare(`
          SELECT n.* FROM notes n
          INNER JOIN notes_fts fts ON fts.note_id = n.id
          WHERE notes_fts MATCH ? AND n.folder = ?
          ORDER BY n.created_at DESC
        `)
        return (stmt.all(ftsQuery, f) as Record<string, unknown>[]).map((r) => this.rowToNote(r))
      }

      const stmt = this.db.prepare(`
        SELECT n.* FROM notes n
        INNER JOIN notes_fts fts ON fts.note_id = n.id
        WHERE notes_fts MATCH ?
        ORDER BY n.created_at DESC
      `)
      return (stmt.all(ftsQuery) as Record<string, unknown>[]).map((r) => this.rowToNote(r))
    }

    if (f && f !== 'All') {
      const stmt = this.db.prepare('SELECT * FROM notes WHERE folder = ? ORDER BY created_at DESC')
      return (stmt.all(f) as Record<string, unknown>[]).map((r) => this.rowToNote(r))
    }

    const stmt = this.db.prepare('SELECT * FROM notes ORDER BY created_at DESC')
    return (stmt.all() as Record<string, unknown>[]).map((r) => this.rowToNote(r))
  }

  listFolders(): string[] {
    const rows = this.db
      .prepare('SELECT DISTINCT folder FROM notes ORDER BY folder ASC')
      .all() as Array<{ folder: string }>
    const base = new Set(['General'])
    for (const r of rows) {
      if (r.folder) base.add(r.folder)
    }
    return Array.from(base)
  }

  getNote(id: string): MeetingNote | null {
    const row = this.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined
    return row ? this.rowToNote(row) : null
  }

  createNote(input: {
    title?: string
    folder?: string
    overview?: string
    actionItems?: string[]
    segments: TranscriptSegment[]
    durationMs: number
  }): MeetingNote {
    const now = Date.now()
    const auto = generateDeterministicSummary(input.segments)
    const note: MeetingNote = {
      id: `n-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: input.title?.trim() || auto.title,
      folder: input.folder?.trim() || 'General',
      overview: input.overview?.trim() || auto.overview,
      actionItems: input.actionItems ?? auto.actionItems,
      segments: input.segments,
      durationMs: input.durationMs,
      createdAt: now,
      updatedAt: now
    }
    const transcriptText = note.segments.map((s) => `${s.speaker}: ${s.text}`).join('\n')

    this.db
      .prepare(
        `INSERT INTO notes (id, title, folder, overview, action_items, segments_json, transcript_text, duration_ms, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        note.id,
        note.title,
        note.folder,
        note.overview,
        JSON.stringify(note.actionItems),
        JSON.stringify(note.segments),
        transcriptText,
        note.durationMs,
        note.createdAt,
        note.updatedAt
      )

    this.syncFts(note, transcriptText)
    return note
  }

  updateNote(
    id: string,
    patch: Partial<
      Pick<MeetingNote, 'title' | 'folder' | 'overview' | 'actionItems' | 'segments' | 'durationMs'>
    >
  ): MeetingNote | null {
    const existing = this.getNote(id)
    if (!existing) return null

    const updated: MeetingNote = {
      ...existing,
      title: patch.title !== undefined ? patch.title.trim() || existing.title : existing.title,
      folder: patch.folder !== undefined ? patch.folder.trim() || 'General' : existing.folder,
      overview: patch.overview !== undefined ? patch.overview : existing.overview,
      actionItems: patch.actionItems !== undefined ? patch.actionItems : existing.actionItems,
      segments: patch.segments !== undefined ? patch.segments : existing.segments,
      durationMs: patch.durationMs !== undefined ? patch.durationMs : existing.durationMs,
      updatedAt: Date.now()
    }
    const transcriptText = updated.segments.map((s) => `${s.speaker}: ${s.text}`).join('\n')

    this.db
      .prepare(
        `UPDATE notes
         SET title = ?, folder = ?, overview = ?, action_items = ?, segments_json = ?, transcript_text = ?, duration_ms = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        updated.title,
        updated.folder,
        updated.overview,
        JSON.stringify(updated.actionItems),
        JSON.stringify(updated.segments),
        transcriptText,
        updated.durationMs,
        updated.updatedAt,
        updated.id
      )

    this.syncFts(updated, transcriptText)
    return updated
  }

  deleteNote(id: string): boolean {
    const res = this.db.prepare('DELETE FROM notes WHERE id = ?').run(id)
    this.db.prepare('DELETE FROM notes_fts WHERE note_id = ?').run(id)
    return Number(res.changes ?? 0) > 0
  }

  close(): void {
    this.db.close()
  }
}
