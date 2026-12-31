import { clipboard, systemPreferences } from 'electron'
import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

/**
 * Reliable universal text injector for macOS:
 * 1. Snapshot current clipboard text
 * 2. Write cleaned transcript to clipboard
 * 3. Post Cmd+V via System Events (handles Unicode, Devanagari & multiline lists cleanly)
 * 4. Restore previous clipboard after a short delay
 */
export async function injectText(
  text: string,
  options: { autoPaste: boolean; restoreClipboard: boolean }
): Promise<{ pasted: boolean; reason?: string }> {
  const prevText = clipboard.readText()
  clipboard.writeText(text)

  if (!options.autoPaste) {
    return { pasted: false, reason: 'copied-only' }
  }

  if (process.platform === 'darwin') {
    const trusted = systemPreferences.isTrustedAccessibilityClient(false)
    if (!trusted) {
      return { pasted: false, reason: 'accessibility-missing' }
    }

    try {
      await execFileAsync('osascript', [
        '-e',
        'tell application "System Events" to keystroke "v" using command down'
      ])
    } catch (err) {
      return {
        pasted: false,
        reason: err instanceof Error ? err.message : 'paste-failed'
      }
    }
  }

  if (options.restoreClipboard) {
    setTimeout(() => {
      if (clipboard.readText() === text) {
        clipboard.writeText(prevText)
      }
    }, 180)
  }

  return { pasted: true }
}
