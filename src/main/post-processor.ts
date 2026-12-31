import type { DictionaryEntry, SnippetEntry } from '@shared/types'
import { transliterateDevanagariToRoman } from './transliterate'

export interface CleanOptions {
  removeFillers: boolean
  smartCleanup?: boolean
  romanizeHindi?: boolean
  dictionary: DictionaryEntry[]
  snippets: SnippetEntry[]
}

const DEFAULT_FILLERS = ['\\bum+\\b', '\\buh+\\b', '\\berm+\\b', '\\bhmm+\\b']

/**
 * Removes superseded word/phrase before self-correction cues in English & Hinglish.
 * Zero hallucination: it only marks tokens to delete, never invents new words.
 * Examples:
 * - "tuesday, no wait, wednesday" -> "wednesday"
 * - "kal nahi sorry parso milte hain" -> "parso milte hain"
 * - "meet at 3pm, I mean 4pm" -> "meet at 4pm"
 */
function applySelfCorrections(text: string): string {
  // Match: <previous word(s)> <cue> <replacement>
  const cuePattern =
    '(?:,\\s*|\\s+)(?:no\\s+wait|nahi\\s+wait|nahi\\s+sorry|sorry\\s+nahi|wait\\s+no|i\\s+mean|mera\\s+matlab|actually|no\\s*,\\s*sorry|nahi)(?:,\\s*|\\s+)'

  // 1) Time/single-token corrections like "tuesday, no wait, wednesday" -> "wednesday"
  const re = new RegExp(`\\b([\\p{L}\\p{N}:]+)${cuePattern}(?=[\\p{L}\\p{N}])`, 'giu')
  let out = text
  for (let i = 0; i < 3; i++) {
    const next = out.replace(re, ' ')
    if (next === out) break
    out = next
  }
  return out
}

/**
 * Formats explicit numbered/bulleted dictation into clean Markdown lines.
 * Only activates on explicit cues so normal prose is never turned into a list.
 * Example: "list: milk, eggs, bread" -> "- Milk\n- Eggs\n- Bread"
 */
function formatExplicitList(text: string): string {
  const match = text.match(/^(?:list|bullet points?|bullets|notes?)\s*[:,-]\s*(.+)$/i)
  if (!match) return text

  const body = match[1].trim().replace(/\.$/, '')
  const rawItems = body
    .split(/\s*,\s*|\s+and\s+|\s+aur\s+/i)
    .map((s) => s.trim())
    .filter(Boolean)

  if (rawItems.length < 2) return text
  return rawItems.map((item) => `- ${item.charAt(0).toUpperCase() + item.slice(1)}`).join('\n')
}

/**
 * Deterministic, zero-hallucination post-processor.
 * Exact seam where a trained 26M ONNX sequence tagger can plug in later.
 */
export function cleanTranscript(raw: string, opts: CleanOptions): string {
  let text = raw.trim()
  if (!text) return ''

  // 1. Check exact snippet trigger first (e.g. "my calendar" -> link)
  const normalized = text.toLowerCase().replace(/[.!?,]+$/g, '').trim()
  for (const snippet of opts.snippets) {
    if (snippet.trigger.trim().toLowerCase() === normalized) {
      return snippet.expansion
    }
  }

  // 2. Remove obvious standalone filler words if enabled (handles trailing punctuation & repeats)
  if (opts.removeFillers) {
    for (const pattern of DEFAULT_FILLERS) {
      const re = new RegExp(`(?<=^|[\\s,.;:!?])${pattern}(?=[\\s,.;:!?]|$)`, 'gi')
      text = text.replace(re, ' ')
    }
  }

  // 3. Convert Devanagari Hindi to Romanized Hinglish if enabled
  if (opts.romanizeHindi) {
    text = transliterateDevanagariToRoman(text)
  }

  // 4. Smart cleanup: self-corrections (zero hallucination: deletes superseded word + cue)
  if (opts.smartCleanup) {
    text = applySelfCorrections(text)
  }

  // 5. Apply custom dictionary replacements (case-insensitive word match)
  for (const entry of opts.dictionary) {
    const wrong = entry.wrong.trim()
    if (!wrong) continue
    const escaped = wrong.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`\\b${escaped}\\b`, 'gi')
    text = text.replace(re, entry.right)
  }

  // 6. Fix orphaned punctuation & whitespace left by deletions
  text = text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,.;:!?]){2,}/g, '$1')
    .replace(/^[,;\s.!?]+/, '')
    .trim()

  // If nothing meaningful remains after stripping fillers, return empty
  if (!/[\p{L}\p{N}]/u.test(text)) {
    return ''
  }

  // 7. Explicit list formatting (if smart cleanup is enabled)
  if (opts.smartCleanup) {
    const formatted = formatExplicitList(text)
    if (formatted !== text) return formatted
  }

  // 8. Capitalize first alphabetical character
  if (text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1)
  }

  return text
}
