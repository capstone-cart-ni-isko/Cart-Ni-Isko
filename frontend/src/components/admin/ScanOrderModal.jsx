import Modal from '../ui/Modal.jsx'
import Button from '../ui/Button.jsx'
import StatusPill from './StatusPill.jsx'
import { formatPrice } from '../ui/PriceTag.jsx'
import { getImageUrl } from '../../utils/imageUtils.js'
import { parseDate, paymentMethodLabel, titleCaseStatus } from '../../services/dashboard.js'

const KIND_LABEL = { pickup: 'Store pickup', delivery: 'Courier delivery', visit: 'Store visit' }

function slotLabel(appointment) {
  const start = parseDate(appointment?.start)
  if (!start) return null
  const end = parseDate(appointment?.end)
  const day = start.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  const time = (d) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return `${day} · ${time(start)}${end ? ` – ${time(end)}` : ''}`
}

function Row({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-3 text-xs">
      <span className="text-[var(--muted)] shrink-0">{label}</span>
      <span className="font-semibold text-[var(--ink)] text-right min-w-0 break-words">{children}</span>
    </div>
  )
}

/**
 * What a scanned code belongs to, shown before anything is handed over. Staff
 * check the customer and the items, then confirm; nothing changes until then.
 */
export default function ScanOrderModal({ isOpen, loading, error, preview, confirming, onConfirm, onClose }) {
  const isVisit = preview?.kind === 'visit'
  const initials = String(preview?.customer?.name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')
  const slot = slotLabel(preview?.appointment)
  const items = preview?.items || []
  const confirmLabel = isVisit ? 'Check in visit' : preview?.kind === 'delivery' ? 'Confirm hand-over' : 'Confirm claim'

  return (
    <Modal
      isOpen={isOpen}
      onClose={confirming ? undefined : onClose}
      closeOnBackdrop={!confirming}
      title={
        loading
          ? 'Checking code…'
          : error
          ? 'Code not recognised'
          : isVisit
          ? 'Store visit'
          : `Order #${preview?.ord_id ?? ''}`
      }
      subtitle={!loading && !error && preview ? KIND_LABEL[preview.kind] : undefined}
      size="wide"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={confirming}>
            {error || (preview && !preview.claimable) ? 'Close' : 'Cancel'}
          </Button>
          {!loading && !error && preview?.claimable && (
            <Button variant="primary" onClick={onConfirm} disabled={confirming}>
              {confirming ? 'Saving…' : confirmLabel}
            </Button>
          )}
        </>
      }
    >
      {loading ? (
        <div className="space-y-3 animate-pulse" aria-busy="true">
          <div className="h-16 rounded-xl bg-[var(--surface-2)]" />
          <div className="h-12 rounded-xl bg-[var(--surface-2)]" />
          <div className="h-12 rounded-xl bg-[var(--surface-2)]" />
        </div>
      ) : error ? (
        <p className="text-sm text-[var(--ink)] leading-relaxed">{error}</p>
      ) : preview ? (
        <div className="space-y-4">
          {!preview.claimable && preview.reason && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300" role="alert">
              {preview.reason}
            </p>
          )}

          {/* Who is collecting: compare with the person and their ID. */}
          <div className="flex items-center gap-3 rounded-xl border border-[var(--line)] p-3.5">
            {preview.customer?.avatar ? (
              <img src={getImageUrl(preview.customer.avatar)} alt="" className="w-12 h-12 rounded-full object-cover shrink-0 border border-[var(--line)]" />
            ) : (
              <span className="w-12 h-12 rounded-full bg-orange-500/10 text-brand-orange font-bold flex items-center justify-center shrink-0">
                {initials || '?'}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--ink)] truncate">{preview.customer?.name}</p>
              <p className="text-xs text-[var(--muted)] truncate">
                {[preview.customer?.type && titleCaseStatus(preview.customer.type), preview.customer?.college]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className="text-xs text-[var(--muted)] truncate">
                {[preview.customer?.phone, preview.customer?.email].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--line)] p-3.5">
            {!isVisit && (
              <Row label="Status">
                <StatusPill status={titleCaseStatus(preview.ord_status)} />
              </Row>
            )}
            {slot && <Row label={isVisit ? 'Visit slot' : 'Claim window'}>{slot}</Row>}
            {preview.delivery_address && <Row label="Deliver to">{preview.delivery_address}</Row>}
            {!isVisit && (
              <>
                <Row label="Order total">{formatPrice(preview.ord_amount)}</Row>
                <Row label="Payment">
                  {preview.pay_received > 0
                    ? `Paid · ${paymentMethodLabel(preview.pay_method || 'paymongo')}`
                    : 'Not paid'}
                </Row>
              </>
            )}
          </div>

          {items.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                Items to hand over ({items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0)})
              </p>
              <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
                {items.map((item, idx) => (
                  <li key={`${item.name}-${idx}`} className="flex items-center gap-3 p-3">
                    <img
                      src={getImageUrl(item.image)}
                      alt=""
                      className="w-11 h-11 rounded-lg bg-[var(--surface-2)] object-contain p-0.5 border border-[var(--line)] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[var(--ink)] truncate">{item.name}</p>
                      {item.variation && <p className="text-xs text-[var(--muted)] truncate">{item.variation}</p>}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-black text-[var(--ink)]">×{item.qty}</p>
                      <p className="text-[11px] text-[var(--muted)]">{formatPrice(item.amount)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  )
}
