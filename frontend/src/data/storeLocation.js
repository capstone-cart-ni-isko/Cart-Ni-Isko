import { STORE } from '../utils/riderSimulation.js'

/**
 * Where customers claim pickup orders. One place for the name, address and
 * map pin, so every screen shows the same location.
 *
 * The pin reuses the store coordinates the courier and rider map already use
 * (VITE_STORE_LAT / VITE_STORE_LNG, backend LALAMOVE_STORE_LAT / _LNG).
 */
export const STORE_LOCATION = {
  name: 'Tindahan ni Isko',
  building: 'Bicol University Student Union Center Building (BU-SUC)',
  address:
    'Bicol University Student Union Center Building (BU-SUC) 1st Floor, Daraga, Albay, Bicol Region, Philippines',
  short: 'BU Student Union Center (BU-SUC), 1st Floor',
  lat: STORE.lat,
  lng: STORE.lng,
}

/** One-line pickup label used on order cards and details. */
export const STORE_PICKUP_LABEL = `${STORE_LOCATION.name} · ${STORE_LOCATION.short}`

/** Opens the pin in Google Maps (app on phones, website elsewhere). */
export const STORE_MAPS_URL = `https://www.google.com/maps/search/?api=1&query=${STORE_LOCATION.lat},${STORE_LOCATION.lng}`
