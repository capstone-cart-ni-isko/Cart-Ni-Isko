/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.js'
import { useTheme } from '../../context/ThemeContext.jsx'
import Avatar from '../ui/Avatar.jsx'
import ConfirmModal from '../ui/ConfirmModal.jsx'
import {
  CloseIcon,
  HeartIcon,
  LogOutIcon,
  MoonIcon,
  PackageIcon,
  SettingsIcon,
  SunIcon,
  UserIcon,
} from '../ui/Icons.jsx'

/* The panel sits above the overlay, which sits above the page, and slides with
   a plain translateX transform so it is off-screen whenever it is closed. */
const PANEL =
  'fixed inset-y-0 right-0 z-[130000] w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-l border-slate-200 p-4 safe-top safe-bottom flex flex-col gap-2 overflow-y-auto transition-transform duration-300 ease-out'
const OVERLAY = 'fixed inset-0 z-[120000] bg-black/40 transition-opacity duration-300'

const MenuContext = createContext(null)

/**
 * Owns `isMenuOpen` for the whole layout, one level above the ribbon, so the
 * ribbon only ever raises a flag and never unmounts or re-renders to show the
 * drawer. Pages that render their own <BottomNav/> (checkout, account) stay
 * wired up through `useMenu()` without passing anything by hand.
 */
export function MenuProvider({ children }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const open = useCallback(() => setIsMenuOpen(true), [])
  const close = useCallback(() => setIsMenuOpen(false), [])
  const value = useMemo(() => ({ isMenuOpen, open, close }), [isMenuOpen, open, close])

  return <MenuContext.Provider value={value}>{children}</MenuContext.Provider>
}

export function useMenu() {
  return useContext(MenuContext) || { isMenuOpen: false, open: () => {}, close: () => {} }
}

/**
 * Right-hand menu drawer, always mounted and moved out of view with
 * `translateX` so opening and closing both animate.
 *
 * The guest menu omits Logout; signed-in customers see it after Settings.
 */
function MenuSidebar() {
  const navigate = useNavigate()
  const { currentUser, logout } = useAuth()
  const { dark, toggle: toggleTheme } = useTheme()
  const { isMenuOpen, close } = useMenu()
  // FLOW-CUST_LOGOUT-01: the confirmation only appears after the icon is hit.
  const [confirmLogout, setConfirmLogout] = useState(false)

  // Escape closes the drawer.
  useEffect(() => {
    if (!isMenuOpen) return undefined
    const onKey = (e) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isMenuOpen, close])

  // Guests are sent to sign-in; the ribbon's own guard stays the source of truth.
  const go = (to) => {
    close()
    if (!currentUser) navigate('/signin')
    else navigate(to)
  }

  const handleLogout = async () => {
    close()
    await logout()
    // `replace` so Back on the login screen can never re-enter an
    // authenticated page; its own Back button goes to the homepage.
    navigate('/signin', { replace: true })
  }

  // FLOW-CUST_LOGOUT-01: the drawer is stacked above every dialog, so it
  // steps out of the way first and the confirmation takes the screen.
  const askLogout = () => {
    close()
    setConfirmLogout(true)
  }

  const items = [
    {
      key: 'profile',
      label: 'Profile',
      icon: currentUser ? (
        <Avatar
          name={currentUser.fullName}
          src={currentUser.cust_photo || currentUser.avatarImage}
          size={24}
          userId={currentUser.cust_id}
          className="w-6 h-6 rounded-full"
        />
      ) : (
        <UserIcon />
      ),
      onClick: () => go('/profile'),
    },
    {
      key: 'theme',
      // Light theme -> offer Dark Mode; dark theme -> offer Light Mode.
      label: dark ? 'Light Mode' : 'Dark Mode',
      icon: dark ? <SunIcon /> : <MoonIcon />,
      onClick: () => {
        toggleTheme()
        close()
      },
    },
    { key: 'orders', label: 'Orders', icon: <PackageIcon />, onClick: () => go('/orders') },
    { key: 'wishlist', label: 'Wishlist', icon: <HeartIcon />, onClick: () => go('/wishlist') },
    { key: 'settings', label: 'Settings', icon: <SettingsIcon />, onClick: () => go('/settings') },
    ...(currentUser
      ? [{ key: 'logout', label: 'Logout', icon: <LogOutIcon className="w-5 h-5 text-red-500" />, onClick: askLogout }]
      : []),
  ]

  // Portalled to <body> so no page wrapper's stacking context can put the
  // header above the drawer.
  return createPortal(
    <>
      <button
        type="button"
        aria-label="Close menu"
        tabIndex={isMenuOpen ? 0 : -1}
        onClick={close}
        className={`${OVERLAY} cursor-pointer ${isMenuOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        aria-hidden={!isMenuOpen}
        className={`${PANEL} ${isMenuOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-semibold text-gray-900 dark:text-[var(--ink)] uppercase tracking-wider">Menu</span>
          <button
            type="button"
            onClick={close}
            aria-label="Close menu"
            className="w-8 h-8 rounded-lg bg-gray-50 dark:bg-[var(--surface-3)] text-gray-500 dark:text-[var(--muted)] flex items-center justify-center cursor-pointer hover:bg-gray-100 dark:hover:bg-[var(--surface-4)] transition-colors"
          >
            <CloseIcon />
          </button>
        </div>

        {items.map(({ key, label, icon, onClick }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            className="flex items-center gap-3 w-full px-3 py-3 rounded-lg bg-gray-50 dark:bg-[var(--surface-3)] border border-gray-100 dark:border-[var(--line)] text-sm font-semibold text-gray-700 dark:text-[var(--ink-2)] hover:bg-gray-100 dark:hover:bg-[var(--surface-4)] transition-colors text-left cursor-pointer"
          >
            <span className="w-6 h-6 rounded-full overflow-hidden flex items-center justify-center shrink-0">
              {icon}
            </span>
            <span className="truncate flex-1">{label}</span>
          </button>
        ))}
      </aside>

      {/* FLOW-CUST_LOGOUT-01/02/03: "Yes" signs out, "Cancel" keeps the session */}
      <ConfirmModal
        isOpen={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={handleLogout}
        title="Log out?"
        message="Are you sure you want to log out of your Tindahan ni Isko account?"
        confirmText="Yes"
        cancelText="Cancel"
        isDestructive
      />
    </>,
    document.body
  )
}

export default MenuSidebar
