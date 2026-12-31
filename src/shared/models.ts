import type { ModelPack } from './types'

const BASE_URL = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models'

export const MODEL_PACKS: ModelPack[] = [
  {
    id: 'en-es-it-pt',
    filename: 'en-es-it-pt.tzf.gz',
    name: 'English (Global)',
    languages: ['en', 'es', 'it', 'pt'],
    sizeBytes: 32201841,
    recommended: true,
    downloadUrl: `${BASE_URL}/en-es-it-pt.tzf.gz`
  },
  {
    id: 'hi-mr-ur',
    filename: 'hi-mr-ur.tzf.gz',
    name: 'Hindi · Marathi · Urdu',
    languages: ['hi', 'mr', 'ur'],
    sizeBytes: 31845582,
    recommended: true,
    downloadUrl: `${BASE_URL}/hi-mr-ur.tzf.gz`
  },
  {
    id: 'en-ru-uk',
    filename: 'en-ru-uk.tzf.gz',
    name: 'English · Russian · Ukrainian',
    languages: ['en', 'ru', 'uk'],
    sizeBytes: 33400935,
    downloadUrl: `${BASE_URL}/en-ru-uk.tzf.gz`
  },
  {
    id: 'gu-bn-pa-si-or-as',
    filename: 'gu-bn-pa-si-or-as.tzf.gz',
    name: 'Gujarati · Bengali · Punjabi +3',
    languages: ['gu', 'bn', 'pa', 'si', 'or', 'as'],
    sizeBytes: 38290793,
    downloadUrl: `${BASE_URL}/gu-bn-pa-si-or-as.tzf.gz`
  },
  {
    id: 'ta-te-kn-ml',
    filename: 'ta-te-kn-ml.tzf.gz',
    name: 'Tamil · Telugu · Kannada · Malayalam',
    languages: ['ta', 'te', 'kn', 'ml'],
    sizeBytes: 38749394,
    downloadUrl: `${BASE_URL}/ta-te-kn-ml.tzf.gz`
  },
  {
    id: 'bn',
    filename: 'bn.tzf.gz',
    name: 'Bengali',
    languages: ['bn'],
    sizeBytes: 35834382,
    downloadUrl: `${BASE_URL}/bn.tzf.gz`
  }
]

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
