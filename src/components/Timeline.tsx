import { useEffect } from 'react'
import { tToUtcMs } from '../astro/besselian'
import { greatestT } from '../astro/catalog'
import { utcTime } from '../lib/format'
import { useStore } from '../store'
import { PauseIcon, PlayIcon } from './Icons'

const SPEEDS = [60, 300, 600, 1800] as const
const MAX_FRAME_DT_MS = 100

interface TimelineProps {
  embedded?: boolean
  panelOpen?: boolean
}

export default function Timeline({ embedded = false, panelOpen = true }: TimelineProps) {
  const selected = useStore((s) => s.selected)
  const range = useStore((s) => s.geometry?.penumbraRange ?? null)
  const umbra = useStore((s) => s.geometry?.umbraRange ?? null)
  const error = useStore((s) => s.error)
  const t = useStore((s) => s.t)
  const playing = useStore((s) => s.playing)
  const speed = useStore((s) => s.speed)
  const setT = useStore((s) => s.setT)
  const setPlaying = useStore((s) => s.setPlaying)
  const setSpeed = useStore((s) => s.setSpeed)
  const select = useStore((s) => s.select)
  const init = useStore((s) => s.init)

  useEffect(() => {
    if (!playing || !range) return
    let last = performance.now()
    let raf = requestAnimationFrame(function tick(now) {
      const dtMs = Math.min(MAX_FRAME_DT_MS, Math.max(0, now - last))
      last = now
      const dtHours = (dtMs / 1000) * (useStore.getState().speed / 3600)
      let next = useStore.getState().t + dtHours
      if (next > range[1]) next = range[0]
      setT(next)
      raf = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(raf)
  }, [playing, range, setT])

  useEffect(() => {
    if (embedded) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.code !== 'Space' || ev.repeat) return
      const tag = (ev.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return
      ev.preventDefault()
      const state = useStore.getState()
      const r = state.geometry?.penumbraRange
      if (!r) return
      if (!state.playing && state.t >= r[1] - 1e-3) state.setT(r[0])
      state.setPlaying(!state.playing)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [embedded])

  const cls = embedded ? 'timeline timeline--embedded' : `timeline${panelOpen ? ' timeline--offset' : ''}`

  if (error && !range) {
    return (
      <div className={`${cls} timeline--loading`} role="alert">
        <span>{error}</span>
        <button type="button" className="btn btn--subtle btn--xs" onClick={() => void (selected ? select(selected.id) : init())}>
          Retry
        </button>
      </div>
    )
  }

  if (!selected || !range) {
    return (
      <div className={`${cls} timeline--loading`}>
        <span className="spinner" aria-hidden="true" />
        Computing path…
      </div>
    )
  }

  const e = selected.elements
  const tGreatest = greatestT(selected)
  const pct = (x: number) => `${Math.max(0, Math.min(100, ((x - range[0]) / (range[1] - range[0])) * 100))}%`
  const nextSpeed = () => {
    const i = SPEEDS.indexOf(speed as (typeof SPEEDS)[number])
    setSpeed(SPEEDS[(i + 1) % SPEEDS.length])
  }

  return (
    <div className={cls}>
      <button
        type="button"
        className="timeline__play"
        onClick={() => {
          if (!playing && t >= range[1] - 1e-3) setT(range[0])
          setPlaying(!playing)
        }}
        aria-label={playing ? 'Pause shadow animation' : 'Play shadow animation'}
      >
        {playing ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
      </button>

      <div className="timeline__track">
        <div className="timeline__top">
          <div className="timeline__clock">
            <strong>{utcTime(tToUtcMs(e, t))}</strong>
            <span className="timeline__tz">UTC</span>
          </div>
          <button type="button" className="timeline__greatest" onClick={() => setT(tGreatest)} title="Jump to greatest eclipse">
            Peak {utcTime(tToUtcMs(e, tGreatest))}
          </button>
        </div>

        <div className="timeline__slider">
          {umbra && (
            <div
              className={`timeline__umbra timeline__umbra--${selected.kind}`}
              style={{ left: pct(umbra[0]), width: `calc(${pct(umbra[1])} - ${pct(umbra[0])})` }}
            />
          )}
          <span className="timeline__peak-tick" style={{ left: pct(tGreatest) }} aria-hidden="true" />
          <input
            type="range"
            min={range[0]}
            max={range[1]}
            step={1 / 3600}
            value={Math.min(range[1], Math.max(range[0], t))}
            onChange={(ev) => setT(Number(ev.target.value))}
            aria-label="Eclipse time"
          />
        </div>

        {!embedded && (
          <div className="timeline__ends">
            <span>{utcTime(tToUtcMs(e, range[0]))}</span>
            <span>{utcTime(tToUtcMs(e, range[1]))}</span>
          </div>
        )}
      </div>

      <button
        type="button"
        className="timeline__speed"
        onClick={nextSpeed}
        aria-label={`Playback speed ${speed}x, click to change`}
        title="Change playback speed"
      >
        {speed}×
      </button>
    </div>
  )
}
