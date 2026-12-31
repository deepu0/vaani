import { app } from 'electron'
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { existsSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

export interface StreamCallbacks {
  onPartial: (text: string) => void
  onCommit: (text: string) => void
  onError: (error: string) => void
}

export interface StreamHandle {
  push: (pcm16: Buffer) => void
  finish: () => Promise<void>
  kill: () => void
}

export interface AsrResult {
  ok: boolean
  text?: string
  lang?: string
  confidence?: number
  error?: string
}

export interface AutoPackOption {
  lang: string
  modelPath: string
}

/**
 * Bridges Electron main process to the local `vaani-asr` Rust sidecar
 * wrapping Telegram's `dkaraush/tinyasr` engine (+ `tinylid` auto-detect).
 */
export class AsrBridge {
  getBinaryPath(): string {
    const binName = process.platform === 'win32' ? 'vaani-asr.exe' : 'vaani-asr'
    const packagedPath = join(process.resourcesPath, 'bin', binName)
    if (existsSync(packagedPath)) return packagedPath
    const devPath = join(app.getAppPath(), 'resources', 'bin', binName)
    return devPath
  }

  getVadPath(): string {
    const packagedPath = join(process.resourcesPath, 'bin', 'silero_vad.onnx.gz')
    if (existsSync(packagedPath)) return packagedPath
    return join(app.getAppPath(), 'resources', 'bin', 'silero_vad.onnx.gz')
  }

  getLidPath(): string {
    const packagedPath = join(process.resourcesPath, 'bin', 'tinylid.bin.gz')
    if (existsSync(packagedPath)) return packagedPath
    return join(app.getAppPath(), 'resources', 'bin', 'tinylid.bin.gz')
  }

  isReady(): boolean {
    return existsSync(this.getBinaryPath()) && existsSync(this.getVadPath())
  }

  hasAutoDetect(): boolean {
    return existsSync(this.getLidPath())
  }

  async transcribePcm(
    pcmBuffer: Buffer,
    modelPath: string,
    sampleRate = 16000,
    lang?: string
  ): Promise<AsrResult> {
    const bin = this.getBinaryPath()
    const vad = this.getVadPath()
    if (!existsSync(bin) || !existsSync(vad)) {
      return {
        ok: false,
        error: 'TinyASR engine binary not built yet. Run `pnpm build:sidecar`.'
      }
    }
    if (!existsSync(modelPath)) {
      return {
        ok: false,
        error: 'Selected language pack is not downloaded yet.'
      }
    }

    const args = ['--model', modelPath, '--vad', vad]
    if (lang) args.push('--lang', lang)
    return this.runSidecar(pcmBuffer, sampleRate, args)
  }

  async transcribeAuto(
    pcmBuffer: Buffer,
    packs: AutoPackOption[],
    sampleRate = 16000
  ): Promise<AsrResult> {
    const bin = this.getBinaryPath()
    const vad = this.getVadPath()
    const lid = this.getLidPath()
    if (!existsSync(bin) || !existsSync(vad)) {
      return {
        ok: false,
        error: 'TinyASR engine binary not built yet. Run `pnpm build:sidecar`.'
      }
    }
    if (packs.length === 0) {
      return { ok: false, error: 'Download at least one language pack first.' }
    }
    if (packs.length === 1 || !existsSync(lid)) {
      return this.transcribePcm(pcmBuffer, packs[0].modelPath, sampleRate, packs[0].lang)
    }

    const args = ['--vad', vad, '--lid', lid]
    for (const p of packs) {
      args.push('--pack', `${p.lang}=${p.modelPath}`)
    }
    return this.runSidecar(pcmBuffer, sampleRate, args)
  }

  startStream(modelPath: string, lang: string | undefined, cb: StreamCallbacks): StreamHandle | null {
    const bin = this.getBinaryPath()
    const vad = this.getVadPath()
    if (!existsSync(bin) || !existsSync(vad) || !existsSync(modelPath)) {
      return null
    }

    const args = ['--stream', '--vad', vad, '--model', modelPath]
    if (lang) args.push('--lang', lang)

    const child: ChildProcessWithoutNullStreams = spawn(bin, args)
    let lineBuf = ''
    let resolved = false
    let resolveDone: (() => void) | null = null
    const donePromise = new Promise<void>((resolve) => {
      resolveDone = () => {
        if (!resolved) {
          resolved = true
          resolve()
        }
      }
    })

    child.stdout.on('data', (chunk: Buffer) => {
      lineBuf += chunk.toString('utf8')
      const lines = lineBuf.split('\n')
      lineBuf = lines.pop() ?? ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        try {
          const msg = JSON.parse(trimmed) as {
            type?: string
            text?: string
            error?: string
          }
          if (msg.error) cb.onError(msg.error)
          else if (msg.type === 'partial') cb.onPartial(msg.text ?? '')
          else if (msg.type === 'commit' && msg.text) cb.onCommit(msg.text)
          else if (msg.type === 'done') resolveDone?.()
        } catch {
          // ignore malformed partial line
        }
      }
    })

    child.on('close', () => resolveDone?.())
    child.on('error', (err) => {
      cb.onError(err.message)
      resolveDone?.()
    })

    return {
      push: (pcm16: Buffer) => {
        if (!child.killed && child.stdin.writable) {
          child.stdin.write(pcm16)
        }
      },
      finish: async () => {
        if (child.stdin.writable) child.stdin.end()
        await Promise.race([
          donePromise,
          new Promise<void>((r) => setTimeout(r, 8000))
        ])
      },
      kill: () => {
        try {
          child.kill()
        } catch {
          // ignore
        }
        resolveDone?.()
      }
    }
  }

  private async runSidecar(
    pcmBuffer: Buffer,
    sampleRate: number,
    baseArgs: string[]
  ): Promise<AsrResult> {
    const bin = this.getBinaryPath()
    const tmpWav = join(tmpdir(), `vaani-${Date.now()}.wav`)
    writeFileSync(tmpWav, wrapPcm16AsWav(pcmBuffer, sampleRate))

    try {
      const { stdout } = await execFileAsync(bin, [...baseArgs, '--audio', tmpWav], {
        timeout: 60000,
        maxBuffer: 10 * 1024 * 1024
      })
      const trimmed = stdout.trim()
      if (!trimmed) return { ok: true, text: '' }
      const parsed = JSON.parse(trimmed) as {
        text?: string
        lang?: string
        confidence?: number
        error?: string
      }
      if (parsed.error) return { ok: false, error: parsed.error }
      return {
        ok: true,
        text: parsed.text ?? '',
        lang: parsed.lang,
        confidence: parsed.confidence
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    } finally {
      if (existsSync(tmpWav)) {
        try {
          unlinkSync(tmpWav)
        } catch {
          // ignore
        }
      }
    }
  }
}

function wrapPcm16AsWav(pcm16: Buffer, sampleRate: number): Buffer {
  const numChannels = 1
  const bitsPerSample = 16
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8
  const blockAlign = (numChannels * bitsPerSample) / 8
  const header = Buffer.alloc(44)

  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm16.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(numChannels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitsPerSample, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm16.length, 40)

  return Buffer.concat([header, pcm16])
}
