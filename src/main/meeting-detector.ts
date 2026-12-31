import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

const MEETING_APPS = [
  'zoom.us',
  'Microsoft Teams',
  'Webex',
  'FaceTime',
  'Google Meet'
]

export interface MeetingDetectEvent {
  appName: string
  detectedAt: number
}

/**
 * Lightweight, privacy-friendly macOS meeting detector.
 * Polls running processes for common meeting apps when enabled.
 * Never auto-records — only emits a prompt event for user opt-in.
 */
export class MeetingDetector {
  private timer: NodeJS.Timeout | null = null
  private lastNotifiedApp: string | null = null
  private lastNotifiedAt = 0

  start(onDetected: (ev: MeetingDetectEvent) => void): void {
    if (this.timer || process.platform !== 'darwin') return
    this.timer = setInterval(() => {
      void this.check(onDetected)
    }, 15000)
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  private async check(onDetected: (ev: MeetingDetectEvent) => void): Promise<void> {
    try {
      const { stdout } = await execFileAsync('ps', ['-axo', 'comm='])
      const found = MEETING_APPS.find((appName) => stdout.includes(appName))
      if (!found) {
        this.lastNotifiedApp = null
        return
      }
      const now = Date.now()
      // Notify at most once every 30 minutes per app
      if (this.lastNotifiedApp === found && now - this.lastNotifiedAt < 30 * 60 * 1000) {
        return
      }
      this.lastNotifiedApp = found
      this.lastNotifiedAt = now
      onDetected({ appName: found, detectedAt: now })
    } catch {
      // ignore transient errors
    }
  }
}
