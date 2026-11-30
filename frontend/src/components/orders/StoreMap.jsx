import { useEffect } from 'react'
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { STORE_LOCATION } from '../../data/storeLocation.js'

/** A map opened inside a popup measures itself before the popup has its size. */
function FixSize() {
  const map = useMap()
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 250)
    return () => clearTimeout(timer)
  }, [map])
  return null
}

/** The pickup store on a map (OpenStreetMap, same tiles as the rider map). */
export default function StoreMap() {
  const center = [STORE_LOCATION.lat, STORE_LOCATION.lng]
  return (
    <MapContainer center={center} zoom={17} scrollWheelZoom={false} className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <CircleMarker
        center={center}
        radius={10}
        pathOptions={{ color: '#fff', weight: 3, fillColor: '#FF6600', fillOpacity: 1 }}
      >
        <Tooltip direction="top" offset={[0, -10]} permanent>
          {STORE_LOCATION.name}
        </Tooltip>
      </CircleMarker>
      <FixSize />
    </MapContainer>
  )
}
