import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../hooks/useAuth.js'
import { useApiChange } from '../hooks/useApiChange.js'
import AppShell from '../components/layout/AppShell.jsx'
import { apiErrorMessage } from '../hooks/useApi.js'
import AppointmentForm from '../components/appointment/AppointmentForm.jsx'
import AppointmentCard from '../components/appointment/AppointmentCard.jsx'
import AppointmentDetailsModal from '../components/appointment/AppointmentDetailsModal.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import SkeletonBlock from '../components/ui/SkeletonBlock.jsx'
import ConfirmModal from '../components/ui/ConfirmModal.jsx'
import ClaimQrModal from '../components/appointment/ClaimQrModal.jsx'
import {
  APPOINT_TYPE,
  fetchAppointments,
  SLOT_RULES,
  updateAppointment,
} from '../services/appointments.js'
import { fetchOrder } from '../services/orders.js'
import { parseDate as parseDateTime } from '../services/dashboard.js'
import { variationText } from '../utils/variation.js'

const STORE = {
  location: 'Tindahan ni Isko – Main Campus',
  subLocation: 'Bicol University, Main Campus',
}

/** The customer appointment status filters, in the order the ribbon expects. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'done', label: 'Complete' },
  { id: 'absent', label: 'No Show' },
  { id: 'cancelled', label: 'Cancelled' },
]

/** How many cards render before "Load more" - keeps long lists instant. */
const PAGE_SIZE = 20

/* ── Slot / date formatting: the live slot is appoint_start → appoint_end ── */

function clockOf(value) {
  const parsed = parseDateTime(value)
  if (parsed) {
    return parsed.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  }
  const match = String(value || '').match(/(\d{1,2}):(\d{2})/)
  if (!match) return String(value || '')
  const hour = Number(match[1])
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? 'PM' : 'AM'}`
}

/**
 * "9:00 AM – 9:30 AM" from the live slot itself (appoint_start/appoint_end);
 * when only the start is known it falls back to the type's duration
 * (VISIT 10 / CLAIM 30 min).
 */
function timeRange(start, end, type) {
  const first = clockOf(start)
  if (!first) return 'To be confirmed'
  if (end) return `${first} – ${clockOf(end)}`

  const parsed = parseDateTime(start)
  if (parsed) {
    const length = (SLOT_RULES[type] || SLOT_RULES.VISIT).minutes
    return `${first} – ${clockOf(new Date(parsed.getTime() + length * 60_000))}`
  }

  const clock = String(start).match(/(\d{1,2}):(\d{2})/)
  if (!clock) return first
  const minutes = Number(clock[1]) * 60 + Number(clock[2])
  const length = (SLOT_RULES[type] || SLOT_RULES.VISIT).minutes
  const stamp = (total) =>
    clockOf(`${Math.floor(total / 60) % 24}:${String(total % 60).padStart(2, '0')}`)
  return `${first} – ${stamp(minutes + length)}`
}

function todayISO() {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function parseDate(value) {
  const dateOnly = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const day = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : parseDateTime(value)
  if (!day) return { iso: '', date: 'To be scheduled', dayOfWeek: '' }
  const pad = (part) => String(part).padStart(2, '0')
  const iso = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
  return {
    iso,
    date: day.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    dayOfWeek: day.toLocaleDateString('en-US', { weekday: 'long' }),
  }
}

/** Last moment the booking is still valid: its start, or end of day. */
function endMoment(value) {
  const dateOnly = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (dateOnly) {
    const endOfDay = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    endOfDay.setHours(23, 59)
    return endOfDay
  }
  const moment = parseDateTime(value)
  if (moment) return moment
  const day = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!day) return null
  const fallback = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
  const clock = String(value).match(/(\d{1,2}):(\d{2})/)
  if (clock) fallback.setHours(Number(clock[1]), Number(clock[2]))
  else fallback.setHours(23, 59)
  return fallback
}

/**
 * One live appointment row: `appoint_start`/`appoint_end` hold the slot
 * (there is no `appoint_date` or `appoint_desc`), `appoint_status` is the
 * stored state and `ord_id`/`ord_status` come from /appoint/display's pickup
 * join. The status pill falls back to deriving from `appoint_closed` + the
 * slot clock when the stored value is missing.
 */
function mapAppointment(row, order) {
  const start = row.appoint_start ?? ''
  const end = row.appoint_end ?? ''
  const type = String(row.appoint_type || 'VISIT').toUpperCase()
  const closed = Boolean(row.appoint_closed)
  const ends = endMoment(end || start)
  const expired = ends ? ends.getTime() < Date.now() : false

  const raw = String(row.appoint_status ?? row.status ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
  let status = 'upcoming'
  if (raw.includes('cancel')) status = 'cancelled'
  else if (raw.includes('absent') || raw.includes('no show')) status = 'absent'
  else if (closed || ['complete', 'claimed', 'closed', 'done'].some((value) => raw.includes(value))) {
    status = 'done'
  } else if (expired) status = 'cancelled'

  const { iso, date, dayOfWeek } = parseDate(start)
  const orderItems = order?.items || []
  const items = orderItems.map((entry) => {
    const prodvar = entry.prodvar || null
    const variant = variationText(entry)
    return {
      name: entry.product?.prod_name || entry.product?.name || entry.prod_name || 'Item',
      details: [`Qty ${entry.qty ?? entry.item_qty ?? 1}`, variant].filter(Boolean).join(' · '),
      image: prodvar?.prodvar_pic || entry.product?.main_image || null,
    }
  })
  const qtyTotal = orderItems.reduce(
    (sum, entry) => sum + Number(entry.qty ?? entry.item_qty ?? 0),
    0
  )

  return {
    id: row.appoint_id ?? row.id,
    orderId: row.ord_id ?? row.order_id ?? null,
    ordStatus: String(row.ord_status ?? order?.ord_status ?? '')
      .trim()
      .toLowerCase(),
    // What the order's pickup needs (choose / rebook / change, changes left).
    orderRaw: order
      ? {
          pickup_needs_slot: order.pickup_needs_slot,
          pickup_slot_missed: order.pickup_slot_missed,
          pickup_rebooks_left: order.pickup_rebooks_left,
        }
      : null,
    type,
    status,
    isToday: Boolean(iso) && iso === todayISO(),
    dateISO: iso,
    date,
    dayOfWeek,
    startISO: start || null,
    endISO: end || null,
    time: start ? timeRange(start, end, type) : 'To be confirmed',
    desc: '',
    qr: row.appoint_qr || '',
    itemCount: qtyTotal || items.length || 1,
    items,
    ...STORE,
  }
}

/*
  Cache: the last list per customer and filter, kept for the session, so
  coming back to this page (or to a filter already seen) paints at once and
  refreshes quietly in the background instead of showing a loader again.
*/
const CACHE_PREFIX = 'appointments-cache:v2:'
const memoryCache = new Map()

function cacheKey(custId, filter) {
  return `${CACHE_PREFIX}${custId}:${filter}`
}

function readListCache(custId, filter) {
  if (!custId) return null
  const key = cacheKey(custId, filter)
  if (memoryCache.has(key)) return memoryCache.get(key)
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (Array.isArray(stored)) {
      memoryCache.set(key, stored)
      return stored
    }
  } catch {
    /* unreadable: fetch fresh */
  }
  return null
}

function writeListCache(custId, filter, list) {
  if (!custId) return
  const key = cacheKey(custId, filter)
  memoryCache.set(key, list)
  try {
    sessionStorage.setItem(key, JSON.stringify(list))
  } catch {
    /* storage full or blocked: memory still has it */
  }
}

/** GET /appoint/display?status=..., then the order behind each claim (PICKUP link). */
async function loadAppointments({ custId, status }) {
  if (!custId) return []
  const rows = await fetchAppointments({ cust_id: custId, status })
  const list = Array.isArray(rows) ? rows : []

  const orderIds = [...new Set(list.map((r) => r.ord_id ?? r.order_id).filter(Boolean))].slice(0, 12)
  const orders = await Promise.all(orderIds.map((oid) => fetchOrder(oid).catch(() => null)))
  const byId = {}
  orderIds.forEach((oid, index) => {
    if (orders[index]) byId[String(oid)] = orders[index]
  })

  return list.map((row) => mapAppointment(row, byId[String(row.ord_id ?? row.order_id)]))
}

function sortAppointments(appointments, status) {
  return appointments
    .map((appointment, index) => ({ appointment, index }))
    .sort((left, right) => {
      const a = left.appointment
      const b = right.appointment
      const aUpcoming = a.status === 'upcoming'
      const bUpcoming = b.status === 'upcoming'

      if (status === 'all' && aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1

      const direction = status === 'upcoming' || (status === 'all' && aUpcoming) ? 1 : -1
      const aTime = Date.parse(String(a.startISO || '').replace(' ', 'T')) || 0
      const bTime = Date.parse(String(b.startISO || '').replace(' ', 'T')) || 0
      return (aTime - bTime) * direction || left.index - right.index
    })
    .map(({ appointment }) => appointment)
}

function Appointments() {
  const { currentUser } = useAuth()
  const custId = currentUser?.cust_id ?? currentUser?.id ?? null

  const [filter, setFilter] = useState('upcoming')
  const [list, setList] = useState([])
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [loading, setLoading] = useState(true) // first paint → skeleton
  const [switching, setSwitching] = useState(false) // pill switch → spinner
  const [error, setError] = useState('')
  const [form, setForm] = useState(null) // null | 'new' | appointment
  const [viewing, setViewing] = useState(null)
  // FLOW-MANAGE_BOOKED-05/06: cancelling is confirmed through the shared dialog.
  const [cancelTarget, setCancelTarget] = useState(null)
  // FLOW-ORD_CLAIM-01: the appointment whose appoint_qr is shown for staff to scan
  const [qrTarget, setQrTarget] = useState(null)
  const alive = useRef(true)
  const formRef = useRef(null)
  const firstRun = useRef(true)
  const requestId = useRef(0)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current
    if (!custId) {
      setList([])
      setLoading(false)
      setSwitching(false)
      return
    }

    const first = firstRun.current
    firstRun.current = false
    // A cached list paints at once; the request below refreshes it quietly.
    const cached = readListCache(custId, filter)
    if (cached) {
      setList(cached)
      setLoading(false)
      setSwitching(false)
    } else if (first) setLoading(true)
    else setSwitching(true)
    setError('')

    try {
      const rows = await loadAppointments({ custId, status: filter })
      if (!alive.current || currentRequest !== requestId.current) return
      const sorted = sortAppointments(rows, filter)
      setList(sorted)
      writeListCache(custId, filter, sorted)
    } catch (err) {
      if (!alive.current || currentRequest !== requestId.current) return
      setError(
        apiErrorMessage(
          err,
          first
            ? 'Failed to load appointments. Please try again.'
            : 'Failed to filter appointments. Please try again.'
        )
      )
    } finally {
      if (alive.current && currentRequest === requestId.current) {
        setLoading(false)
        setSwitching(false)
      }
    }
  }, [custId, filter])

  // Realtime (REQ-MANAGE_BOOKED-02): staff marking an appointment done or
  // cancelling it on the counter flips this list at once instead of only on the
  // next visit (this screen has no poll of its own).
  const version = useApiChange(['appoint', 'orders', 'checkout'])

  useEffect(() => {
    setLimit(PAGE_SIZE)
    load()
  }, [load, version])

  // A card's Reschedule / Book again opens the form at the top of the page:
  // bring it into view so the tap visibly does something.
  useEffect(() => {
    if (form) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [form])

  const refresh = useCallback(() => load(), [load])
  const startAdd = useCallback(() => setForm('new'), [])
  const startEdit = useCallback((appt) => {
    setViewing(null)
    setForm(appt)
  }, [])
  const closeForm = useCallback(() => setForm(null), [])

  // FLOW-MANAGE_BOOKED-05/06: the customer cancels through the list; the
  // backend flips `appoint_status` to `cancelled` and deletes the QR code.
  // The confirmation itself is the shared dialog (no window.confirm, no \n).
  const handleCancel = useCallback((appt) => {
    if (!appt) return
    setViewing(null)
    setCancelTarget(appt)
  }, [])

  const confirmCancel = useCallback(async () => {
    const appt = cancelTarget
    setCancelTarget(null)
    if (!appt) return
    try {
      await updateAppointment(appt.id, { appoint_status: 'cancelled' })
      setViewing(null)
      setForm(null)
      refresh()
    } catch (err) {
      setError(
        apiErrorMessage(err, 'Failed to cancel the appointment. Please try again.')
      )
    }
  }, [cancelTarget, refresh])

  const cards = list.slice(0, limit)
  const selectFilter = (nextFilter) => {
    if (nextFilter === filter) return
    requestId.current += 1
    const cached = readListCache(custId, nextFilter)
    setList(cached || [])
    setError('')
    setSwitching(!cached)
    setFilter(nextFilter)
  }

  return (
    <AppShell>
      <PageHeader
        title="My Appointments"
        subtitle="Your pickup schedule and store visits. Arrive at the campus store at your designated slot."
        backTo="/home"
      />
      {/* Same frame as the bag and checkout: the list on the left, the
          "Add Appointment" action kept in view on the right (lg). Below lg
          the action comes first, as before. */}
      <div className="max-w-6xl mx-auto w-full px-4 md:px-0 py-4 md:py-2 pb-28 lg:pb-16 animate-fade-in space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-6 lg:items-start">
        {/* The booking side: the action, and the form it opens right under it.
            Not sticky while the form is open - it is taller than the screen. */}
        <aside ref={formRef} className={`scroll-mt-20 lg:col-start-2 lg:row-start-1 space-y-4 min-w-0 ${form ? '' : 'lg:sticky lg:top-20'}`}>
          {/* Top action: mounts <AppointmentForm/> */}
          <button
            type="button"
            onClick={() => (form === 'new' ? closeForm() : startAdd())}
            aria-expanded={form === 'new'}
            className="add-appointment-cta w-full min-h-24 lg:min-h-40 px-5 py-5 lg:px-6 lg:py-6 flex items-center lg:items-start lg:flex-col-reverse justify-between gap-4 rounded-2xl bg-gradient-to-r lg:bg-gradient-to-br from-[#FF7A1A] via-[#FF6600] to-[#FF8C33] text-white text-left cursor-pointer transition-transform active:scale-[0.99] shadow-2xs"
          >
            <span className="min-w-0">
              <span className="block text-lg font-semibold">Add Appointment</span>
              <span className="block text-sm font-medium text-white/85 leading-snug mt-1">
                Reserve a 10-minute store visit or an order pickup slot.
              </span>
            </span>
            <span className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className={`w-5 h-5 transition-transform ${form ? 'rotate-45' : ''}`}>
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
          </button>

          {/* This page always books a VISIT; Checkout is the only CLAIM caller. */}
          {form && (
            <AppointmentForm
              key={form === 'new' ? 'new' : `edit-${form.id}`}
              type={APPOINT_TYPE.VISIT}
              custId={custId}
              reschedule={form === 'new' ? null : form}
              onSuccess={() => {
                closeForm()
                refresh()
              }}
              onCancel={closeForm}
            />
          )}
        </aside>

        <div className="lg:col-start-1 lg:row-start-1 space-y-4 min-w-0">
          {/* Filter row: the list follows the selected appointment status. */}
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs p-5 md:p-6">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Filter by status</h2>
            <div className="flex gap-2 overflow-x-auto scrollbar-none">
              {FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectFilter(id)}
                  aria-pressed={filter === id}
                  className={`h-9 px-4 rounded-full text-sm font-semibold shrink-0 transition-colors cursor-pointer ${
                    filter === id
                      ? 'bg-brand-orange text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* A failed refresh keeps the last good list on screen under this note */}
          {error && list.length > 0 && (
            <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
              {error}
            </p>
          )}

          {/* Data list */}
          {loading ? (
            <Skeleton />
          ) : switching ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white shadow-2xs px-4 py-10 text-sm font-semibold text-slate-500" role="status">
              <span className="w-4 h-4 rounded-full border-2 border-slate-300 border-t-brand-orange animate-spin" />
              Loading appointments…
            </div>
          ) : error && list.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-500">{error}</p>
              <button
                type="button"
                onClick={refresh}
                className="h-9 px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Try again
              </button>
            </div>
          ) : list.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs p-10 text-center">
              <p className="text-sm font-semibold text-slate-500">No appointments found</p>
            </div>
          ) : (
            <div className="space-y-4">
              {cards.map((appt) => (
                <AppointmentCard
                  key={appt.id}
                  appointment={appt}
                  onView={() => setViewing(appt)}
                  onReschedule={startEdit}
                  onBookAgain={startAdd}
                  onChanged={refresh}
                  onCancel={handleCancel}
                  onShowQr={setQrTarget}
                />
              ))}

              {list.length > cards.length && (
                <button
                  type="button"
                  onClick={() => setLimit(limit + PAGE_SIZE)}
                  className="w-full h-10 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Load more ({list.length - cards.length} left)
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <AppointmentDetailsModal
        appointment={viewing}
        onClose={() => setViewing(null)}
        onEdit={() => startEdit(viewing)}
        onCancel={handleCancel}
      />

      {/* FLOW-MANAGE_BOOKED-05/06: shared confirmation before cancelling. */}
      <ConfirmModal
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={confirmCancel}
        title={cancelTarget ? `Cancel appointment #${cancelTarget.id}?` : 'Cancel appointment?'}
        message="Your slot will be freed up. This cannot be undone."
        confirmText="Cancel appointment"
        cancelText="Keep appointment"
        isDestructive
      />

      {/* The claim pass: staff scan it at the counter (POST /tracking/scan
          is employee-only for pickups), the customer only presents it. */}
      <ClaimQrModal
        code={qrTarget?.qr || null}
        orderId={qrTarget?.orderId}
        appointmentId={qrTarget?.id}
        onClose={() => setQrTarget(null)}
      />
    </AppShell>
  )
}

/** Placeholder cards shown while the first list request is in flight. */
function Skeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading appointments</span>
      {[0, 1, 2].map((row) => (
        <div key={row} className="bg-white dark:bg-[var(--surface)] rounded-2xl p-5 md:p-6 border border-slate-200/80 dark:border-[var(--line)] shadow-2xs space-y-3 animate-pulse" aria-hidden="true">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2 flex-1">
              <SkeletonBlock className="h-3 w-20 rounded-full" />
              <SkeletonBlock className="h-3.5 w-32 rounded-full" />
            </div>
            <SkeletonBlock className="h-8 w-24 rounded-full" />
          </div>
          <SkeletonBlock className="h-2 w-full rounded-full" />
          <SkeletonBlock className="h-8 w-full rounded-xl" />
        </div>
      ))}
    </div>
  )
}

export default Appointments
