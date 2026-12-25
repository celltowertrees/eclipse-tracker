import { useStore } from '../store'

export function locateUser(onStatus?: (msg: string | null) => void, onLocated?: () => void) {
  if (!('geolocation' in navigator)) {
    onStatus?.('Geolocation is not supported in this browser.')
    return
  }
  onStatus?.(null)
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude: lat, longitude: lon } = pos.coords
      const { setPin, flyTo } = useStore.getState()
      setPin({ lat, lon, label: 'My location' })
      flyTo(lat, lon, 6)
      onLocated?.()
    },
    () => {
      onStatus?.('Location permission denied.')
    },
    { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
  )
}
