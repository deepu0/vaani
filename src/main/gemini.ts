import type { TranscriptSegment } from '@shared/types'

const DEFAULT_MODEL = 'gemini-2.5-flash'

export interface GeminiSummary {
  title: string
  overview: string
  actionItems: string[]
}

function endpoint(apiKey: string, model = DEFAULT_MODEL): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`
}

async function callGemini(apiKey: string, prompt: string, timeoutMs = 15000): Promise<string | null> {
  const key = apiKey.trim()
  if (!key) return null

  const res = await fetch(endpoint(key), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2
      }
    }),
    signal: AbortSignal.timeout(timeoutMs)
  })

  if (!res.ok) {
    throw new Error(`Gemini API error (${res.status})`)
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
  return text || null
}

/**
 * Tests whether the user's pasted Gemini API key is valid.
 */
export async function testGeminiKey(apiKey: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const out = await callGemini(apiKey, 'Reply with exactly: OK', 10000)
    return out ? { ok: true } : { ok: false, error: 'Empty response from Gemini' }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/**
 * Optional AI polishing for dictated text (preserves meaning & Hinglish/English style).
 * Returns original text cleanly if key is missing or the request fails.
 */
export async function polishWithGemini(
  apiKey: string,
  text: string,
  romanizeHindi: boolean
): Promise<string> {
  if (!apiKey.trim() || !text.trim()) return text
  const scriptRule = romanizeHindi
    ? 'Keep any Hindi words in natural Romanized Hinglish (English letters).'
    : 'Preserve the original script (Devanagari/English).'
  const prompt = [
    'Clean up this raw speech-to-text dictation.',
    'Remove filler words (um, uh, erm, like), fix self-corrections (e.g. "Tuesday, no wait, Wednesday" -> "Wednesday"), fix grammar/punctuation, and format lists as bullet points only when clearly dictated as a list.',
    scriptRule,
    'Never invent new facts or answer questions. Output ONLY the cleaned text, no quotes or commentary.',
    '',
    text
  ].join('\n')

  try {
    const out = await callGemini(apiKey, prompt, 10000)
    return out ? out.replace(/^["']|["']$/g, '').trim() : text
  } catch {
    return text
  }
}

/**
 * Parses JSON even if wrapped in markdown code fences.
 */
export function parseGeminiSummaryJson(raw: string): GeminiSummary | null {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    const parsed = JSON.parse(cleaned) as {
      title?: string
      overview?: string
      actionItems?: string[]
    }
    if (!parsed.overview && !parsed.title) return null
    return {
      title: String(parsed.title ?? '').trim() || 'Meeting Note',
      overview: String(parsed.overview ?? '').trim(),
      actionItems: Array.isArray(parsed.actionItems)
        ? parsed.actionItems.map((x) => String(x).trim()).filter(Boolean).slice(0, 7)
        : []
    }
  } catch {
    return null
  }
}

/**
 * Generates a structured Title, Overview, and Action Items using the user's Gemini API key.
 */
export async function summarizeWithGemini(
  apiKey: string,
  segments: TranscriptSegment[]
): Promise<GeminiSummary | null> {
  if (!apiKey.trim() || segments.length === 0) return null
  const transcript = segments.map((s) => `${s.speaker}: ${s.text}`).join('\n')
  const prompt = [
    'Summarize this meeting transcript concisely.',
    'Return ONLY valid JSON with keys: "title" (max 7 words), "overview" (2-3 crisp sentences), "actionItems" (array of up to 5 actionable strings).',
    '',
    'Transcript:',
    transcript
  ].join('\n')

  try {
    const raw = await callGemini(apiKey, prompt, 20000)
    return raw ? parseGeminiSummaryJson(raw) : null
  } catch {
    return null
  }
}
