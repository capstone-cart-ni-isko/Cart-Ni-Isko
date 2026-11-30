import { apiPost, apiPut } from './api.js'

/** GET-style lookup via POST /tracking/create - fulfillment track of an order. */
export function getTrack(ordId, trackType) {
  return apiPost('/tracking/create', { ord_id: ordId, track_type: trackType })
}

/** PUT /tracking/update - advance pickup/delivery status. */
export function updateTrack(trackId, trackType, status) {
  return apiPut('/tracking/update', { track_id: trackId, track_type: trackType, status })
}

/** PUT /tracking/close - fulfil and close the track. */
export function closeTrack(trackId, trackType) {
  return apiPut('/tracking/close', { track_id: trackId, track_type: trackType })
}

/**
 * POST /tracking/scan - QR verification (SRS QR-code Verification).
 *
 * Body: { code, scanned_by } where `code` is whatever the camera read -
 * a parcel's `deliver_qr` (FLOW-ORD_CLAIM-07), an appointment's `appoint_qr`
 * or the signed CNI-ORDER-<id>.<hmac> payload (FLOW-ORD_CLAIM-01) - and
 * `scanned_by` labels the scanner ('customer' | 'employee'). The answer
 * carries { success, message, data } so callers can surface it verbatim.
 */
export function scanQr(code, scannedBy = '') {
  return apiPost('/tracking/scan', { code, scanned_by: scannedBy })
}

/**
 * POST /tracking/preview - what a scanned code belongs to (order, customer,
 * items, pickup slot) without changing anything. Staff check it, then hand
 * over with scanQr(code, 'employee').
 */
export async function previewQr(code) {
  const res = await apiPost('/tracking/preview', { code })
  return res?.data || null
}
