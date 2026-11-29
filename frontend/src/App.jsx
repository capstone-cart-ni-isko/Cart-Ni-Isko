import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate, useNavigate, Outlet } from 'react-router-dom'
import { ToastProvider } from './context/ToastContext.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { useAuth } from './hooks/useAuth.js'
import LoginPromptModal from './components/ui/LoginPromptModal.jsx'
import GlobalApiLoader from './components/ui/GlobalApiLoader.jsx'
import { ApiErrorBoundary } from './components/ui/ApiErrorBoundary.jsx'
import { CartProvider } from './context/CartContext.jsx'
import { WishlistProvider } from './context/WishlistContext.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'

import { AdminProvider } from './context/AdminContext.jsx'
import RealtimeBridge from './components/realtime/RealtimeBridge.jsx'

import PwaInstallPrompt from './components/ui/PwaInstallPrompt.jsx'
const SignUp = lazy(() => import('./routes/SignUp.jsx'))
import SignIn from './routes/SignIn.jsx'
const VerifyOtp = lazy(() => import('./routes/VerifyOtp.jsx'))
const ForgotPassword = lazy(() => import('./routes/ForgotPassword.jsx'))
const ResetPassword = lazy(() => import('./routes/ResetPassword.jsx'))
import Home from './routes/Home.jsx'
import Shop from './routes/Shop.jsx'
import Search from './routes/Search.jsx'
import ProductDetail from './routes/ProductDetail.jsx'
import Wishlist from './routes/Wishlist.jsx'
import Cart from './routes/Cart.jsx'
import Orders from './routes/Orders.jsx'
import OrderDetail from './routes/OrderDetail.jsx'
import Profile from './routes/Profile.jsx'
import Settings from './routes/Settings.jsx'
const AccountInfo = lazy(() => import('./routes/AccountInfo.jsx'))
const ChangePassword = lazy(() => import('./routes/ChangePassword.jsx'))
const MyAddress = lazy(() => import('./routes/MyAddress.jsx'))
import Notifications from './routes/Notifications.jsx'
const NotificationPreferences = lazy(() => import('./routes/NotificationPreferences.jsx'))
const BackupContacts = lazy(() => import('./routes/BackupContacts.jsx'))
const AboutSettings = lazy(() => import('./routes/AboutSettings.jsx'))
const AboutUs = lazy(() => import('./routes/AboutUs.jsx'))
const HelpCenter = lazy(() => import('./routes/HelpCenter.jsx'))
const TermsPrivacy = lazy(() => import('./routes/TermsPrivacy.jsx'))
const CheckoutPlaceholder = lazy(() => import('./routes/CheckoutPlaceholder.jsx'))
const Appointments = lazy(() => import('./routes/Appointments.jsx'))
const BookAppointment = lazy(() => import('./routes/BookAppointment.jsx'))

// Admin Screen Routes
import AdminLogin from './routes/admin/AdminLogin.jsx'
import RequireAdmin from './components/admin/RequireAdmin.jsx'
import RequireRole from './components/admin/RequireRole.jsx'
const AdminDashboard = lazy(() => import('./routes/admin/AdminDashboard.jsx'))
const AdminPos = lazy(() => import('./routes/admin/AdminPos.jsx'))
const AdminOrders = lazy(() => import('./routes/admin/AdminOrders.jsx'))
const AdminInventory = lazy(() => import('./routes/admin/AdminInventory.jsx'))
const AdminProductDetail = lazy(() => import('./routes/admin/AdminProductDetail.jsx'))
const AdminPickup = lazy(() => import('./routes/admin/AdminPickup.jsx'))
const AdminDelivery = lazy(() => import('./routes/admin/AdminDelivery.jsx'))
const AdminAnalytics = lazy(() => import('./routes/admin/AdminAnalytics.jsx'))
const AnalyticsCategories = lazy(() => import('./routes/admin/AnalyticsCategories.jsx'))
const AnalyticsCategory = lazy(() => import('./routes/admin/AnalyticsCategory.jsx'))
const AnalyticsProducts = lazy(() => import('./routes/admin/AnalyticsProducts.jsx'))
const AdminStoreCustomization = lazy(() => import('./routes/admin/AdminStoreCustomization.jsx'))
const AdminSchedule = lazy(() => import('./routes/admin/AdminSchedule.jsx'))
const AdminReviews = lazy(() => import('./routes/admin/AdminReviews.jsx'))
const AdminUsers = lazy(() => import('./routes/admin/AdminUsers.jsx'))
const AdminEnroll = lazy(() => import('./routes/admin/AdminEnroll.jsx'))
const AdminAppointments = lazy(() => import('./routes/admin/AdminAppointments.jsx'))
const AdminAccount = lazy(() => import('./routes/admin/AdminAccount.jsx'))
const AdminSettings = lazy(() => import('./routes/admin/AdminSettings.jsx'))
const AdminSearch = lazy(() => import('./routes/admin/AdminSearch.jsx'))
const AdminQr = lazy(() => import('./routes/admin/AdminQr.jsx'))
const AdminNotifications = lazy(() => import('./routes/admin/AdminNotifications.jsx'))
const SetupWizard = lazy(() => import('./routes/admin/SetupWizard.jsx'))
import ScrollToTop from './components/layout/ScrollToTop.jsx'
import { useAdmin } from './hooks/useAdmin.js'
import { empHomePath } from './components/admin/schema.js'
import { latestSessionKind } from './services/session.js'

/**
 * Guards every customer account route. A guest who lands here (deep link or
 * protected link tapped while signed out) gets the sign-in prompt instead of
 * a hard redirect, so "back" still returns to the page they came from.
 */
function RouteFallback() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center" role="status" aria-label="Loading">
      <span className="w-8 h-8 rounded-full border-4 border-orange-200 border-t-[var(--color-brand-orange)] animate-spin" />
    </div>
  )
}

function RequireAuth() {
  const { currentUser } = useAuth()
  const navigate = useNavigate()
  if (!currentUser) {
    // Not navigate(-1): after an external redirect (e.g. PayMongo) the previous
    // history entry is another site, so closing the prompt must stay in-app.
    return <LoginPromptModal isOpen onClose={() => navigate('/home', { replace: true })} />
  }
  return <Outlet />
}

/**
 * FLOW-EMP_HOME-06 - "/" of the employee portal. Each employee is taken to
 * THEIR home page: the Dashboard for admins and super admins, Orders for
 * staff, who may never be shown the Dashboard (REQ-EMP_HOME-01).
 */
function AdminEntryRoute() {
  const { currentAdminUser } = useAdmin()
  return <Navigate to={empHomePath(currentAdminUser)} replace />
}

/** Keep staff sessions in the employee portal; customer visitors land at Home. */
function EntryRoute() {
  const { currentAdminUser } = useAdmin()

  if (currentAdminUser && latestSessionKind() !== 'customer') {
    return <Navigate to="/admin" replace />
  }

  return <Navigate to="/home" replace />
}

function App() {
  // 100vw includes the scrollbar gutter, so full-bleed sections shift a few
  // pixels left on desktop. clientWidth is the real paintable viewport width;
  // exposing it as a variable keeps those sections flush without hiding the
  // scrollbar or hard-coding one browser's scrollbar size.
  useEffect(() => {
    const syncViewportWidth = () => {
      document.documentElement.style.setProperty(
        '--app-client-width',
        `${document.documentElement.clientWidth}px`,
      )
    }
    syncViewportWidth()
    window.addEventListener('resize', syncViewportWidth)
    return () => window.removeEventListener('resize', syncViewportWidth)
  }, [])

  return (
    <ToastProvider>
      <ThemeProvider>
        <AuthProvider>
        <AdminProvider>
          <CartProvider>
            <WishlistProvider>
              <ScrollToTop />
              <GlobalApiLoader />
              <RealtimeBridge />
              <PwaInstallPrompt />
              <ApiErrorBoundary>
                {/* Route-level code splitting: the admin portal and the less
                    visited customer pages load on demand, which keeps the first
                    download small (the main bundle had grown past 2 MB). */}
                <Suspense fallback={<RouteFallback />}>
                <Routes>
                {/* ── Customer Routes ── */}
                <Route path="/" element={<EntryRoute />} />
                <Route path="/home" element={<Home />} />
                <Route path="/welcome" element={<Navigate to="/home" replace />} />
                <Route path="/signup/*" element={<SignUp />} />
                <Route path="/signin" element={<SignIn />} />
                {/* Alias kept for the new-schema spec ("redirects to /login") */}
                <Route path="/login" element={<SignIn />} />
                <Route path="/verify-otp" element={<VerifyOtp />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/shop" element={<Shop />} />
                <Route path="/search" element={<Search />} />
                <Route path="/product/:id" element={<ProductDetail />} />
                <Route path="/about" element={<AboutUs />} />
                <Route path="/help" element={<HelpCenter />} />
                <Route path="/terms" element={<TermsPrivacy />} />
                {/* New-schema catalog URL: /catalog/[prod_categ]/[prod_tag] */}
                <Route path="/catalog/:categ/:tag" element={<ProductDetail />} />

                {/* Alias for the bag (ribbon destination is /bag; /cart kept) */}
                <Route path="/bag" element={<Cart />} />

                {/* ── Signed-in account routes ── */}
                <Route element={<RequireAuth />}>
                  <Route path="/wishlist" element={<Wishlist />} />
                  <Route path="/cart" element={<Cart />} />
                  <Route path="/checkout" element={<CheckoutPlaceholder />} />
                  <Route path="/orders" element={<Orders />} />
                  <Route path="/orders/:id" element={<OrderDetail />} />
                  <Route path="/appointments" element={<Appointments />} />
                  <Route path="/book" element={<BookAppointment />} />
                  <Route path="/profile" element={<Profile />} />
                  <Route path="/account" element={<AccountInfo />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="/settings/change-password" element={<ChangePassword />} />
                  <Route path="/settings/address" element={<MyAddress />} />
                  <Route path="/settings/notifications" element={<NotificationPreferences />} />
                <Route path="/settings/backup" element={<BackupContacts />} />
                <Route path="/settings/about" element={<AboutSettings />} />
                  <Route path="/address" element={<MyAddress />} />
                  <Route path="/notifications" element={<Notifications />} />
                </Route>

                {/* ── Admin & Staff Routes ── */}
                <Route path="/admin/login" element={<AdminLogin />} />
                {/* DOMAIN 1 - FLOW-SETUP-05: the first-run wizard. Public
                    because an empty roster has no account to sign in with
                    yet, and under /admin/* because it configures the employee
                    portal (rule 71). */}
                <Route path="/admin/setup" element={<SetupWizard />} />
                <Route element={<RequireAdmin />}>
                  <Route path="/admin" element={<AdminEntryRoute />} />
                  {/* REQ-EMP_HOME-01 — the Dashboard must never show to a
                      'staff' employee, so the screen itself carries the role
                      guard rather than only its sidebar entry. */}
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN']} />}>
                    <Route path="/admin/dashboard" element={<AdminDashboard />} />
                  </Route>
                  <Route path="/admin/orders" element={<AdminOrders />} />
                  {/* REQ-EMP_HOME-01 keeps "Products" in a staff employee's
                      sidebar (only Dashboard, Walk-in, Reviews and Sales are
                      hidden), so staff may open the inventory READ-ONLY: the
                      pages hide every management control for them, and the
                      backend refuses staff on every /products write
                      (role:admin, rule 41 / REQ-MANAGE_INV-01). */}
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN', 'STAFF']} />}>
                    <Route path="/admin/inventory" element={<AdminInventory />} />
                    {/* FLOW-MANAGE_INV-05: one product's detail page (variations,
                        prices, stock levels, metrics and its sales history). */}
                    <Route path="/admin/inventory/:prodId" element={<AdminProductDetail />} />
                  </Route>
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN']} />}>
                    {/* FLOW-ADD_PROD-01 names the "/admin/add-product" page; it
                        opens the same create form the inventory page hosts.
                        Adding products stays admin-only (REQ-ADD_PROD-01). */}
                    <Route path="/admin/add-product" element={<AdminInventory />} />
                  </Route>
                  {/* /admin/fulfillment → redirect to the new Pickup module */}
                  <Route path="/admin/fulfillment" element={<Navigate to="/admin/pickup" replace />} />
                  <Route path="/admin/pickup" element={<AdminPickup />} />
                  <Route path="/admin/delivery" element={<AdminDelivery />} />
                  {/* REQ-EMP_HOME-01 — same reasoning as the Dashboard above:
                      "Sales" is never rendered for a 'staff' employee, so the
                      screen behind it carries the guard too rather than only
                      the sidebar entry. */}
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN']} />}>
                    <Route path="/admin/analytics" element={<AdminAnalytics />} />
                    <Route path="/admin/analytics/categories" element={<AnalyticsCategories />} />
                    <Route path="/admin/analytics/categories/:category" element={<AnalyticsCategory />} />
                    <Route path="/admin/analytics/products" element={<AnalyticsProducts />} />
                  </Route>
                  {/* Rule 40 / FLOW-EMP_SET-06 — store-wide customization is
                      store-management territory: both Admin and Super Admin
                      accounts may edit it, and the API accepts either. */}
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN']} />}>
                    <Route path="/admin/customization" element={<AdminStoreCustomization />} />
                  </Route>
                  {/* FLOW-EMP_SCHED-01 — admins and super admins preschedule from
                      `/admin/schedules`; the singular spelling stays as an
                      alias so existing deep links still land. The screen
                      itself keeps a staff-accessible "my availability" half
                      (FLOW-EMP_SCHED-04), so it is not role-gated here. */}
                  <Route path="/admin/schedules" element={<AdminSchedule />} />
                  <Route path="/admin/schedule" element={<AdminSchedule />} />
                  <Route path="/admin/appointments" element={<AdminAppointments />} />
                  {/* REQ-EMP_HOME-01 — the Reviews entry never renders for a
                      'staff' employee, so the screen behind it is guarded the
                      same way the Dashboard is. */}
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN']} />}>
                    <Route path="/admin/reviews" element={<AdminReviews />} />
                  </Route>
                  {/* REQ-EMP_LIST-01 / REQ-EMP_LIST-05 — the employee directory
                      is a store-management screen: Admin and Super Admin
                      accounts may open it. The API still keeps Super Admin
                      accounts themselves out of an Admin's reach (only a
                      Super Admin may manage a Super Admin). */}
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN']} />}>
                    <Route path="/admin/users" element={<AdminUsers />} />
                    {/* The staff directory link the sidebar and the enrollment
                        confirmation both point at. */}
                    <Route path="/admin/staff" element={<AdminUsers />} />
                  </Route>
                  <Route path="/admin/account" element={<AdminAccount />} />
                  <Route path="/admin/profile" element={<AdminAccount />} />

                  {/* DOMAIN 3 - FLOW-EMP_HOME-07 / FLOW-EMP_HOME-08: the
                      notification tab is reachable from the ribbon by every
                      employee (staff included). The "QR" scanner is NOT:
                      staff employees have no QR capability anywhere in the
                      portal - the ribbon icon is hidden (AdminTopBar), the page
                      guard inside AdminQr redirects them, and this route is
                      wrapped in the same role guard the other admin-only
                      surfaces use (rule 33/41, REQ-EMP_HOME-01), so typing the
                      URL is not a way around it either. */}
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN']} />}>
                    <Route path="/admin/qr" element={<AdminQr />} />
                  </Route>
                  <Route path="/admin/notifications" element={<AdminNotifications />} />
                  <Route path="/admin/search" element={<AdminSearch />} />

                  {/* DOMAIN 15 - FLOW-EMP_SET-01: every employee opens the
                      settings screen through the ribbon's "settings" icon.
                      The store-wide half inside it stays super-admin only,
                      which SettingsAPI enforces for every system key (rule 40). */}
                  <Route path="/admin/settings" element={<AdminSettings />} />
                  {/* DOMAIN 32 - FLOW-ACCESS_LOG-07 / REQ-ACCESS_LOG-02:
                      the merged access log is super admin only, both at the
                      API (role:super_admin) and here, so typing the URL never
                      reaches what the sidebar does not offer. */}
                  <Route element={<RequireRole roles={['SUPER_ADMIN']} />}>
                    <Route path="/admin/settings/logs" element={<AdminSettings />} />
                  </Route>

                  {/* POS / walk-in orders are run by every employee: staff were
                      given full register access by the store owner (this
                      overrides rule 44 / FLOW-WALKIN-01; the /pos/* API is
                      role:staff to match). FLOW-EMP_HOME-05 lists "Walk-in
                      Orders" as its own sidebar entry: it is the same register
                      screen under the spec's URL. Without this route the link
                      fell through the "*" rule and dropped the employee into
                      the CUSTOMER portal. */}
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN', 'STAFF']} />}>
                    <Route path="/admin/pos" element={<AdminPos />} />
                    <Route path="/admin/walkin" element={<AdminPos />} />
                  </Route>

                  {/* DOMAIN 6 / REQ-EMP_ENROLL-01: enrollment is a
                      store-management screen. Admin and Super Admin accounts
                      may enroll staff; only a Super Admin may create another
                      Super Admin (enforced again by the API). */}
                  <Route element={<RequireRole roles={['ADMIN', 'SUPER_ADMIN']} />}>
                    <Route path="/admin/enroll" element={<AdminEnroll />} />
                  </Route>
                </Route>

                {/* An unknown path must never cross the portal line (rule 71):
                    /admin/anything stays inside the employee portal (and its
                    own guard), everything else is the storefront's 404. */}
                <Route
                  path="/admin/*"
                  element={<Navigate to="/admin" replace />}
                />
                <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
                </Suspense>
              </ApiErrorBoundary>
            </WishlistProvider>
          </CartProvider>
        </AdminProvider>
        </AuthProvider>
      </ThemeProvider>
    </ToastProvider>
  )
}

export default App
