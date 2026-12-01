import { useState } from 'react'
import Modal from '../ui/Modal.jsx'
import Button from '../ui/Button.jsx'
import LoadingSpinner from '../ui/LoadingSpinner.jsx'
import { useToast } from '../../hooks/useToast.js'
import { requestRefund } from '../../services/orders.js'
import { returnRequestMailto } from '../../data/storeLocation.js'
import OrderActionRow, { ORDER_ACTION_BUTTON, ReturnIcon, MailIcon } from './OrderActionRow.jsx'

const DETAILS_MIN = 15
const DETAILS_MAX = 1000

/** The policy's refund grounds (the server decides which apply to an order). */
const REASONS = {
  defect: {
    label: 'Product defect',
    hint: 'The item was damaged or faulty when released to you (within 7 days).',
    question: 'What is wrong with the item?',
    placeholder: 'Which item, and what defect did you find? (e.g. torn seam on the left sleeve, misprinted logo)',
    note: 'Bring the item when you visit the store: the defect is checked before the refund is approved.',
    confirm: 'I confirm the item has a defect, and this is not a change of mind or a wrong size.',
  },
  overpayment: {
    label: 'Verified overpayment',
    hint: 'You were charged more than the order total.',
    question: 'How were you overpaid?',
    placeholder: 'How much did you pay, and how much should it have been? Add the payment reference if you have it.',
    note: 'The store checks your payment record and refunds only the excess.',
    confirm: 'I confirm I was charged more than the amount due for this order.',
  },
  cancellation: {
    label: 'Official cancellation',
    hint: 'Tindahan ni Isko cancelled this order after you paid.',
    question: 'Anything the store should know?',
    placeholder: 'e.g. how you would like to be contacted about the refund',
    note: 'Paid orders cancelled by the store are refunded in full.',
    confirm: 'I confirm this order was cancelled by Tindahan ni Isko.',
  },
}

function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
}

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const STATE_PILL = {
  pending: 'bg-orange-50 text-orange-700 border-orange-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
}

/**
 * Returns & Refunds on an order (customer). Policy: all sales are final once
 * confirmed and processed; refunds are only for a verified overpayment, an
 * official cancellation by the store, or a product defect validated upon
 * release. The store reviews every request.
 */
export default function RefundSection({ orderId, raw, status, onUpdated }) {
  const { showToast } = useToast()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const request = raw?.refund_request || null
  const reasons = (Array.isArray(raw?.refund_reasons) ? raw.refund_reasons : []).filter((r) => REASONS[r])
  const windowEnds = raw?.refund_window_ends
  const released = ['CLAIMED', 'RECEIVED', 'DELIVERED', 'COMPLETED'].includes(String(status || '').toUpperCase())
  if (!request && reasons.length === 0 && !released) return null

  const chosen = REASONS[reason] || null
  const trimmed = details.trim()
  const errors = {
    reason: !chosen ? 'Choose the reason for your refund.' : '',
    details: trimmed.length < DETAILS_MIN ? `Please explain in at least ${DETAILS_MIN} characters.` : '',
    confirm: !confirmed ? 'Please confirm before sending.' : '',
  }

  const openDialog = () => {
    setReason(reasons.length === 1 ? reasons[0] : '')
    setDetails('')
    setConfirmed(false)
    setSubmitted(false)
    setError('')
    setOpen(true)
  }

  const submit = async () => {
    setSubmitted(true)
    if (errors.reason || errors.details || errors.confirm) return
    setBusy(true)
    setError('')
    try {
      await requestRefund(orderId, trimmed, reason)
      showToast('Refund request sent. The store will review it.', 'success')
      setOpen(false)
      onUpdated?.()
    } catch (err) {
      setError(err?.message || 'We could not send your request. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  let description
  let action
  if (request) {
    const pill = { pending: 'Under review', approved: 'Refunded', rejected: 'Not approved' }[request.status] || request.status
    const label = request.reason_label || REASONS[request.reason]?.label || 'Refund'
    description = {
      pending: `${label}: request sent on ${formatDate(request.created)}. The store is reviewing it and will let you know.`,
      approved: `${label}: a refund of ${peso(request.amount)} was approved on ${formatDate(request.decided)}${request.ref && request.ref !== 'manual' ? ' and sent back through PayMongo' : ''}.`,
      rejected: `${label}: your request was not approved${request.note ? ` - ${request.note}` : '.'}`,
    }[request.status] || 'Your refund request is on file.'
    action = (
      <span className={`inline-flex items-center h-7 px-3 rounded-full border text-xs font-semibold ${STATE_PILL[request.status] || STATE_PILL.pending}`}>
        {pill}
      </span>
    )
  } else if (reasons.length > 0) {
    description = reasons.includes('defect')
      ? `Received a defective item? Request a refund by ${formatDate(windowEnds) || 'the end of the refund window'}. Change of mind or wrong size is not covered.`
      : reasons.includes('cancellation')
      ? 'The store cancelled this paid order. Request your refund here.'
      : 'Refunds are only given for a verified overpayment, an official cancellation by the store, or a product defect.'
    action = (
      <button type="button" onClick={openDialog} className={ORDER_ACTION_BUTTON}>
        Request refund
      </button>
    )
  } else {
    description = `Product defects must be reported within 7 days of release${windowEnds ? ` (until ${formatDate(windowEnds)})` : ''}. For other concerns, contact the store.`
    action = (
      <a href={returnRequestMailto(orderId)} className={ORDER_ACTION_BUTTON}>
        <MailIcon />
        Contact store
      </a>
    )
  }

  const show = (key) => (submitted ? errors[key] : '')

  return (
    <>
      <OrderActionRow icon={<ReturnIcon />} title="Returns & Refunds" description={description} action={action} />

      {open && (
        <Modal
          isOpen={open}
          onClose={() => !busy && setOpen(false)}
          size="2xl"
          title="Request a refund"
          footer={(
            <>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy} className="h-11 px-6">
                Cancel
              </Button>
              <Button variant="primary" onClick={submit} disabled={busy} className="h-11 px-6">
                {busy ? (<><LoadingSpinner size={14} /> Sending…</>) : 'Send request'}
              </Button>
            </>
          )}
        >
          {/* The order this request is about. */}
          <div className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:bg-[var(--surface-2)] dark:border-[var(--line)]">
            <div className="min-w-0">
              <p className="text-2xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[var(--muted)]">Order</p>
              <p className="text-sm font-bold text-slate-900 dark:text-[var(--ink)]">#{orderId}</p>
            </div>
            <div className="text-right">
              <p className="text-2xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[var(--muted)]">Amount paid</p>
              <p className="text-sm font-bold text-brand-orange">{peso(raw?.pay_received ?? raw?.ord_amount)}</p>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2 md:gap-6">
            {/* Left: why, and the policy */}
            <div className="space-y-4">
              <fieldset>
                <legend className="text-sm font-bold text-slate-900 mb-2 dark:text-[var(--ink)]">Reason</legend>
                <div className="space-y-2" role="radiogroup">
                  {Object.entries(REASONS).map(([key, item]) => {
                    const allowed = reasons.includes(key)
                    const active = reason === key
                    return (
                      <label
                        key={key}
                        className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                          !allowed
                            ? 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed dark:bg-[var(--surface-2)] dark:border-[var(--line)]'
                            : active
                            ? 'border-brand-orange bg-orange-50/70 cursor-pointer dark:bg-orange-950/30'
                            : 'border-slate-200 hover:border-slate-300 cursor-pointer dark:border-[var(--line)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="refund-reason"
                          value={key}
                          checked={active}
                          disabled={!allowed || busy}
                          onChange={() => {
                            setReason(key)
                            setConfirmed(false)
                          }}
                          className="ui-radio mt-0.5"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-900 dark:text-[var(--ink)]">{item.label}</span>
                          <span className="block text-xs text-slate-500 mt-0.5 dark:text-[var(--muted)]">
                            {allowed ? item.hint : key === 'defect' ? 'Only after release, within 7 days.' : key === 'cancellation' ? 'Only for orders the store cancelled.' : 'Not available for this order.'}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </div>
                {show('reason') && <p className="text-xs font-semibold text-rose-600 mt-1.5" role="alert">{show('reason')}</p>}
              </fieldset>

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600 space-y-1.5 dark:bg-[var(--surface-2)] dark:border-[var(--line)] dark:text-[var(--muted)]">
                <p className="font-semibold text-slate-800 dark:text-[var(--ink)]">Refund policy</p>
                <p>All sales are final once an order is confirmed and processed. Refunds are only given for a verified overpayment, an official cancellation by Tindahan ni Isko, or a product defect validated upon release.</p>
                <p>Change of mind, incorrect size selection, or late requests are not valid grounds for a refund.</p>
              </div>
            </div>

            {/* Right: the details */}
            <div className="space-y-4">
              <div>
                <label htmlFor="refund-details" className="block text-sm font-bold text-slate-900 mb-2 dark:text-[var(--ink)]">
                  {chosen?.question || 'Tell the store more'}
                </label>
                <textarea
                  id="refund-details"
                  rows={6}
                  value={details}
                  maxLength={DETAILS_MAX}
                  onChange={(e) => setDetails(e.target.value.slice(0, DETAILS_MAX))}
                  disabled={busy}
                  placeholder={chosen?.placeholder || 'Choose a reason first, then describe your request.'}
                  aria-invalid={Boolean(show('details'))}
                  className={`w-full text-sm rounded-xl border px-4 py-3 resize-none bg-white placeholder:text-slate-400 focus:outline-none focus:border-brand-orange focus:ring-2 focus:ring-brand-orange/20 dark:bg-[var(--surface)] ${show('details') ? 'border-rose-300' : 'border-slate-200 dark:border-[var(--line)]'}`}
                />
                <div className="flex items-start justify-between gap-2 mt-1">
                  <p className="text-xs font-semibold text-rose-600" role={show('details') ? 'alert' : undefined}>{show('details')}</p>
                  <p className="text-xs text-slate-500 shrink-0 tabular-nums">{details.length}/{DETAILS_MAX}</p>
                </div>
                {chosen && <p className="text-xs text-slate-500 mt-1 dark:text-[var(--muted)]">{chosen.note}</p>}
              </div>

              <div>
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer dark:text-[var(--ink-2)]">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    disabled={busy || !chosen}
                    className="ui-check mt-0.5"
                  />
                  <span>{chosen?.confirm || 'I confirm my request meets the refund policy.'}</span>
                </label>
                {show('confirm') && <p className="text-xs font-semibold text-rose-600 mt-1" role="alert">{show('confirm')}</p>}
              </div>

              {error && <p className="text-xs font-semibold text-rose-600" role="alert">{error}</p>}
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
