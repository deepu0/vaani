import { describe, expect, it } from 'vitest'
import { cleanTranscript } from '../src/main/post-processor'

describe('cleanTranscript', () => {
  it('removes basic filler words and fixes punctuation', () => {
    const out = cleanTranscript('um hello , uh this is vaani hmm .', {
      removeFillers: true,
      dictionary: [{ id: '1', wrong: 'vaani', right: 'Vaani' }],
      snippets: []
    })
    expect(out).toBe('Hello, this is Vaani.')
  })

  it('keeps fillers when removeFillers is false', () => {
    const out = cleanTranscript('um testing', {
      removeFillers: false,
      dictionary: [],
      snippets: []
    })
    expect(out).toBe('Um testing')
  })

  it('returns empty string for filler-only input', () => {
    const out = cleanTranscript('um, uh, erm hmm.', {
      removeFillers: true,
      dictionary: [],
      snippets: []
    })
    expect(out).toBe('')
  })

  it('preserves Hinglish and Devanagari Unicode cleanly', () => {
    const out = cleanTranscript('um नमस्ते मेन वाणी बोल रहा हूँ uh kal milte hai.', {
      removeFillers: true,
      dictionary: [],
      snippets: []
    })
    expect(out).toBe('नमस्ते मेन वाणी बोल रहा हूँ kal milte hai.')
  })

  it('handles special characters safely in dictionary entries', () => {
    const out = cleanTranscript('i love node.js and typescript', {
      removeFillers: true,
      dictionary: [{ id: 'd1', wrong: 'node.js', right: 'Node.js' }],
      snippets: []
    })
    expect(out).toBe('I love Node.js and typescript')
  })

  it('expands exact snippet triggers ignoring trailing punctuation and case', () => {
    const out = cleanTranscript('My calendar?', {
      removeFillers: true,
      dictionary: [],
      snippets: [{ id: 's1', trigger: 'my calendar', expansion: 'https://cal.example.com' }]
    })
    expect(out).toBe('https://cal.example.com')
  })

  it('does not expand snippet triggers inside a longer sentence', () => {
    const out = cleanTranscript('please check my calendar tomorrow', {
      removeFillers: true,
      dictionary: [],
      snippets: [{ id: 's1', trigger: 'my calendar', expansion: 'https://cal.example.com' }]
    })
    expect(out).toBe('Please check my calendar tomorrow')
  })

  it('collapses repeated punctuation and leading commas', () => {
    const out = cleanTranscript(', , hello ,, world !!', {
      removeFillers: true,
      dictionary: [],
      snippets: []
    })
    expect(out).toBe('Hello, world!')
  })

  it('returns empty string for empty input', () => {
    expect(
      cleanTranscript('   ', { removeFillers: true, dictionary: [], snippets: [] })
    ).toBe('')
  })

  it('transliterates Devanagari Hindi to natural Romanized Hinglish', () => {
    const out = cleanTranscript('कल सुबह दस बजे मीटिंग है.', {
      removeFillers: true,
      romanizeHindi: true,
      dictionary: [],
      snippets: []
    })
    expect(out).toBe('Kal subah das baje meeting hai.')
  })

  it('keeps English intact while Romanizing mixed Hinglish sentences', () => {
    const out = cleanTranscript(
      'आज काम बहुत अच्छा रहा, I finished the frontend roadmap and sent the अपडेट.',
      {
        removeFillers: true,
        romanizeHindi: true,
        dictionary: [],
        snippets: []
      }
    )
    expect(out).toBe(
      'Aaj kaam bahut accha raha, I finished the frontend roadmap and sent the update.'
    )
  })

  it('handles English self-corrections cleanly without inventing words', () => {
    const out = cleanTranscript('Meet on Tuesday, no wait, Wednesday.', {
      removeFillers: true,
      smartCleanup: true,
      dictionary: [],
      snippets: []
    })
    expect(out).toBe('Meet on Wednesday.')
  })

  it('handles Hinglish self-corrections cleanly', () => {
    const out = cleanTranscript('कल नहीं sorry परसो मिलते हैं.', {
      removeFillers: true,
      smartCleanup: true,
      romanizeHindi: true,
      dictionary: [],
      snippets: []
    })
    expect(out).toBe('Parso milte hain.')
  })

  it('formats explicit spoken lists without turning normal prose into bullets', () => {
    const listOut = cleanTranscript('list: milk, eggs and bread.', {
      removeFillers: true,
      smartCleanup: true,
      dictionary: [],
      snippets: []
    })
    expect(listOut).toBe('- Milk\n- Eggs\n- Bread')

    const proseOut = cleanTranscript('I need milk and eggs tomorrow.', {
      removeFillers: true,
      smartCleanup: true,
      dictionary: [],
      snippets: []
    })
    expect(proseOut).toBe('I need milk and eggs tomorrow.')
  })
})
