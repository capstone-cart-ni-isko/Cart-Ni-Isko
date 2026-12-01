import { useState } from 'react'
import { useToast } from '../../hooks/useToast.js'
import { decideRefund } from '../../services/orders.js'
import LoadingSpinner from '../ui/LoadingSpinner.jsx'

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/**
 * Admin review of a customer's refund request (product defect). Approving
 * refunds through PayMongo (sandbox: a recorded test refund); if PayMongo
 * fails, the admin can record a refund made another way. Rejecting needs a
 * reason, which the customer is told.
 */
export default function RefundReviewPanel({ raw, onDecided }) {
  const { showToast } = useToast()
  const [result, setResult] = useState(null)
  const request = result?.refund_request || raw?.refund_request || null
  const paid = Number(raw?.pay_received ?? 0)
  const [amount, setAmount] = useState(() => String(request?.amount ?? paid ?? ''))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [gatewayFailed, setGatewayFailed] = useState(false)

  if (!request) return null

  const decide = async (decision, manual = false) => {
    setError('')
    if (decision === 'reject' && note.trim().length < 5) {
      setError('Write the reason the customer will see (at least 5 characters).')
      return
    }
    const value = Number(amount)
    if (decision === 'approve' && (!(value > 0) || value > paid)) {
      setError(`Enter an amount above ₱0 and no more than ${peso(paid)}.`)
      return
    }
    setBusy(manual ? 'manual' : decision)
    try {
      const order = await decideRefund({
        refundId: request.refund_id,
        decision,
        note: note.trim(),
        amount: decision === 'approve' ? value : null,
        manual,
      })
      setResult(order)
      setGatewayFailed(false)
      showToast(decision === 'approve' ? 'Refund approved.' : 'Refund request rejected.', 'success')
      onDecided?.()
    } catch (err) {
      if (err?.payload?.code === 'GATEWAY_REFUND_FAILED') setGatewayFailed(true)
      setError(err?.message || 'The decision could not be saved.')
    } finally {
      setBusy('')
    }
  }

  const pending = request.status === 'pending'
  const tone = {
    pending: 'border-orange-200 bg-orange-50/60 dark:bg-orange-950/20 dark:border-orange-900/50',
    approved: 'border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/20 dark:border-emerald-900/50',
    rejected: 'border-rose-200 bg-rose-50/60 dark:bg-rose-950/20 dark:border-rose-900/50',
  }[request.status] || ''

  return (
    <section className={`rounded-2xl border p-4 space-y-3 ${tone}`} aria-label="Refund request">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--ink)]">Refund request · {request.reason_label || 'Product defect'}</h4>
        <span className="text-2xs font-semibold text-[var(--muted)]">{formatDateTime(request.created)}</span>
      </div>
      <p className="text-xs text-[var(--ink-2)] leading-relaxed whitespace-pre-line break-words">“{request.details}”</p>

      {pending ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-3">
            <label className="block">
              <span className="block text-2xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">Refund amount</span>
              <span className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 h-9">
                <span className="text-xs text-[var(--muted)]">₱</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  max={paid}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-transparent text-xs font-semibold outline-none"
                  aria-label="Refund amount"
                />
              </span>
              <span className="block text-2xs text-[var(--muted)] mt-1">Paid: {peso(paid)}</span>
            </label>
            <label className="block">
              <span className="block text-2xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">Note to customer</span>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 300))}
                placeholder="Required when rejecting (e.g. no defect found on inspection)"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-xs resize-none outline-none focus:border-brand-orange"
              />
            </label>
          </div>

          {error && <p className="text-xs font-semibold text-rose-600" role="alert">{error}</p>}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => decide('reject')}
              disabled={Boolean(busy)}
              className="btn btn--secondary h-9 px-4 text-xs"
            >
              {busy === 'reject' ? <LoadingSpinner size={14} /> : 'Reject'}
            </button>
            {gatewayFailed && (
              <button
                type="button"
                onClick={() => decide('approve', true)}
                disabled={Boolean(busy)}
                className="btn btn--secondary h-9 px-4 text-xs"
              >
                {busy === 'manual' ? <LoadingSpinner size={14} /> : 'Record as refunded manually'}
              </button>
            )}
            <button
              type="button"
              onClick={() => decide('approve')}
              disabled={Boolean(busy)}
              className="btn btn--primary h-9 px-4 text-xs"
            >
              {busy === 'approve' ? <LoadingSpinner size={14} /> : 'Approve & refund'}
            </button>
          </div>
          <p className="text-2xs text-[var(--muted)]">
            {request.reason === 'overpayment'
              ? 'Check the payment record and refund only the excess. The order keeps its status.'
              : 'Approving refunds through PayMongo (test mode: no real money moves) and marks the order Refunded.'}
          </p>
        </div>
      ) : (
        <p className="text-xs font-semibold text-[var(--ink-2)]">
          {request.status === 'approved'
            ? `Approved ${formatDateTime(request.decided)} · ${peso(request.amount)} refunded${request.ref && request.ref !== 'manual' ? ` · PayMongo ${request.ref}` : ' (recorded manually)'}`
            : `Rejected ${formatDateTime(request.decided)}${request.note ? ` · ${request.note}` : ''}`}
        </p>
      )}
    </section>
  )
}
