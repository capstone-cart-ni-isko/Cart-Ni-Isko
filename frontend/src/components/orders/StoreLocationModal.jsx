import { lazy, Suspense } from 'react'
import Modal from '../ui/Modal.jsx'
import Button from '../ui/Button.jsx'
import LoadingSpinner from '../ui/LoadingSpinner.jsx'
import { STORE_LOCATION, STORE_MAPS_URL } from '../../data/storeLocation.js'

// The map library is loaded only when someone opens the map.
const StoreMap = lazy(() => import('./StoreMap.jsx'))

/**
 * The fulfillment box on an order: for a pickup order it becomes a button that
 * opens the map; for a delivery it stays a plain box.
 */
export function PickupLocationBox({ clickable, onOpen, className = '', children }) {
  if (!clickable) return <div className={className}>{children}</div>
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Show ${STORE_LOCATION.name} on a map`}
      className={`${className} w-full text-left cursor-pointer transition-colors hover:border-brand-orange/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/40`}
    >
      {children}
      <span className="self-center shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-brand-orange">
        View map
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5" aria-hidden="true">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </span>
    </button>
  )
}

/** Popup showing where pickup orders are claimed. */
export default function StoreLocationModal({ isOpen, onClose }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Pickup location"
      subtitle={STORE_LOCATION.name}
      size="wide"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <a
            href={STORE_MAPS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn--primary inline-flex items-center gap-1.5"
          >
            Open in Google Maps
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-3.5 h-3.5" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
          </a>
        </>
      }
    >
      <div className="space-y-3">
        <div className="h-64 sm:h-80 w-full overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface-2)] isolate">
          {isOpen && (
            <Suspense
              fallback={
                <div className="h-full w-full flex items-center justify-center">
                  <LoadingSpinner />
                </div>
              }
            >
              <StoreMap />
            </Suspense>
          )}
        </div>
        <p className="text-sm text-[var(--ink)] leading-relaxed">{STORE_LOCATION.address}</p>
      </div>
    </Modal>
  )
}
