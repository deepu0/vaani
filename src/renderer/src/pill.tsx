import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Check, AlertCircle } from 'lucide-react'
import type { PillStatePayload } from '@shared/types'
import './styles.css'

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

function PillView() {
  const [state, setState] = useState<PillStatePayload>({
    status: 'listening',
    message: 'Listening…',
    level: 0
  })
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    return window.vaani.onPillState((next) => {
      setState((prev) => {
        if (next.status === 'listening' && prev.status !== 'listening') {
          setElapsed(0)
        }
        return next
      })
    })
  }, [])

  useEffect(() => {
    if (state.status !== 'listening') return
    const id = setInterval(() => setElapsed((t) => t + 1), 1000)
    return () => clearInterval(id)
  }, [state.status])

  const level = Math.min(1, Math.max(0, state.level ?? 0))
  const barScales = [0.45, 0.85, 1.0, 0.72, 0.5]

  return (
    <div className="pill-shell">
      <div className={`pill pill-${state.status}`}>
        {state.status === 'listening' && (
          <>
            <span className="pill-dot" />
            <div className="pill-bars" aria-hidden="true">
              {barScales.map((scale, i) => {
                const h = Math.max(5, Math.round(5 + level * 16 * scale))
                return <span key={i} className="pill-bar" style={{ height: `${h}px` }} />
              })}
            </div>
            {state.previewText ? (
              <span className="pill-preview">{state.previewText}</span>
            ) : (
              <span className="pill-timer">{formatTimer(elapsed)}</span>
            )}
          </>
        )}

        {state.status === 'transcribing' && (
          <>
            <span className="pill-spinner" />
            <span className="pill-label">{state.message ?? 'Transcribing…'}</span>
          </>
        )}

        {state.status === 'done' && (
          <>
            <span className="pill-icon pill-icon-ok">
              <Check size={12} strokeWidth={3} />
            </span>
            <span className="pill-label">{state.message ?? 'Pasted'}</span>
          </>
        )}

        {state.status === 'error' && (
          <>
            <span className="pill-icon pill-icon-err">
              <AlertCircle size={12} strokeWidth={2.5} />
            </span>
            <span className="pill-label">{state.message ?? 'Error'}</span>
          </>
        )}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<PillView />)
