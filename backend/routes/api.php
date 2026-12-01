<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\AppointmentsAPI;
use App\Http\Controllers\OrdersAPI;
use App\Http\Controllers\ProductsAPI;
use App\Http\Controllers\SecurityAPI;
use App\Http\Controllers\SystemAPI;
use App\Http\Controllers\UserAPI;

// Public Scheduler Health Route (REQ-AN-03 watchdog, no token required)
Route::get('/health/scheduler', [SystemAPI::class, 'schedulerHealth']);

// DOMAIN 1 - FLOW-SETUP-05 wizard. Public because no account exists yet when
// they matter: /setup/initialize mints the first super admin, so it is
// throttled hard and refuses outright (409) the moment any employee row is
// already there - it can never be used to add a second privileged account.
Route::get('/setup/status', [SystemAPI::class, 'status']);
Route::post('/setup/initialize', [SystemAPI::class, 'initialize'])->middleware('throttle:10,1');

// Public Auth API Routes (no token required, login/signup issue the Sanctum token)
// H2 (security review): every public auth route is rate limited per client,
// on top of the per-account lockout inside the login handlers.
Route::post('/auth/cust_signup', [UserAPI::class, 'customerSignup'])->middleware('throttle:10,1');
Route::post('/auth/cust_login', [SecurityAPI::class, 'customerLogin'])->middleware('throttle:20,1');
Route::post('/auth/emp_login', [SecurityAPI::class, 'employeeLogin'])->middleware('throttle:20,1');
// DOMAIN 2 - realtime field checks for the staff login form. Public because
// nobody owns a session yet, throttled because it answers "does this account
// exist" and "is this the right password" without opening a session. The form
// debounces at 400 ms and re-fires after every pause in typing, so the budget
// has to cover a full minute of ordinary typing (FLOW-EMP_LOGIN-02..08 ask
// for an answer "immediately") without leaving the window where the inline
// messages would go silent.
// Removed in the security review: /auth/emp_login/check answered "does this
// email exist" and "is this the right password" without opening a session
// (a password-guessing oracle) and no screen used it.
// DOMAIN 2 - password recovery. Public because the caller owns no session
// yet, and throttled because it answers "does this account exist" and sends
// an OTP to the registered contact without proving anything first (the same
// reason the setup wizard and the login field checks are throttled). The
// per-account 45-second OTP cooldown bounds abuse per victim; these budgets
// bound it per client without touching a normal recover -> resend -> reset
// run, which stays far below them.
Route::post('/auth/recover_credentials', [SecurityAPI::class, 'recoverCredentials'])->middleware('throttle:20,1');
Route::post('/auth/reset_credentials', [SecurityAPI::class, 'resetCredentials'])->middleware('throttle:10,1');

// DOMAIN 17 / DOMAIN 18 - the phone OTP challenge that gates a signup
// (FLOW-CUST_SIGNUP-05) and a login taken more than fifteen days after the
// last logout (FLOW-CUST_LOGIN-02). They stay outside `auth:api` because
// neither caller owns a session yet: the signed, purpose-scoped challenge in
// the request body is what identifies the account, and it is rejected by
// ApiToken::parse() - so it can never open a protected route. The resend
// budget covers a full minute of ordinary use (the UI resends after 59 s),
// and the inbox budget covers the auto-read that follows each issued code.
Route::post('/otp/challenge/start', [SecurityAPI::class, 'startChallenge'])->middleware('throttle:30,1');
Route::post('/otp/challenge/verify', [SecurityAPI::class, 'verifyChallenge'])->middleware('throttle:60,1');
Route::post('/otp/challenge/inbox', [SecurityAPI::class, 'challengeInbox'])->middleware('throttle:60,1');

// Public Products API Routes (guest catalog browsing)
Route::get('/products/filter', [ProductsAPI::class, 'filterCatalog']);
// REQ-ADD_PROD-04: the predefined category set the filters offer.
Route::get('/products/categories', [ProductsAPI::class, 'productCategories']);
Route::get('/products/search', [ProductsAPI::class, 'searchProducts']);
Route::get('/products/sort', [ProductsAPI::class, 'sortProducts']);
Route::get('/products/view', [ProductsAPI::class, 'viewProductDetails']);

// Public Reviews API Routes (guest rating browsing)
Route::get('/reviews/display', [ProductsAPI::class, 'displayReviews']);
Route::get('/reviews/score', [ProductsAPI::class, 'scoreRating']);

// Public PayMongo webhook (REQ-CHECKOUT-03): the gateway calls this without a
// bearer token, so it stays outside `auth:api` and verifies its own signature.
Route::post('/checkout/payment/webhook', [OrdersAPI::class, 'paymentWebhook'])->middleware('throttle:120,1');

// Public LalaMove webhook: the courier pushes order/driver status changes here
// (ASSIGNING_DRIVER / ON_GOING / PICKED_UP / COMPLETED / CANCELED). LalaMove
// does not sign its webhooks, so the handler only trusts the LalaMove order id
// and never the payload's status text blindly.
Route::post('/delivery/webhook', [OrdersAPI::class, 'lalamoveWebhook'])->middleware('throttle:120,1');

// Everything else requires a Sanctum bearer token
Route::middleware('auth:api')->group(function () {
    Route::post('/auth/logout', [SecurityAPI::class, 'logout']);
    Route::post('/auth/emp_signup', [UserAPI::class, 'employeeSignup'])->middleware('role:admin');
    Route::post('/auth/backup_credentials', [UserAPI::class, 'backupCredentials']);
    Route::put('/auth/update_credentials', [UserAPI::class, 'updateCredentials']);
    // One-time recovery code for the signed-out "Forgot password" flow.
    Route::post('/auth/recovery_code', [SecurityAPI::class, 'generateRecoveryCode'])->middleware('throttle:5,1');

    // DOMAIN 29 - REQ-CUST_SET-02: phone OTP before a sensitive change
    Route::post('/otp/issue', [SecurityAPI::class, 'issue'])->middleware('throttle:10,1');
    Route::post('/otp/verify', [SecurityAPI::class, 'verify'])->middleware('throttle:20,1');

    // AUTO-FILL: loads the code that was just sent, so the user need not type it.
    Route::post('/otp/auto_fill', [SecurityAPI::class, 'autoFillOtp'])->middleware('throttle:20,1');

    // Cart API Routes (DOMAIN 25: customer bag lives in the `bag` table)
    Route::post('/cart/add', [UserAPI::class, 'addOrder']);
    Route::match(['get', 'post'], '/cart/display', [UserAPI::class, 'displayOrders']);
    Route::get('/cart/search', [UserAPI::class, 'searchOrders']);
    Route::get('/cart/sort', [UserAPI::class, 'sortOrders']);
    Route::delete('/cart/remove', [UserAPI::class, 'removeOrder']);
    Route::post('/cart/clear', [UserAPI::class, 'clearCart']);

    // Checkout API Routes (the webhook above is public)
    Route::post('/checkout/dispatch', [OrdersAPI::class, 'determineDispatchDetails']);
    Route::post('/checkout/payment', [OrdersAPI::class, 'integratePayment']);
    Route::post('/checkout/payment/intent', [OrdersAPI::class, 'createPaymentIntent'])->middleware('throttle:10,1');
    // The customer books, rebooks or changes the pickup slot of their own order.
    Route::post('/orders/pickup-slot', [OrdersAPI::class, 'bookPickupSlot'])->middleware('throttle:20,1');
    // Refunds (policy: product defects validated upon release): the customer
    // asks, an admin approves (PayMongo refund) or rejects.
    Route::post('/orders/refund-request', [OrdersAPI::class, 'requestRefund'])->middleware('throttle:10,1');
    Route::post('/orders/refund-decision', [OrdersAPI::class, 'decideRefund'])->middleware('role:staff');
    // An existing order still awaiting payment can reopen hosted checkout
    // without placing a new order or signing in again.
    Route::post('/checkout/payment/resume', [OrdersAPI::class, 'resumePayment']);
    // The browser is back from PayMongo: the return URL carries the order id
    // and the webhook may still be in flight, so the PWA asks this to settle.
    Route::post('/checkout/payment/status', [OrdersAPI::class, 'paymentStatus'])->middleware('throttle:30,1');

    // Courier dispatch (staff): book / cancel the LalaMove order behind a paid
    // delivery. Harmless when LalaMove is unconfigured - it reports that and
    // the manual handover the staff already does keeps working.
    Route::post('/delivery/book', [OrdersAPI::class, 'bookLalamoveDelivery'])->middleware('role:staff');
    Route::post('/delivery/cancel', [OrdersAPI::class, 'cancelLalamoveDelivery'])->middleware('role:staff');

    // Customer delivery completion (deferred fee and delivery details)
    Route::post('/orders/delivery-details', [OrdersAPI::class, 'submitDeliveryDetails']);
    Route::post('/orders/delivery-fee', [OrdersAPI::class, 'confirmDeliveryFeePayment']);
    Route::post('/orders/switch-claiming', [OrdersAPI::class, 'switchClaimingMethod']);

    // Reports API Routes
    Route::middleware('role:staff')->group(function () {
        Route::get('/reports', [SystemAPI::class, 'index']);
        Route::post('/reports', [SystemAPI::class, 'store']);
        Route::get('/reports/{id}', [SystemAPI::class, 'show']);
        Route::put('/reports/{id}', [SystemAPI::class, 'update']);
        Route::delete('/reports/{id}', [SystemAPI::class, 'destroy']);
    });

    // Orders API Routes
    // /orders/add and /orders/remove are the customer cart line endpoints
    // (UserAPI owns them per spec: they operate on bag rows now).
    Route::post('/orders/add', [UserAPI::class, 'updateBagLine']);
    Route::put('/orders/update', [OrdersAPI::class, 'updateOrderDetails']);
    Route::delete('/orders/remove', [UserAPI::class, 'removeOrder']);

    // POS API Routes
    Route::post('/pos/add', [OrdersAPI::class, 'addProductToOrder'])->middleware('role:staff');
    Route::post('/pos/checkout', [OrdersAPI::class, 'checkoutOrder'])->middleware('role:staff');
    Route::put('/pos/update', [OrdersAPI::class,'posUpdateOrderDetails'])->middleware('role:staff');
    Route::delete('/pos/remove', [OrdersAPI::class, 'removeProductFromOrder'])->middleware('role:staff');

    // Notif API Routes
    Route::post('/notif/create', [SystemAPI::class, 'createNotification'])->middleware('role:staff');
    Route::post('/notif/distribute', [SystemAPI::class, 'distributeNotifications'])->middleware('role:staff');
    Route::put('/notif/update', [UserAPI::class, 'updateNotificationStatus']);
    Route::get('/notif/display', [UserAPI::class, 'displayNotifications']);

    // Tracking API Routes
    Route::post('/tracking/create', [OrdersAPI::class, 'createFulfillmentTrack']);
    Route::put('/tracking/update', [OrdersAPI::class, 'updateFulfillmentStatus'])->middleware('role:staff');
    Route::put('/tracking/close', [OrdersAPI::class, 'closeFulfillmentTrack'])->middleware('role:staff');
    // REQ-ORD_CLAIM-01 / REQ-ORD_CLAIM-02: QR scanning belongs to the owning
    // customer (delivery receipt, FLOW-ORD_CLAIM-07) and to store employees
    // (pickup verification, FLOW-ORD_CLAIM-01). The route therefore admits any
    // authenticated account and lets OrdersAPI::scanCode() decide per code,
    // exactly as it did before the role gate was added. Gating it to admins
    // locked customers and staff out of their own scan flows.
    Route::post('/tracking/scan', [OrdersAPI::class, 'scanCode'])->middleware('throttle:30,1');
    // Read-only: what a scanned code belongs to, shown to staff before the hand-over.
    Route::post('/tracking/preview', [OrdersAPI::class, 'previewScan'])->middleware('throttle:60,1');

    // Access API Routes
    Route::post('/access/flag', [SystemAPI::class, 'flagIrregularity'])->middleware('role:staff');
    Route::post('/access/log', [SystemAPI::class, 'logAction'])->middleware('role:staff');
    // DOMAIN 32 - FLOW-ACCESS_LOG-07: the merged access log is super-admin only
    Route::get('/access/logs', [SystemAPI::class, 'accessLog'])->middleware('role:super_admin');
    // DOMAIN 32 retention override: a super admin may purge every log entry
    // older than 24 months in one action (the 60-month sweep would delete
    // them anyway - see DatabaseAPI::purgeAccessLogs).
    Route::delete('/access/logs', [SystemAPI::class, 'purgeAccessLogs'])->middleware('role:super_admin');

    // Accounts API Routes
    Route::get('/accounts/me', [UserAPI::class, 'displayMyAccount']);
    Route::put('/accounts/type', [SystemAPI::class, 'changeAccountType'])->middleware('role:admin');
    Route::delete('/accounts/delete', [SystemAPI::class, 'deleteAccount'])->middleware('role:admin');
    Route::post('/accounts/disable', [SystemAPI::class, 'disableAccount'])->middleware('role:admin');
    Route::get('/accounts/display', [SystemAPI::class, 'displayAccounts'])->middleware('role:staff');
    Route::post('/accounts/recover', [SystemAPI::class, 'recoverAccount'])->middleware('role:admin');
    Route::get('/accounts/search', [SystemAPI::class, 'searchAccounts'])->middleware('role:staff');
    Route::get('/accounts/sort', [SystemAPI::class, 'sortAccounts'])->middleware('role:staff');
    Route::put('/accounts/update', [UserAPI::class, 'updateAccountDetails']);

    // Appoint API Routes
    Route::post('/appoint/close', [AppointmentsAPI::class, 'closeAppointment'])->middleware('role:admin');
    Route::post('/appoint/create', [AppointmentsAPI::class, 'createAppointment']);
    Route::get('/appoint/display', [AppointmentsAPI::class, 'displayAppointments']);
    Route::get('/appoint/search', [AppointmentsAPI::class, 'searchAppointments']);
    Route::get('/appoint/sort', [AppointmentsAPI::class, 'sortAppointments']);
    Route::get('/appoint/slots', [AppointmentsAPI::class, 'displaySlots']);
    Route::get('/appoint/closed-dates', [AppointmentsAPI::class, 'closedDates']);
    // Sudden suspension: move every open appointment of one day at once.
    Route::post('/appoint/bulk-reschedule', [AppointmentsAPI::class, 'bulkReschedule'])->middleware('role:admin');
    Route::put('/appoint/update', [AppointmentsAPI::class, 'updateAppointmentDetails']);
    // FLOW-MANAGE_APP-09: the admin's reschedule-request queue, and the
    // customer/employee action that opens a request on an open booking.
    Route::get('/appoint/reschedule-requests', [AppointmentsAPI::class, 'rescheduleRequests'])->middleware('role:admin');
    Route::post('/appoint/reschedule-request', [AppointmentsAPI::class, 'createRescheduleRequest'])->middleware('throttle:10,1');

    // Uploads API Routes (real file uploads for product / profile photos)
    Route::post('/uploads', [ProductsAPI::class, 'uploadImage']);

    // Products API Routes (staff management actions)
    Route::post('/products/add', [ProductsAPI::class, 'addProduct'])->middleware('role:admin');
    // FLOW-MANAGE_INV-08: per-product daily sales history (admin only).
    Route::get('/products/sales', [ProductsAPI::class, 'productSales'])->middleware('role:admin');
    Route::get('/products/orders', [ProductsAPI::class, 'displayOrders'])->middleware('role:staff');
    Route::delete('/products/remove', [ProductsAPI::class, 'removeProduct'])->middleware('role:admin');
    Route::put('/products/update', [ProductsAPI::class, 'updateProductDetails'])->middleware('role:admin');
    Route::post('/products/unlist', [ProductsAPI::class, 'unlistProduct'])->middleware('role:admin');
    Route::post('/products/sell', [ProductsAPI::class, 'sellProduct'])->middleware('role:admin');

    // Reviews API Routes (creation/moderation require a token)
    Route::post('/reviews/create', [ProductsAPI::class, 'createReview']);
    Route::get('/reviews/mine', [ProductsAPI::class, 'myReviews']);
    // Rule 45 / REQ-MANAGE_REV-01: only admins and super admins delete reviews
    // (the customer wall never offers a delete action).
    Route::delete('/reviews/delete', [ProductsAPI::class, 'deleteReview'])->middleware('role:admin');
    Route::post('/reviews/moderate', [ProductsAPI::class, 'moderateReview'])->middleware('role:admin');
    Route::put('/reviews/update', [ProductsAPI::class, 'updateReview']);

    // Settings API Routes
    // DOMAIN 29 - customers read and write their OWN preference columns
    // through these two routes; the controller still restricts system-wide
    // keys to super admins (rule 40) and gates sensitive contacts with OTP.
    Route::get('/settings/display', [UserAPI::class, 'displaySettings']);
    Route::put('/settings/update', [UserAPI::class, 'updateSettings']);

    // Wishlist API Routes
    Route::post('/wishlist/add', [UserAPI::class, 'addWishlistItem']);
    Route::post('/wishlist/to_order', [UserAPI::class, 'addWishlistToOrder']);
    Route::match(['get', 'post'], '/wishlist/display', [UserAPI::class, 'displayWishlist']);
    Route::match(['delete', 'post'], '/wishlist/remove', [UserAPI::class, 'removeWishlistItem']);
    Route::put('/wishlist/update', [UserAPI::class, 'updateWishlistItem']);

    // Duty Shift API Routes (REQ-SS-01 / REQ-SS-02 / REQ-SS-03)
    Route::get('/shifts', [SystemAPI::class, 'displayShifts'])->middleware('role:staff');
    Route::post('/shifts', [SystemAPI::class, 'createShift'])->middleware('role:admin');
    // FLOW-EMP_SCHED-04: any signed-in employee may reach the block so they can
    // log their OWN "unavailable" exception on it; SystemAPI::updateShift keeps
    // every other field admin/super-admin only (rule 38).
    Route::put('/shifts/{shiftId}', [SystemAPI::class, 'updateShift'])->middleware('role:staff');
    Route::delete('/shifts/{shiftId}', [SystemAPI::class, 'cancelShift'])->middleware('role:admin');

    // Search History API Routes (empsearch & custsearch)
    Route::get('/search/history', [ProductsAPI::class, 'getSearchHistory']);
    Route::post('/search/history', [ProductsAPI::class, 'saveSearchHistory']);
    Route::delete('/search/history', [ProductsAPI::class, 'clearSearchHistory']);
});
