import { describe, expect, it } from 'vitest'
import { tmpdir } from 'os'
import { join } from 'path'
import { unlinkSync, existsSync } from 'fs'
import { generateDeterministicSummary, NotetakerStore } from '../src/main/notetaker-store'

describe('NotetakerStore (SQLite + FTS5)', () => {
  it('creates, searches via FTS5, filters by folder, updates, and deletes notes', () => {
    const dbPath = join(tmpdir(), `vaani-notes-test-${Date.now()}.db`)
    const store = new NotetakerStore(dbPath)

    try {
      const note1 = store.createNote({
        folder: 'Topmate calls',
        segments: [
          { speaker: 'You', text: 'Let us build a real frontend project with AI.' },
          { speaker: 'Others', text: 'I will share the portfolio review tomorrow.' }
        ],
        durationMs: 65000
      })

      store.createNote({
        folder: 'Personal',
        segments: [{ speaker: 'You', text: 'Buy groceries and check insurance policy.' }],
        durationMs: 12000
      })

      // FTS5 search matches speaker content
      const found = store.listNotes('portfolio')
      expect(found).toHaveLength(1)
      expect(found[0].id).toBe(note1.id)

      // Folder filter
      const topmate = store.listNotes('', 'Topmate calls')
      expect(topmate).toHaveLength(1)
      expect(topmate[0].folder).toBe('Topmate calls')

      // Update syncs FTS index
      const updated = store.updateNote(note1.id, { title: 'Career Guidance Call' })
      expect(updated?.title).toBe('Career Guidance Call')
      expect(store.listNotes('Guidance')).toHaveLength(1)

      // Folders list
      const folders = store.listFolders()
      expect(folders).toContain('Topmate calls')
      expect(folders).toContain('Personal')

      // Delete removes from notes + FTS
      expect(store.deleteNote(note1.id)).toBe(true)
      expect(store.listNotes('Guidance')).toHaveLength(0)
    } finally {
      store.close()
      if (existsSync(dbPath)) unlinkSync(dbPath)
    }
  })

  it('extracts deterministic overview and action items offline', () => {
    const summary = generateDeterministicSummary([
      {
        speaker: 'You',
        text: 'We reviewed the roadmap today. We should send the updated pricing sheet tomorrow. Rahul will fix the pill CSS bug.'
      }
    ])
    expect(summary.title.length).toBeGreaterThan(0)
    expect(summary.overview.length).toBeGreaterThan(10)
    expect(summary.actionItems.length).toBeGreaterThanOrEqual(1)
  })
})
