import { describe, expect, it } from 'vitest'
import { parseGeminiSummaryJson } from '../src/main/gemini'

describe('parseGeminiSummaryJson', () => {
  it('parses fenced JSON responses cleanly', () => {
    const raw = `\`\`\`json
{"title":"Q4 Roadmap Sync","overview":"Aligned on launch milestones.","actionItems":["Ship v0.2","Review perf budget"]}
\`\`\``
    const out = parseGeminiSummaryJson(raw)
    expect(out?.title).toBe('Q4 Roadmap Sync')
    expect(out?.actionItems).toEqual(['Ship v0.2', 'Review perf budget'])
  })

  it('returns null for malformed output', () => {
    expect(parseGeminiSummaryJson('not json at all')).toBeNull()
  })
})
