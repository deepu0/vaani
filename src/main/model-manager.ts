import { app } from 'electron'
import { createWriteStream, existsSync, mkdirSync, renameSync, unlinkSync } from 'fs'
import { join } from 'path'
import { MODEL_PACKS } from '@shared/models'
import type { ModelDownloadProgress, ModelPack } from '@shared/types'

export class ModelManager {
  readonly modelsDir: string

  constructor() {
    this.modelsDir = join(app.getPath('userData'), 'models')
    mkdirSync(this.modelsDir, { recursive: true })
  }

  listModels(): Array<ModelPack & { installed: boolean; localPath?: string }> {
    return MODEL_PACKS.map((pack) => {
      const localPath = join(this.modelsDir, pack.filename)
      const installed = existsSync(localPath)
      return { ...pack, installed, localPath: installed ? localPath : undefined }
    })
  }

  getLocalPath(modelId: string): string | undefined {
    const pack = MODEL_PACKS.find((p) => p.id === modelId)
    if (!pack) return undefined
    const filePath = join(this.modelsDir, pack.filename)
    return existsSync(filePath) ? filePath : undefined
  }

  async downloadModel(
    modelId: string,
    onProgress: (progress: ModelDownloadProgress) => void
  ): Promise<{ ok: boolean; error?: string }> {
    const pack = MODEL_PACKS.find((p) => p.id === modelId)
    if (!pack) return { ok: false, error: `Unknown model pack: ${modelId}` }

    const destPath = join(this.modelsDir, pack.filename)
    const tmpPath = `${destPath}.part`

    try {
      const res = await fetch(pack.downloadUrl, { redirect: 'follow' })
      if (!res.ok || !res.body) {
        return { ok: false, error: `Download failed (${res.status} ${res.statusText})` }
      }

      const totalBytes = Number(res.headers.get('content-length')) || pack.sizeBytes
      let receivedBytes = 0

      const fileStream = createWriteStream(tmpPath)
      const reader = res.body.getReader()

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        receivedBytes += value.byteLength
        fileStream.write(Buffer.from(value))
        onProgress({
          modelId,
          receivedBytes,
          totalBytes,
          percent: Math.min(100, Math.round((receivedBytes / totalBytes) * 100))
        })
      }

      await new Promise<void>((resolve, reject) => {
        fileStream.end(() => resolve())
        fileStream.on('error', reject)
      })

      renameSync(tmpPath, destPath)
      return { ok: true }
    } catch (err) {
      if (existsSync(tmpPath)) {
        try {
          unlinkSync(tmpPath)
        } catch {
          // ignore cleanup failure
        }
      }
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  deleteModel(modelId: string): { ok: boolean } {
    const pack = MODEL_PACKS.find((p) => p.id === modelId)
    if (!pack) return { ok: false }
    const filePath = join(this.modelsDir, pack.filename)
    if (existsSync(filePath)) {
      unlinkSync(filePath)
    }
    return { ok: true }
  }
}
