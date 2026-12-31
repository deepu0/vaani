import { BrowserWindow, screen } from 'electron'
import { join } from 'path'

const PILL_WIDTH = 460
const PILL_HEIGHT = 76

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 980,
    height: 680,
    minWidth: 780,
    minHeight: 540,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#FAF9F6',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/index.html`)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

export function positionPillOnActiveDisplay(pill: BrowserWindow): void {
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const { x, y, width, height } = display.workArea
  pill.setBounds({
    x: Math.round(x + (width - PILL_WIDTH) / 2),
    y: Math.round(y + height - PILL_HEIGHT - 18),
    width: PILL_WIDTH,
    height: PILL_HEIGHT
  })
}

export function createPillWindow(): BrowserWindow {
  const pill = new BrowserWindow({
    width: PILL_WIDTH,
    height: PILL_HEIGHT,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  pill.setAlwaysOnTop(true, 'floating')
  pill.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  positionPillOnActiveDisplay(pill)

  if (process.env.ELECTRON_RENDERER_URL) {
    pill.loadURL(`${process.env.ELECTRON_RENDERER_URL}/pill.html`)
  } else {
    pill.loadFile(join(__dirname, '../renderer/pill.html'))
  }

  return pill
}
