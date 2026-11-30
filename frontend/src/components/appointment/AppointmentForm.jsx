import { useCallback, useEffect, useMemo, useState } from 'react'
import { useToast } from '../../hooks/useToast.js'
import { useApiChange } from '../../hooks/useApiChange.js'
import OtpVerifyModal from '../ui/OtpVerifyModal.jsx'
import BookingCalendar from './BookingCalendar.jsx'
import {
  createAppointment,
  fetchClosedDates,
  fetchSlots,
  updateAppointment,
} from '../../services/appointments.js'
import { setVisibleInterval } from '../../utils/visibleInterval.js'

/**
 * New-schema appointment kinds
 *   visit - 10 minutes, 1 customer per slot
 *   pickup - 10 minutes, up to 5 customers per slot
 */
const APPOINT_TYPE = { VISIT: 'VISIT', PICKUP: 'PICKUP' }
const TYPE_LABEL = { VISIT: 'Store Visit', PICKUP: 'Order Pickup' }
const TYPE_RULES = {
  VISIT: { minutes: 10, capacity: 1 },
  PICKUP: { minutes: 10, capacity: 5 },
}

/** A slot is a 10-minute block; the earliest selectable one is now + 30 min. */
const LEAD_MS = 30 * 60 * 1000
const SLOT_MS = 10 * 60 * 1000

function formatClock(value) {
  const match = String(value || '').match(/(\d{1,2}):(\d{2})/)
  if (!match) return String(value || '')
  const hour = Number(match[1])
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? 'PM' : 'AM'}`
}

function slotStart(slot) {
  return slot.slot_start ?? slot.start_time ?? slot.start ?? slot.time ?? slot.slot_time ?? ''
}

/**
 * The slot grid keeps the two stored kinds (CLAIM / VISIT) while the form
 * speaks VISIT / PICKUP, so the two vocabularies are aligned here before
 * comparing: CLAIM and PICKUP are the same pickup slot.
 */
function kindOf(type) {
  const kind = String(type || '').toUpperCase()
  return kind === 'CLAIM' || kind === 'PICKUP' ? 'PICKUP' : 'VISIT'
}

/** A slot is bookable only when an employee is prescheduled for it. */
function slotOpen(slot) {
  if (slot.available === false || slot.is_available === false) return false
  if (slot.open === false || slot.full === true) return false
  if (slot.emp_id === null || slot.employee === false) return false
  const booked = Number(slot.booked ?? slot.taken ?? slot.reserved ?? slot.used ?? 0)
  const capacity = Number(slot.capacity ?? slot.limit ?? 0)
  return !(capacity > 0 && booked >= capacity)
}

function slotReason(slot) {
  return slot.reason || slot.disabled_reason || 'Fully booked'
}

function todayISO() {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** "YYYY-MM-DD HH:MM" for the picked day + clock time. */
function stampOf(date, clock) {
  return /^\d{4}-\d{2}-\d{2} /.test(clock) ? clock : `${date} ${clock}`
}

/**
 * Format a "YYYY-MM-DD HH:MM" stamp into a human-readable string.
 * e.g. "Mon, Oct 26 · 8:30 AM"
 */
function formatStampLabel(stamp) {
  if (!stamp) return ''
  const d = new Date(String(stamp).replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return stamp
  const weekday = d.toLocaleDateString('en-US', { weekday: 'short' })
  const month   = d.toLocaleDateString('en-US', { month: 'short' })
  const day     = d.getDate()
  const time    = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  return `${weekday}, ${month} ${day} · ${time}`
}

/** True while the slot start is still at least 30 minutes away. */
function isSelectable(stamp) {
  const start = new Date(stamp.replace(' ', 'T'))
  return !Number.isNaN(start.getTime()) && start.getTime() - Date.now() >= LEAD_MS
}

/**
 * The one and only appointment booking form (directive 26).
 *
 * Mounted from the /book page (DOMAIN 21/22) - which the checkout pickup
 * branch also routes through (FLOW-CHECKOUT-04) - so both flows pick their
 * slot through the same api_appoint endpoints and can never disagree on the
 * slot rules.
 *
 * Flow: choose type (visit|pickup) -> pick a date -> pick a 10-minute
 * slot (only where an employee is prescheduled, >= 30 minutes out) ->
 * save (status upcoming + unique QR issued server-side). FLOW-BOOK_APP-05:
 * the save itself is gated - the server answers 428 OTP_REQUIRED until the
 * phone code is cleared, and the form then raises the shared OTP sheet and
 * replays the booking once it verifies.
 * With `collectOnly` the last step is skipped: the slot is handed back to
 * the caller and saved by the backend together with the order instead.
 *
 * Props:
 *   type        - 'VISIT' | 'PICKUP' preset, or null to let the customer pick
 *   custId      - owning customer (required)
 *   reschedule  - existing appointment to edit instead of create
 *   title       - heading override
 *   required    - checkout mode: the form is the slot gate
 *   collectOnly - checkout pickup mode (FLOW-CHECKOUT-06): the form only
 *                 COLLECTS date + slot and hands them to onSuccess; nothing
 *                 is POSTed to /appoint/create because the checkout
 *                 transaction creates the appointment with the order
 *   onSuccess   - called with the saved/collected slot (appoint_start)
 *   onCancel    - called when the form is dismissed
 */
export default function AppointmentForm({
  type = null,
  custId,
  reschedule = null,
  title,
  required = false,
  collectOnly = false,
  // Full-page booking: calendar and time slots side by side on wider screens.
  wide = false,
  onSuccess,
  onCancel,
}) {
  const { showToast } = useToast()
  // A stored appointment may carry the backend kind CLAIM / VISIT while the
  // form speaks PICKUP / VISIT - fold CLAIM onto PICKUP so the rule tables,
  // labels and the posted `appoint_type` stay consistent.
  const [appointType, setAppointType] = useState(
    kindOf(reschedule?.type || type) === 'PICKUP' ? APPOINT_TYPE.PICKUP : APPOINT_TYPE.VISIT
  )
  // The caller fixing the kind (reschedule or a one-way booking) hides the
  // toggle; it never changes during the form's life, so no state is needed.
  const typeLocked = Boolean(reschedule?.type || type)
  const [date, setDate] = useState(reschedule?.dateISO || '')
  const [slots, setSlots] = useState([])
  const [slot, setSlot] = useState('')
  const [slotsError, setSlotsError] = useState('')
  // Holidays / suspensions the store manager blacked out (GET /appoint/closed-dates)
  const [closedDates, setClosedDates] = useState([])
  useEffect(() => {
    let alive = true
    fetchClosedDates().then((rows) => alive && setClosedDates(rows))
    return () => {
      alive = false
    }
  }, [])
  const closedReason = closedDates.find((row) => row.date === date)?.reason || ''
  const [booking, setBooking] = useState(false)

  // FLOW-BOOK_APP-05: the server asks for the phone code only when the
  // booking itself is refused with a 428, so the sheet is driven by that
  // answer instead of a local "step".
  const [otpOpen, setOtpOpen] = useState(false)

  const rules = TYPE_RULES[appointType] || TYPE_RULES.VISIT

  /** GET /appoint/slots for the picked day. */
  const loadSlots = useCallback(async () => {
    if (!date) {
      setSlots([])
      return
    }
    try {
      const rows = await fetchSlots(date)
      setSlots(Array.isArray(rows) ? rows : [])
      setSlotsError('')
    } catch (err) {
      setSlots([])
      setSlotsError(err?.message || 'Unable to load time slots right now.')
    }
  }, [date])

  // Picking a day resets the selection; while the grid is open it re-polls so a
  // slot flips to "unavailable" the moment it fills up (REQ-SC-04). A realtime
  // ping (REQ-EMP_SCHED-02: a schedule change, or another customer booking the
  // same block) re-reads the grid at once instead of waiting for the 5s poll.
  const version = useApiChange(['appoint', 'shifts'])

  useEffect(() => {
    setSlot('')
    loadSlots()
    if (!date) return undefined
    // A booking by someone else pings `appoint` and re-reads at once.
    return setVisibleInterval(loadSlots, 30000)
  }, [date, loadSlots, version])

  // Slots arrive as "YYYY-MM-DD HH:MM"; a bare "HH:MM" gets the picked date.
  const slotStamp = stampOf(date, slot)

  // Only slots for the selected appointment type and at least 30 minutes from now may be selected.
  // Deduplicate and aggregate multiple slot records for the same start time.
  const selectableSlots = useMemo(() => {
    const byTime = new Map()

    for (const s of slots) {
      if (!s) continue
      // Align appointment types (CLAIM / PICKUP vs VISIT)
      if (s.type && kindOf(s.type) !== kindOf(appointType)) {
        continue
      }

      const time = slotStart(s)
      if (!time) continue

      const stamp = stampOf(date, time)
      if (!isSelectable(stamp)) continue

      const normTime = time.includes(' ') ? time.split(' ')[1] : time

      if (!byTime.has(normTime)) {
        byTime.set(normTime, { ...s, time: normTime })
      } else {
        const existing = byTime.get(normTime)
        // Combine availability: open if either is open, mine if either is customer's booking
        const isMine = existing.mine === true || s.mine === true
        const isOpen = (!isMine && (slotOpen(existing) || slotOpen(s)))
        byTime.set(normTime, {
          ...existing,
          ...s,
          time: normTime,
          mine: isMine,
          available: isOpen,
          booked: Math.max(Number(existing.booked || 0), Number(s.booked || 0)),
          capacity: Math.max(Number(existing.capacity || 0), Number(s.capacity || 0)),
          reason: isOpen ? null : (s.reason || existing.reason || 'Fully booked'),
        })
      }
    }

    return Array.from(byTime.values()).sort((a, b) => {
      const timeA = slotStart(a)
      const timeB = slotStart(b)
      return timeA.localeCompare(timeB)
    })
  }, [slots, date, appointType])

  const handleBook = async () => {
    if (booking) return
    if (!custId) {
      showToast('Sign in to book an appointment.', 'error')
      return
    }
    if (!date || !slot) {
      showToast('Please pick a date and a time slot first.', 'error')
      return
    }

    setBooking(true)
    const payload = {
      appoint_start: slotStamp,
      appoint_end: new Date(
        new Date(slotStamp.replace(' ', 'T')).getTime() + SLOT_MS
      )
        .toISOString()
        .replace('T', ' ')
        .slice(0, 16),
      appoint_type: String(appointType).toLowerCase(),
    }

    try {
      // Two modes: the standalone booking posts to the api_appoint endpoints
      // (POST create / PUT reschedule); the checkout pickup flow only
      // collects the slot - FLOW-CHECKOUT-06 - because CheckoutAPI creates
      // the appointment inside the order transaction.
      const res = collectOnly
        ? { data: { ...payload } }
        : reschedule
        ? await updateAppointment(reschedule.id, payload)
        : await createAppointment({ cust_id: custId, ...payload })
      const saved = {
        ...payload,
        ...(res?.data || {}),
        appoint_id: res?.data?.appoint_id ?? reschedule?.id,
      }
      showToast(
        collectOnly
          ? 'Pickup slot selected.'
          : reschedule
          ? 'Appointment updated successfully.'
          : 'Appointment created successfully.',
        'success'
      )
      setSlot('')
      if (!collectOnly) await loadSlots()
      onSuccess?.(saved)
    } catch (err) {
      if (err?.status === 428) {
        // FLOW-BOOK_APP-05: the booking is refused until the phone code is
        // cleared - raise the sheet; `handleOtpVerified` replays this save.
        setOtpOpen(true)
        return
      }
      showToast(
        err?.message ||
          (reschedule
            ? 'Failed to update appointment. Please try again.'
            : 'Failed to create appointment. Please try again.'),
        'error'
      )
    } finally {
      setBooking(false)
    }
  }

  // The code cleared: close the sheet and send the booking again, now that
  // the server holds the verification (it lasts ten minutes).
  const handleOtpVerified = async () => {
    setOtpOpen(false)
    await handleBook()
  }

  return (
    <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-3">
      <div>
        <h2 className="text-base font-semibold text-slate-900 tracking-tight">
          {title ||
            (reschedule
              ? `Reschedule ${TYPE_LABEL[appointType]}`
              : `Book ${/^[AEIOU]/i.test(TYPE_LABEL[appointType]) ? 'an' : 'a'} ${TYPE_LABEL[appointType]}`)}
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed mt-0.5">
          {TYPE_LABEL[appointType]} slots are {rules.minutes} minutes long, up to{' '}
          {rules.capacity} {rules.capacity === 1 ? 'person' : 'people'} per slot.
        </p>
        {reschedule && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="mt-1.5 text-xs font-semibold text-brand-orange hover:underline cursor-pointer"
          >
            ← Keep my current slot
          </button>
        )}
      </div>

      {/* Step 1: appointment type (visit | pickup) */}
      {!typeLocked && (
        <div>
          <span className="text-xs font-semibold text-slate-600">Appointment type</span>
          <div className="grid grid-cols-2 gap-2 mt-1">
            {[APPOINT_TYPE.VISIT, APPOINT_TYPE.PICKUP].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setAppointType(t)
                  setSlot('')
                }}
                className={`py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  appointType === t
                    ? 'bg-brand-orange text-white border-brand-orange'
                    : 'bg-white text-gray-700 border-slate-200 hover:border-brand-orange'
                }`}
              >
                {TYPE_LABEL[t]}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={wide ? 'grid gap-4 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] md:gap-6 md:items-start' : 'space-y-3'}>
      <div className="space-y-1.5">
        <span className="text-xs font-semibold text-slate-600 block">Date</span>
        <BookingCalendar
          value={date}
          min={todayISO()}
          closedDates={closedDates}
          onChange={setDate}
          className={wide ? 'max-w-xs md:max-w-none' : 'max-w-xs'}
        />
      </div>

      <div className="space-y-3 min-w-0">

      {date && closedReason && (
        <p className="text-xs text-slate-700 bg-slate-100 rounded-lg p-2.5">
          The store is closed on this day ({closedReason}). Please pick another date.
        </p>
      )}

      {slotsError && (
        <p className="text-xs text-red-500 bg-red-50 rounded-lg p-2">{slotsError}</p>
      )}
      {!date && (
        <p className={`text-xs text-slate-500 bg-slate-50 rounded-lg p-2.5 ${wide ? 'md:mt-6' : ''}`}>
          Pick a date to see the available time slots.
        </p>
      )}
      {date && !slotsError && slots.length === 0 && (
        <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-2.5">
          No slots are open for this date yet. Try another date.
        </p>
      )}

      {selectableSlots.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-600 block">Available Time Slots</span>
          <div className={`${wide ? 'max-h-52 md:max-h-[19.5rem]' : 'max-h-60'} overflow-y-auto pr-1 -mr-1 overscroll-contain rounded-lg`}>
            <div className={`grid grid-cols-3 gap-2 ${wide ? 'sm:grid-cols-4 md:grid-cols-3 lg:grid-cols-4' : 'sm:grid-cols-4'}`}>
              {selectableSlots.map((s, index) => {
                const time = slotStart(s)
                const mine = s.mine === true
                const open = !mine && (!s.type || kindOf(s.type) === kindOf(appointType)) && slotOpen(s)
                const active = open && slot === time
                return (
                  <button
                    key={time || `slot-${index}`}
                    type="button"
                    disabled={!open}
                    title={mine ? 'Your booking' : open ? formatClock(time) : slotReason(s)}
                    onClick={() => open && setSlot(time)}
                    className={`min-h-[2.75rem] py-1.5 flex flex-col items-center justify-center rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-brand-orange text-white border-brand-orange shadow-sm'
                        : mine
                          ? 'bg-orange-50 text-brand-orange border-orange-200 cursor-not-allowed'
                          : open
                            ? 'bg-white text-gray-700 border-slate-200 hover:border-brand-orange cursor-pointer'
                            : 'bg-slate-100 text-slate-400 border-slate-100 cursor-not-allowed line-through'
                    }`}
                  >
                    {formatClock(time) || `Slot ${index + 1}`}
                    {mine ? (
                      <span className="block text-[10px] font-normal no-underline">Your booking</span>
                    ) : !open ? (
                      <span className="block text-[10px] font-normal no-underline">{slotReason(s)}</span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      </div>
      </div>

      {/* FLOW-BOOK_APP-05: the phone code the server asks for before saving */}
      <OtpVerifyModal
        isOpen={otpOpen}
        purpose="appointment"
        title="Confirm your booking"
        onClose={() => setOtpOpen(false)}
        onVerified={handleOtpVerified}
      />

      <button
        type="button"
        disabled={booking || !slot}
        onClick={handleBook}
        className="w-full h-11 rounded-lg bg-brand-orange hover:bg-brand-orange-dark text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        {booking ? (
          <>
            <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
            </svg>
            Saving…
          </>
        ) : slot ? (
          <>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            {reschedule ? 'Reschedule' : 'Book'} · {formatStampLabel(slotStamp)}
          </>
        ) : (
          'Select a time slot to book'
        )}
      </button>

      {required && !slot && (
        <p className="text-[11px] text-slate-500 text-center">A time slot is required to continue.</p>
      )}
    </div>
  )
}
