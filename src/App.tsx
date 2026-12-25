import { useEffect, useState } from 'react'
import type { EclipseKind } from './astro/catalog'
import type { KindFilter } from './components/EclipseSelect'
import Globe from './components/Globe'
import LegendPopover from './components/LegendPopover'
import MobileSheet from './components/MobileSheet'
import Sidebar from './components/Sidebar'
import Timeline from './components/Timeline'
import { useStore } from './store'

function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 820px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 820px)')
    const onChange = () => setMobile(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return mobile
}

export default function App() {
  const isMobile = useIsMobile()
  const [panelOpen, setPanelOpen] = useState(true)
  const [kinds, setKinds] = useState<KindFilter>({ T: true, A: true, H: true })

  useEffect(() => {
    void useStore.getState().init()
  }, [])

  const toggleKind = (k: EclipseKind) => {
    setKinds((prev) => {
      const next = { ...prev, [k]: !prev[k] }
      // Never leave all filters off.
      if (!next.T && !next.A && !next.H) return prev
      return next
    })
  }

  return (
    <div className="app">
      <main className="stage">
        <Globe isMobile={isMobile} panelOpen={panelOpen} />
        {isMobile ? (
          <MobileSheet kinds={kinds} onToggleKind={toggleKind} />
        ) : (
          <>
            <Sidebar
              open={panelOpen}
              onToggleOpen={() => setPanelOpen((v) => !v)}
              kinds={kinds}
              onToggleKind={toggleKind}
            />
            <Timeline panelOpen={panelOpen} />
            <LegendPopover />
          </>
        )}
      </main>
    </div>
  )
}
