/**
 * Captures microphone audio via Web Audio API and downsamples to
 * 16 kHz mono 16-bit signed PCM for TinyASR.
 */
export class PcmAudioRecorder {
  private stream: MediaStream | null = null
  private context: AudioContext | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private processor: ScriptProcessorNode | null = null
  private chunks: Float32Array[] = []
  private startedAt = 0
  private inputSampleRate = 48000
  private lastLevelAt = 0

  async start(
    onLevel?: (level: number) => void,
    onChunk?: (pcm16: ArrayBuffer) => void
  ): Promise<void> {
    this.chunks = []
    this.lastLevelAt = 0
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true
      }
    })
    this.context = new AudioContext()
    this.inputSampleRate = this.context.sampleRate
    this.source = this.context.createMediaStreamSource(this.stream)
    this.processor = this.context.createScriptProcessor(4096, 1, 1)

    this.processor.onaudioprocess = (event) => {
      const channel = event.inputBuffer.getChannelData(0)
      const copy = new Float32Array(channel)
      this.chunks.push(copy)

      if (onChunk) {
        const down = downsampleTo16k(copy, this.inputSampleRate)
        const pcm16 = float32ToInt16(down)
        onChunk(pcm16.buffer.slice(0) as ArrayBuffer)
      }

      if (onLevel) {
        const now = performance.now()
        if (now - this.lastLevelAt >= 65) {
          this.lastLevelAt = now
          let sumSq = 0
          for (let i = 0; i < channel.length; i += 4) {
            sumSq += channel[i] * channel[i]
          }
          const rms = Math.sqrt(sumSq / (channel.length / 4))
          onLevel(Math.min(1, rms * 6.5))
        }
      }
    }

    this.source.connect(this.processor)
    this.processor.connect(this.context.destination)
    this.startedAt = Date.now()
  }

  async stop(): Promise<{ pcm: ArrayBuffer; durationMs: number }> {
    const durationMs = Math.max(0, Date.now() - this.startedAt)

    this.processor?.disconnect()
    this.source?.disconnect()
    this.stream?.getTracks().forEach((t) => t.stop())
    if (this.context && this.context.state !== 'closed') {
      await this.context.close()
    }

    this.processor = null
    this.source = null
    this.stream = null
    this.context = null

    const merged = mergeFloat32(this.chunks)
    const downsampled = downsampleTo16k(merged, this.inputSampleRate)
    const pcm16 = float32ToInt16(downsampled)
    this.chunks = []

    return { pcm: pcm16.buffer.slice(0) as ArrayBuffer, durationMs }
  }
}

function mergeFloat32(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Float32Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

function downsampleTo16k(buffer: Float32Array, inputRate: number): Float32Array {
  const targetRate = 16000
  if (inputRate === targetRate) return buffer
  const ratio = inputRate / targetRate
  const newLength = Math.round(buffer.length / ratio)
  const result = new Float32Array(newLength)
  let offsetResult = 0
  let offsetBuffer = 0
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio)
    let accum = 0
    let count = 0
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i]
      count++
    }
    result[offsetResult] = count > 0 ? accum / count : 0
    offsetResult++
    offsetBuffer = nextOffsetBuffer
  }
  return result
}

function float32ToInt16(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length)
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]))
    output[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  return output
}
