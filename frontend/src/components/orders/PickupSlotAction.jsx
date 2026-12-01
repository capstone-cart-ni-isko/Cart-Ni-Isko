import { useState } from 'react'
import Modal from '../ui/Modal.jsx'
import AppointmentForm from '../appointment/AppointmentForm.jsx'
import { bookPickupSlot } from '../../services/orders.js'
import { useToast } from '../../hooks/useToast.js'
import { useAuth } from '../../hooks/useAuth.js'

const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
)

/**
 * The pickup-slot action of one order, in whichever form the order needs:
 *   - a ready pre-order with no slot yet  -> "Book a pickup slot"
 *   - a missed pickup (Unclaimed)          -> "Book a new pickup slot"
 *   - an upcoming slot                     -> "Reschedule pickup"
 * Every change after the first slot counts toward the store's limit, and the
 * new slot comes with a new QR code. Renders nothing when no action applies.
 */
export default function PickupSlotAction({ orderId, raw, status, onBooked, className = '', asButton = false, buttonClassName = '' }) {
  const { showToast } = useToast()
  const { currentUser } = useAuth()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')

  const needsSlot = raw?.pickup_needs_slot === true
  // A slot that was booked and missed (No Show): book a new one, even when
  // the order itself is still processing or marked ready.
  const missed = raw?.pickup_slot_missed === true
  const left = Number.isFinite(Number(raw?.pickup_rebooks_left)) ? Number(raw.pickup_rebooks_left) : null
  const upper = String(status || '').toUpperCase()
  const unclaimed = upper === 'UNCLAIMED'
  const ready = upper === 'TO CLAIM'
  const preparing = upper === 'TO PROCESS' || upper === 'PROCESSING'

  // A pre-order still being prepared has no slot yet: say when it comes.
  if (needsSlot && preparing && !missed) {
    if (asButton) return null
    return (
      <div className={`pt-2 border-t border-[var(--line)] ${className}`}>
        <p className="text-xs text-[var(--muted)]">
          You will book your pickup slot here once your order is ready. We will notify you.
        </p>
      </div>
    )
  }

  let mode = null
  if (unclaimed || (missed && (ready || preparing))) mode = 'rebook'
  else if (needsSlot && ready) mode = 'choose'
  else if (!needsSlot && (ready || preparing)) mode = 'change'
  if (!mode) return null

  const isChange = mode !== 'choose'
  const outOfChanges = isChange && left === 0

  const copy = {
    choose: { prompt: 'Your order is ready. Book when you will pick it up.', button: 'Book a pickup slot', title: 'Book a pickup slot' },
    rebook: { prompt: 'You missed your pickup slot. Book a new one to collect your order.', button: 'Book a new pickup slot', title: 'Book a new pickup slot' },
    change: { prompt: 'Need a different pickup time?', button: 'Reschedule pickup', title: 'Reschedule pickup' },
  }[mode]

  const handleSlot = async (slot) => {
    setError('')
    try {
      const order = await bookPickupSlot(orderId, slot?.appoint_start)
      setOpen(false)
      showToast('Pickup slot booked. Use the new QR code in your order.', 'success')
      onBooked?.(order)
    } catch (err) {
      setError(err?.message || 'The pickup slot could not be saved. Please try again.')
    }
  }

  const dialog = open && (
    <Modal isOpen={open} onClose={() => setOpen(false)} title={copy.title} subtitle={`Order #${orderId}`} size="wide">
      <div className="space-y-2">
        {isChange && left !== null && (
          <p className="text-xs text-[var(--muted)]">
            {left} change{left === 1 ? '' : 's'} left. A new slot gives you a new QR code.
          </p>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <AppointmentForm
          type="PICKUP"
          custId={currentUser?.cust_id ?? currentUser?.id}
          collectOnly
          title="Pick a claim slot"
          onSuccess={handleSlot}
          onCancel={() => setOpen(false)}
        />
      </div>
    </Modal>
  )

  // Compact form for list cards: just the action (and its dialog).
  if (asButton) {
    return outOfChanges ? (
      <span
        title="You have used all your pickup changes. Contact the store to change this pickup."
        className={`${buttonClassName} opacity-60 cursor-not-allowed`}
      >
        Contact store to change
      </span>
    ) : (
      <>
        <button
          type="button"
          onClick={() => {
            setError('')
            setOpen(true)
          }}
          className={buttonClassName}
        >
          {copy.button}
        </button>
        {dialog}
      </>
    )
  }

  return (
    <div className={`pt-2 border-t border-[var(--line)] space-y-1.5 ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <span className={`text-xs ${mode === 'change' ? 'text-[var(--muted)]' : 'font-semibold text-[var(--ink)]'}`}>
          {copy.prompt}
        </span>
        {outOfChanges ? (
          <span className="text-xs font-semibold text-[var(--muted)]">Contact the store to change this pickup.</span>
        ) : (
          <button
            type="button"
            onClick={() => {
              setError('')
              setOpen(true)
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-orange/40 bg-brand-orange/10 text-brand-orange hover:bg-brand-orange/20 font-semibold text-xs transition-colors cursor-pointer"
          >
            <CalendarIcon />
            <span>{copy.button}</span>
          </button>
        )}
      </div>
      {isChange && !outOfChanges && left !== null && (
        <p className="text-[11px] text-[var(--muted)]">
          {left} change{left === 1 ? '' : 's'} left. A new slot gives you a new QR code.
        </p>
      )}

      {dialog}
    </div>
  )
}
