/**
 * Fast, 100% offline Devanagari -> Romanized Hinglish transliterator.
 * - Zero LLM, zero extra RAM, <1 ms per utterance.
 * - Leaves English words, punctuation, and numbers completely untouched.
 * - Uses natural everyday Hinglish overrides for common words + rule-based
 *   schwa deletion for all other Devanagari words.
 */

const COMMON_WORDS: Record<string, string> = {
  'है': 'hai',
  'हैं': 'hain',
  'हूँ': 'hoon',
  'हूं': 'hoon',
  'था': 'tha',
  'थी': 'thi',
  'थे': 'the',
  'मैं': 'main',
  'मेन': 'main',
  'में': 'mein',
  'नहीं': 'nahi',
  'नही': 'nahi',
  'और': 'aur',
  'क्या': 'kya',
  'क्यों': 'kyun',
  'कैसे': 'kaise',
  'कहां': 'kahan',
  'कहाँ': 'kahan',
  'भी': 'bhi',
  'तो': 'toh',
  'को': 'ko',
  'से': 'se',
  'का': 'ka',
  'के': 'ke',
  'की': 'ki',
  'पर': 'par',
  'ने': 'ne',
  'ये': 'ye',
  'यह': 'yeh',
  'वो': 'woh',
  'वह': 'woh',
  'जब': 'jab',
  'तब': 'tab',
  'अब': 'ab',
  'कब': 'kab',
  'कल': 'kal',
  'परसो': 'parso',
  'परसों': 'parso',
  'मिलते': 'milte',
  'मिलना': 'milna',
  'आज': 'aaj',
  'फिर': 'phir',
  'बहुत': 'bahut',
  'थोड़ा': 'thoda',
  'थोडा': 'thoda',
  'मेरा': 'mera',
  'मेरी': 'meri',
  'मेरे': 'mere',
  'तेरा': 'tera',
  'तेरी': 'teri',
  'तेरे': 'tere',
  'तुम्हारा': 'tumhara',
  'तुम्हारी': 'tumhari',
  'तुम्हारे': 'tumhare',
  'हमारा': 'humara',
  'हमारी': 'humari',
  'हमारे': 'humare',
  'आपका': 'aapka',
  'आपकी': 'aapki',
  'आपके': 'aapke',
  'उसका': 'uska',
  'उसकी': 'uski',
  'उसके': 'uske',
  'उसको': 'usko',
  'उसने': 'usne',
  'मुझे': 'mujhe',
  'तुझे': 'tujhe',
  'हमें': 'humein',
  'देखा': 'dekha',
  'देखो': 'dekho',
  'मन': 'man',
  'रहा': 'raha',
  'रही': 'rahi',
  'रहे': 'rahe',
  'घूमने': 'ghoomne',
  'घूमना': 'ghoomna',
  'मारा': 'mara',
  'नमस्ते': 'namaste',
  'वाणी': 'Vaani',
  'बोल': 'bol',
  'सुबह': 'subah',
  'दस': 'das',
  'बजे': 'baje',
  'मीटिंग': 'meeting',
  'अपडेट': 'update',
  'काम': 'kaam',
  'भाई': 'bhai',
  'दोस्त': 'dost',
  'यार': 'yaar',
  'ठीक': 'theek',
  'अच्छा': 'accha',
  'सही': 'sahi'
}

const VOWELS: Record<string, string> = {
  'अ': 'a',
  'आ': 'aa',
  'इ': 'i',
  'ई': 'ee',
  'उ': 'u',
  'ऊ': 'oo',
  'ऋ': 'ri',
  'ए': 'e',
  'ऐ': 'ai',
  'ओ': 'o',
  'औ': 'au',
  'ऑ': 'o',
  'ऍ': 'e'
}

const MATRAS: Record<string, string> = {
  'ा': 'a',
  'ि': 'i',
  'ी': 'i',
  'ु': 'u',
  'ू': 'oo',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
  'ॉ': 'o',
  'ॅ': 'e'
}

const CONSONANTS: Record<string, string> = {
  'क': 'k',
  'ख': 'kh',
  'ग': 'g',
  'घ': 'gh',
  'ङ': 'ng',
  'च': 'ch',
  'छ': 'chh',
  'ज': 'j',
  'झ': 'jh',
  'ञ': 'ny',
  'ट': 't',
  'ठ': 'th',
  'ड': 'd',
  'ढ': 'dh',
  'ण': 'n',
  'त': 't',
  'थ': 'th',
  'द': 'd',
  'ध': 'dh',
  'न': 'n',
  'प': 'p',
  'फ': 'ph',
  'ब': 'b',
  'भ': 'bh',
  'म': 'm',
  'य': 'y',
  'र': 'r',
  'ल': 'l',
  'ळ': 'l',
  'व': 'v',
  'श': 'sh',
  'ष': 'sh',
  'स': 's',
  'ह': 'h',
  'क़': 'q',
  'ख़': 'kh',
  'ग़': 'gh',
  'ज़': 'z',
  'ड़': 'r',
  'ढ़': 'rh',
  'फ़': 'f'
}

const VIRAMA = '्'
const NUKTA = '़'
const ANUSVARA = 'ं'
const CHANDRABINDU = 'ँ'
const VISARGA = 'ः'
const DANDA = '।'
const DOUBLE_DANDA = '॥'

function transliterateWord(word: string): string {
  const override = COMMON_WORDS[word]
  if (override) return override

  const chars = Array.from(word)
  let out = ''

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    const next = chars[i + 1]

    if (ch === DANDA || ch === DOUBLE_DANDA) {
      out += '.'
      continue
    }

    if (VOWELS[ch]) {
      out += VOWELS[ch]
      continue
    }

    // Handle consonant + optional nukta
    let consKey = ch
    let consumed = 0
    if (next === NUKTA && CONSONANTS[ch + NUKTA]) {
      consKey = ch + NUKTA
      consumed = 1
    }

    const base = CONSONANTS[consKey]
    if (base) {
      out += base
      const afterIdx = i + 1 + consumed
      const after = chars[afterIdx]

      if (after === VIRAMA) {
        // Explicit halant: suppress inherent vowel
        i = afterIdx
      } else if (after && MATRAS[after]) {
        out += MATRAS[after]
        i = afterIdx
      } else if (afterIdx < chars.length) {
        // Add inherent 'a' only when not at word end (basic schwa deletion)
        const afterNext = chars[afterIdx]
        if (afterNext !== ANUSVARA && afterNext !== CHANDRABINDU) {
          out += 'a'
        } else {
          out += 'a'
        }
        i += consumed
      } else {
        i += consumed
      }
      continue
    }

    if (ch === ANUSVARA || ch === CHANDRABINDU) {
      // 'n' before end or dental/retroflex/palatal, 'm' before labial
      const labial = next && ['प', 'फ', 'ब', 'भ', 'म'].includes(next)
      out += labial ? 'm' : 'n'
      continue
    }

    if (ch === VISARGA) {
      out += 'h'
      continue
    }

    if (MATRAS[ch]) {
      out += MATRAS[ch]
      continue
    }

    if (ch !== VIRAMA && ch !== NUKTA) {
      out += ch
    }
  }

  return out
}

/**
 * Converts Devanagari spans inside a string to Romanized Hinglish,
 * preserving English words, whitespace, and punctuation.
 */
export function transliterateDevanagariToRoman(input: string): string {
  if (!/[\u0900-\u097F]/.test(input)) return input
  return input.replace(/[\u0900-\u097F]+/g, (segment) => transliterateWord(segment))
}
