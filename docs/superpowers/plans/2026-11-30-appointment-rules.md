# Appointment Rules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make pickup and store-visit booking follow who is actually on duty, let pre-order and unclaimed pickups book or rebook their slot later, and close the booking gaps found in review.

**Architecture:** All slot decisions stay in the backend (`AppointmentsAPI::slotState`, `OrdersAPI::bookingAppointment`, `DayRoster`). A new customer endpoint books or rebooks the pickup slot of an existing order. The frontend reuses `AppointmentForm` for that and only changes labels and entry points.

**Tech Stack:** Laravel (PHP 8.5) + Supabase Postgres, React 19 + Vite. Backend PHPUnit cannot run locally (no pdo_sqlite), so every backend task is proven with a check script run through `php artisan tinker --execute` inside `DB::beginTransaction()` / `DB::rollBack()` (writes nothing), plus a PHPUnit test for CI. Frontend: `npm run lint`, `npm run build`, `npm test`.

**Spec (decisions made with the user, 2026-11-30):**
- "absent" is shown as **No Show** everywhere on screen (stored value unchanged).
- Slots exist only when staff are on duty. **Today:** if the day has no scheduled shifts, the employees currently marked in-store (`emp_present`) count. **Future days:** only scheduled shifts count; no shifts = no slots.
- **Capacity per staff on duty, per 10-minute slot:** 5 pickups and 1 visit, counted separately (*assumption, user to confirm*).
- **Pre-order pickups** choose no slot at checkout. When staff mark the order ready (`to claim`), the customer is told to book, and books from the order.
- **Unclaimed pickups** can be rebooked by the customer; the order returns to `to claim` with a new QR.
- **Reschedule cap:** 2 rebookings per order, then "Please contact the store" (*assumption: 2*).
- **Limits:** one open store visit per customer; one open pickup slot per order.
- **Closed day with bookings:** saving a closed date that has open bookings is refused with the count; the admin is pointed to "Close day & move bookings".
- **Checkout race:** checkout pickup booking takes the same Postgres advisory lock as `createAppointment`.
- **Online-orders switch off** (`maintenance_mode` true): new store visits and new checkouts are refused; booking/rebooking the slot of an already-paid order is still allowed.
- **New QR is obvious:** a notification says the QR changed; scanning a replaced QR says "This QR was replaced — ask the customer for the new one".

## Global Constraints

- Store hours 08:00–17:00 (`AppointmentsAPI::openMinutes` / `closeMinutes`), closed Sundays (`SystemSettings::closedReason`), lead time `booking_lead_minutes` (30).
- Status vocabulary stored in DB is unchanged: appointments `upcoming|done|absent|cancelled`; orders `processing|to claim|claimed|unclaimed|cancelled|...`.
- Supabase schema is maintained by hand: every column change ships as SQL for the user **and** a Laravel migration that is a no-op when the column already matches.
- No commits without the user's go-ahead.

## Database changes (user runs in Supabase SQL Editor before deploy)

```sql
-- A pre-order pickup exists before its slot is chosen.
ALTER TABLE pickup ALTER COLUMN appoint_id DROP NOT NULL;
-- How many times the customer rebooked this pickup (cap: 2).
ALTER TABLE pickup ADD COLUMN IF NOT EXISTS pickup_rebooks smallint NOT NULL DEFAULT 0;
```

## Review Focus

- A future day with zero shifts must show zero slots; today with zero shifts must follow `emp_present`.
- Two staff on duty in a slot must allow 10 pickups / 2 visits; one staff member covering only half the slot must not count.
- A pre-order order placed with no slot must still be recognised as a pickup everywhere (`dispatchModeOf`, order lists, admin Pickup page) and must not crash code that assumes `pickup->appointment`.
- Rebooking must never run past the cap through a second tab (count is read inside the transaction).
- Scanning a replaced QR must not reveal another customer's order.

---

### Task 1: Staff on duty decides slots, capacity per staff

**Files:** Modify `backend/app/Support/DayRoster.php`, `backend/app/Http/Controllers/AppointmentsAPI.php` (`slotState`, `displaySlots`), `backend/app/Http/Controllers/OrdersAPI.php` (`slotHasCapacity`, `slotStaffing`). Test: `backend/tests/Feature/AppointmentStaffingTest.php`.

**Interfaces:** Produces `DayRoster::headcount(Carbon $start, Carbon $end): int` with the new rule; `AppointmentsAPI::capacityFor(string $type, int $staff): int` (`CLAIM` → 5×staff, `VISIT` → 1×staff).

- [ ] Check script (rolled back): create shifts on a future date for 1 and for 2 employees; assert slots outside shifts are unavailable with "No staff on duty", 1 staff → capacity 5/1, 2 staff → 10/2; a future date with no shifts → 0 slots; today with no shifts → follows `emp_present` count. Run: FAIL.
- [ ] Implement: `DayRoster::headcount` returns `dayWide` only when the day is today and unrostered, else `0` when unrostered; slot capacity = per-staff × headcount; reason text "No staff on duty at this time".
- [ ] Run check script: PASS. Add the same cases to the PHPUnit file.
- [ ] Commit `feat(appointments): slots follow staff on duty`.

### Task 2: Booking limits, checkout lock, online-orders switch

**Files:** Modify `AppointmentsAPI::createAppointment`, `OrdersAPI::bookingAppointment` and the checkout entry points that call it.

- [ ] Check script: second open VISIT for the same customer → refused "You already have an upcoming store visit"; with `maintenance_mode` true, new VISIT and checkout → refused "Online orders are paused"; two `bookingAppointment` calls in one transaction for the last pickup space → second refused. Run: FAIL.
- [ ] Implement: visit limit query (`cust_id`, type VISIT, `appoint_closed` null, status upcoming); `pg_advisory_xact_lock` with the same key formula as `createAppointment` inside `bookingAppointment`; `SystemSettings::get('maintenance_mode')` guard on new visits and checkout only.
- [ ] Run: PASS. Commit `fix(appointments): limits, checkout lock, online-orders switch`.

### Task 3: Pre-order pickups book later; rebook unclaimed; cap 2

**Files:** Migration `backend/database/migrations/2026_11_30_000000_pickup_slot_optional.php`; modify `OrdersAPI` (checkout pickup creation, status change to `to claim`, `sweepExpiredPickups`), new `OrdersAPI::bookPickupSlot` + route `POST /orders/pickup-slot` (customer). Frontend: `CheckoutPlaceholder.jsx` (no slot step for pre-order pickup), `CustomerOrderDetailModal.jsx` and `OrderDetail.jsx` ("Choose pickup slot" / "Rebook pickup" using `AppointmentForm` in collect mode), `services/orders.js` (`bookPickupSlot(ordId, appointStart)`).

**Interfaces:** `POST /orders/pickup-slot { ord_id, appoint_start }` → `{ success, data: order payload }`. Allowed when the order is the caller's, is a pickup, and is either `to claim` with no open slot, or `unclaimed`; counts toward the cap when replacing a slot (`pickup_rebooks` < 2). Sets order `to claim`, new QR, notifies "Your pickup is booked for … Use the new QR in your order."

- [ ] Check script: pre-order pickup checkout creates pickup with null `appoint_id`; marking ready notifies "Choose your pickup slot"; booking via endpoint links a slot; unclaimed order rebooks and returns to `to claim`; third rebook refused "Please contact the store". Run: FAIL.
- [ ] Implement backend; guard every `->pickup->appointment` read for null.
- [ ] Implement frontend entry points; `npm run lint && npm run build && npm test`.
- [ ] Commit `feat(orders): choose or rebook pickup slot from the order`.

### Task 4: Closed day with bookings; No Show label; replaced QR message

**Files:** settings save for `closed_dates` (`SystemAPI`), admin settings screen that edits closed dates, `frontend/src/services/appointments.js` (`appointmentStatusLabel` → "No Show"), `routes/Appointments.jsx` filter label, `routes/admin/AdminAppointments.jsx:291` (use `appointmentStatusLabel`), `OrdersAPI::resolveScannedCode` + `uniqueAppointmentQr` callers (remember replaced QR → appoint_id for 30 days in cache).

- [ ] Check script: saving a closed date with 2 open bookings → refused with count; scanning a replaced QR → "This QR was replaced — ask the customer for the new one". Run: FAIL.
- [ ] Implement; frontend shows the refusal with a link to "Close day & move bookings".
- [ ] Run: PASS; lint/build/test. Commit `feat(appointments): guard closed days, No Show label, replaced QR notice`.

### Task 5: Whole-feature check

- [ ] Rolled-back end-to-end script: shifts → slots → visit booking → pre-order checkout → ready → book → miss → unclaimed → rebook ×2 → third refused.
- [ ] Fresh-context review of the whole change; fix Important findings with a failing check first.
- [ ] Report; user tests in the browser; user runs the SQL before deploying.
