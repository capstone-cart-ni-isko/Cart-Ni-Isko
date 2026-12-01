import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { variationText } from '../../utils/variation.js'
import Modal from '../ui/Modal.jsx'
import Button from '../ui/Button.jsx'
import LoadingSpinner from '../ui/LoadingSpinner.jsx'
import { ShirtIcon } from '../ui/Icons.jsx'
import { useToast } from '../../hooks/useToast.js'
import { getImageUrl } from '../../utils/imageUtils.js'
import {
  REVIEW_MAX_LENGTH, REVIEW_MIN_LENGTH,
  createReview,
  fetchMyOrderReviews,
  updateReview,
} from '../../services/reviews.js'

const RATING_LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent']

/**
 * One row per PRODUCT: reviews are stored per customer per product, so two
 * variations of the same product in one order share a single review.
 */
function productsOf(order) {
  const rows = Array.isArray(order?.raw?.items) ? order.raw.items : []
  const byProduct = new Map()
  rows.forEach((row) => {
    const prodId = row.prod_id ?? row.product?.prod_id ?? row.prodvar?.prod_id
    if (prodId == null) return
    const key = String(prodId)
    const variant = variationText(row) || row.size || ''
    const existing = byProduct.get(key)
    if (existing) {
      existing.qty += Number(row.qty ?? row.item_qty ?? 1)
      if (variant && !existing.variants.includes(variant)) existing.variants.push(variant)
      if (!existing.image) existing.image = row.prodvar_pic || row.prodvar?.prodvar_pic || null
      return
    }
    byProduct.set(key, {
      prodId: key,
      name: row.prod_name || row.product?.prod_name || row.product?.name || 'Item',
      image: row.prodvar_pic || row.prodvar?.prodvar_pic || row.product?.main_image || null,
      variants: variant ? [variant] : [],
      qty: Number(row.qty ?? row.item_qty ?? 1),
    })
  })
  return [...byProduct.values()]
}

/** Interactive 1–5 star input: hover preview, arrow keys, screen-reader radios. */
function StarInput({ value, onChange, disabled, label }) {
  const [hover, setHover] = useState(0)
  const shown = hover || value

  const onKeyDown = (event) => {
    if (disabled) return
    let next = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(5, (value || 0) + 1)
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = Math.max(1, (value || 2) - 1)
    if (next == null) return
    event.preventDefault()
    onChange(next)
    event.currentTarget.parentElement?.querySelector(`[data-star="${next}"]`)?.focus()
  }

  return (
    <div className="flex items-center gap-3 flex-wrap">
      <div
        role="radiogroup"
        aria-label={label}
        className="flex items-center gap-0.5"
        onMouseLeave={() => setHover(0)}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            role="radio"
            data-star={star}
            aria-checked={value === star}
            aria-label={`${star} star${star > 1 ? 's' : ''} - ${RATING_LABELS[star]}`}
            tabIndex={value === star || (!value && star === 1) ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(star)}
            onMouseEnter={() => !disabled && setHover(star)}
            onKeyDown={onKeyDown}
            className="p-1.5 rounded-lg transition-transform enabled:hover:scale-110 enabled:cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-brand-orange"
          >
            {/* Outline when empty, filled amber when chosen. */}
            <svg
              viewBox="0 0 24 24"
              className={`w-8 h-8 transition-colors ${
                star <= shown ? 'text-amber-400 fill-amber-400' : 'text-slate-400 fill-transparent'
              }`}
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
            </svg>
          </button>
        ))}
      </div>
      {shown > 0 && (
        <span className="text-sm font-semibold text-slate-600" aria-live="polite">
          {RATING_LABELS[shown]}
        </span>
      )}
    </div>
  )
}

function StaticStars({ rating }) {
  return (
    <div className="flex items-center gap-0.5" aria-label={`Rated ${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          viewBox="0 0 24 24"
          className={`w-5 h-5 ${star <= rating ? 'text-amber-400' : 'text-slate-200'}`}
          fill="currentColor"
          aria-hidden="true"
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      ))}
    </div>
  )
}

const STATUS_CHIP = {
  none: { label: 'Not reviewed', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  pending: { label: 'Awaiting approval', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved: { label: 'Published', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Not approved', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
}

const InfoNote = () => (
  <p className="flex items-center gap-2.5 rounded-xl bg-orange-50 border border-orange-100 px-4 py-3 text-xs sm:text-sm text-orange-700 dark:bg-orange-950/30 dark:border-orange-900/50 dark:text-orange-300">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 shrink-0" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
    Reviews appear on the product page after the store approves them.
  </p>
)

/**
 * One product's review. `single` = the order has just this product: the
 * approval note and the Cancel / Submit pair close the dialog's content, as
 * in the design; with several products each card carries its own Submit and
 * the note is shown once above the list.
 */
function ReviewItem({ product, saved, orderId, onSaved, single = false, onCancel }) {
  const { showToast } = useToast()
  const status = saved?.status || 'none'
  // An approved review is final (the server refuses edits); a rejected one is
  // replaced by writing a fresh review; a pending one is edited in place.
  const locked = status === 'approved'
  const editing = status === 'pending'

  const [rating, setRating] = useState(editing ? saved.rating : 0)
  const [text, setText] = useState(editing ? saved.message : '')
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Re-seed the form whenever the stored review changes (first load, after a
  // save, or after moderation) so the card never shows stale input.
  useEffect(() => {
    const live = saved?.status === 'pending'
    setRating(live ? saved.rating : 0)
    setText(live ? saved.message : '')
    setTouched(false)
    setError('')
  }, [saved?.revId, saved?.status, saved?.rating, saved?.message])

  const unchanged = editing && rating === saved.rating && text.trim() === saved.message.trim()
  const ratingMissing = touched && rating === 0
  // The written part is optional, but once started it must say something:
  // checked live as the customer types (not only on submit).
  const trimmedText = text.trim()
  const textError =
    text.length > 0 && trimmedText.length === 0
      ? 'Your review cannot be only spaces.'
      : trimmedText.length > 0 && trimmedText.length < REVIEW_MIN_LENGTH
        ? `Please write at least ${REVIEW_MIN_LENGTH} characters, or leave it blank.`
        : /(.)\1{9,}/.test(trimmedText)
          ? 'Please avoid repeating the same character over and over.'
          : ''
  const chip = STATUS_CHIP[status]

  const submit = async () => {
    setTouched(true)
    if (rating === 0 || textError) {
      setError('')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (editing) {
        await updateReview({
          rev_id: saved.revId,
          ord_id: orderId,
          prod_id: Number(product.prodId),
          rating,
          message: text.trim(),
        })
        showToast(`Your review of ${product.name} was updated.`, 'success')
      } else {
        await createReview({
          ord_id: orderId,
          prod_id: Number(product.prodId),
          rating,
          message: text.trim(),
        })
        showToast(`Thanks! Your review of ${product.name} was submitted.`, 'success')
      }
      await onSaved()
    } catch (err) {
      setError(err?.message || 'We could not save your review. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const meta = [product.variants.join(', '), `Qty: ${product.qty}`].filter(Boolean).join('  •  ')

  return (
    <li className={single ? 'space-y-5' : 'rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-5 dark:border-[var(--line)]'}>
      {/* Product */}
      <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:bg-[var(--surface-2)] dark:border-[var(--line)]">
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden dark:border-[var(--line)]">
          {product.image ? (
            <img src={getImageUrl(product.image)} alt={product.name} className="w-full h-full object-contain p-1.5" />
          ) : (
            <ShirtIcon className="w-7 h-7 text-brand-orange opacity-40" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm sm:text-base font-bold text-slate-900 leading-snug dark:text-[var(--ink)]">{product.name}</p>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 whitespace-pre-wrap dark:text-[var(--muted)]">{meta}</p>
        </div>
        {status !== 'none' && (
          <span className={`shrink-0 self-start text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${chip.cls}`}>
            {chip.label}
          </span>
        )}
      </div>

      {locked ? (
        <div className="space-y-1.5">
          <StaticStars rating={saved.rating} />
          {saved.message ? (
            <p className="text-sm text-slate-700 leading-relaxed break-words">“{saved.message}”</p>
          ) : (
            <p className="text-xs text-slate-400">No written comment.</p>
          )}
          <p className="text-[11px] text-slate-400">
            Your review is published on the product page and can no longer be edited.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {status === 'rejected' && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2 leading-relaxed">
              Your earlier review was not approved by the store. You can write a new one below.
            </p>
          )}
          {editing && (
            <p className="text-xs text-orange-700 bg-orange-50 border border-orange-100 rounded-lg px-3 py-2 leading-relaxed">
              Your review is waiting for store approval. You can still change it until then.
            </p>
          )}

          {/* Rating */}
          <div className="pb-5 border-b border-slate-200 dark:border-[var(--line)]">
            <p className="text-base font-bold text-slate-900 mb-1.5 dark:text-[var(--ink)]">Your Rating</p>
            <StarInput
              value={rating}
              onChange={(value) => {
                setRating(value)
                setTouched(true)
              }}
              disabled={busy}
              label={`Rating for ${product.name}`}
            />
            {ratingMissing && (
              <p className="text-xs font-semibold text-rose-600 mt-1" role="alert">
                Please choose a star rating before submitting.
              </p>
            )}
          </div>

          {/* Written review */}
          <div>
            <label
              htmlFor={`review-text-${product.prodId}`}
              className="block text-base font-bold text-slate-900 mb-2 dark:text-[var(--ink)]"
            >
              Your Review <span className="font-normal text-slate-700 dark:text-[var(--ink-2)]">(optional)</span>
            </label>
            <textarea
              id={`review-text-${product.prodId}`}
              value={text}
              onChange={(event) => setText(event.target.value.slice(0, REVIEW_MAX_LENGTH))}
              disabled={busy}
              rows={3}
              maxLength={REVIEW_MAX_LENGTH}
              placeholder="Share your experience with this product..."
              aria-invalid={Boolean(textError)}
              className={`w-full text-sm rounded-xl border px-4 py-3 resize-none bg-white placeholder:text-slate-400 focus:outline-none focus:border-brand-orange focus:ring-2 focus:ring-brand-orange/20 disabled:bg-slate-50 dark:bg-[var(--surface)] ${textError ? 'border-rose-300' : 'border-slate-200 dark:border-[var(--line)]'}`}
            />
            <div className="flex items-start justify-between gap-2 mt-1">
              <p className="text-xs font-semibold text-rose-600" role={textError ? 'alert' : undefined}>
                {textError}
              </p>
              <p className={`text-xs shrink-0 tabular-nums ${text.length >= REVIEW_MAX_LENGTH ? 'text-rose-600 font-semibold' : 'text-slate-500'}`}>
                {text.length}/{REVIEW_MAX_LENGTH}
              </p>
            </div>
          </div>

          {error && (
            <p className="text-xs font-semibold text-rose-600" role="alert">
              {error}
            </p>
          )}

          {single && <InfoNote />}

          <div className="flex items-center justify-end gap-3">
            {single && onCancel && (
              <Button variant="secondary" onClick={onCancel} disabled={busy} className="h-11 px-6">
                Cancel
              </Button>
            )}
            <Button
              variant="primary"
              onClick={submit}
              disabled={busy || unchanged || Boolean(textError)}
              className="h-11 px-6"
            >
              {busy ? (
                <>
                  <LoadingSpinner size={14} /> Saving…
                </>
              ) : editing ? (
                'Update Review'
              ) : (
                'Submit Review'
              )}
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}

/**
 * Rate & review every product of a claimed / received order. Each item is
 * saved on its own (so one failure never costs the others), and the header
 * keeps count of how many are done.
 */
export default function OrderReviewModal({ isOpen, order, onClose }) {
  const orderId = order?.id
  const products = useMemo(() => productsOf(order), [order])
  const [saved, setSaved] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const load = useCallback(async () => {
    if (!orderId) return
    setLoadError('')
    try {
      const mine = await fetchMyOrderReviews(orderId)
      if (alive.current) setSaved(mine)
    } catch (err) {
      if (alive.current) setLoadError(err?.message || 'We could not load your reviews.')
    } finally {
      if (alive.current) setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    if (!isOpen) return
    setLoading(true)
    setSaved({})
    load()
  }, [isOpen, load])

  const done = products.filter((p) => {
    const status = saved[p.prodId]?.status
    return status === 'pending' || status === 'approved'
  }).length
  // One product: the card closes with its own Cancel / Submit pair, so the
  // dialog footer is not needed (a published review still gets Done).
  const single = products.length === 1
  const singleEditable = single && !loading && saved[products[0].prodId]?.status !== 'approved'

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="wide"
      title="Rate & Review"
      subtitle={orderId ? `Order #${orderId}  •  Help other students with your feedback.` : 'Help other students with your feedback.'}
      footer={single && singleEditable ? null : (
        <Button variant="secondary" onClick={onClose} className="h-11 px-6">
          {done === products.length ? 'Done' : 'Close'}
        </Button>
      )}
    >
      <div className="modal-scroll space-y-4 pr-1">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
            <LoadingSpinner size={18} /> Loading your items…
          </div>
        ) : products.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-8">
            We could not find any items to review on this order.
          </p>
        ) : (
          <>
            {loadError && (
              <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">
                {loadError} Existing reviews may not be shown.
              </p>
            )}

            {!single && <InfoNote />}

            {!single && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>
                  {done} of {products.length} {products.length === 1 ? 'item' : 'items'} reviewed
                </span>
                {done === products.length && (
                  <span className="text-emerald-600">All done — thank you!</span>
                )}
              </div>
              <div
                className="h-1.5 rounded-full bg-slate-100 overflow-hidden"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={products.length}
                aria-valuenow={done}
              >
                <div
                  className="h-full bg-brand-orange transition-all duration-300"
                  style={{ width: `${(done / products.length) * 100}%` }}
                />
              </div>
            </div>
            )}

            <ul className="space-y-4">
              {products.map((product) => (
                <ReviewItem
                  key={product.prodId}
                  product={product}
                  saved={saved[product.prodId]}
                  orderId={orderId}
                  onSaved={load}
                  single={single}
                  onCancel={onClose}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  )
}
