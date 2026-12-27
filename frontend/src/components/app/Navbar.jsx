import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, ChevronDown, LayoutDashboard, LogOut, Menu, Settings, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiGet } from '../../services/api';
import { useClickOutside } from '../../hooks/useApi';
import { cx } from '../ui';

export function Logo({ compact = false, light = false }) {
  return (
    <Link to="/" className="group inline-flex items-center gap-2.5 rounded-xl" aria-label="Smart Farmer — home">
      <span className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-[14px] bg-coffee text-cream-100 shadow-soft transition-transform duration-300 group-hover:-rotate-3">
        <svg viewBox="0 0 40 40" className="h-7 w-7" aria-hidden="true">
          <path d="M20 32V17" stroke="#F5EBDD" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M20 21c-5.8 0-9-3.2-9-8.2 5.2 0 9 2.6 9 8.2Z" fill="#E3CDB5" />
          <path d="M20 17c0-5 3.2-8 8.2-8 0 5-3.2 8-8.2 8Z" fill="#D2B493" />
          <path d="M13.5 32h13" stroke="#E3CDB5" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className={cx('font-display text-[17px] font-semibold tracking-tight', light ? 'text-cream-50' : 'text-coffee')}>Smart Farmer</span>
        {!compact && <span className={cx('mt-1 text-[9.5px] font-semibold uppercase tracking-[0.2em]', light ? 'text-cream-200/80' : 'text-ink-muted')}>Seed to Smart Selling</span>}
      </span>
    </Link>
  );
}

const NAV_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Features', to: '/#features' },
  { label: 'How It Works', to: '/#how-it-works' },
  { label: 'Market Intelligence', to: '/market' },
  { label: 'About', to: '/about' },
];

function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || 'F';
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [bellTick, setBellTick] = useState(0);
  const menuRef = useRef(null);
  useClickOutside(menuRef, () => setMenuOpen(false), menuOpen);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [location.pathname, location.hash, location.key]);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!user) {
      setUnread(0);
      return undefined;
    }
    let alive = true;
    apiGet('/notifications?sync=false&limit=1')
      .then((r) => {
        if (alive) setUnread(r?.unread_count || 0);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user, location.pathname, bellTick]);

  useEffect(() => {
    const onChange = () => setBellTick((t) => t + 1);
    window.addEventListener('sf:notifications:changed', onChange);
    return () => window.removeEventListener('sf:notifications:changed', onChange);
  }, []);

  const isActive = (to) => {
    if (to === '/') return location.pathname === '/' && !location.hash;
    if (to.startsWith('/#')) return location.pathname === '/' && location.hash === to.slice(1);
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  };

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    setMenuOpen(false);
    navigate('/', { replace: true });
  };

  return (
    <header className="sticky top-0 z-50">
      <div className="border-b border-coffee-100/80 bg-white/92 backdrop-blur-md supports-[backdrop-filter]:bg-white/80">
        <div className="container-page flex h-[72px] items-center justify-between gap-4">
          <Logo />

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className={cx(
                  'rounded-full px-3.5 py-2 text-[13.5px] font-medium transition-colors',
                  isActive(l.to) ? 'bg-cream-100 text-coffee' : 'text-ink-soft hover:bg-cream-50 hover:text-coffee',
                )}
                aria-current={isActive(l.to) ? 'page' : undefined}
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Link
                  to="/notifications"
                  className="relative rounded-full p-2.5 text-coffee-600 transition hover:bg-cream-100 hover:text-coffee"
                  aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
                  title="Notifications"
                >
                  <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
                  {unread > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-clay px-1 text-[9.5px] font-semibold leading-none text-white">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </Link>

                <Link to="/dashboard" className="hidden items-center gap-2 rounded-full bg-coffee px-4 py-2.5 text-[13px] font-medium text-cream-50 shadow-soft transition hover:bg-coffee-700 sm:inline-flex">
                  <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                  Dashboard
                </Link>

                <div className="relative hidden sm:block" ref={menuRef}>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    className="flex items-center gap-1.5 rounded-full border border-coffee-200 bg-white py-1 pl-1 pr-2 text-coffee transition hover:bg-cream-50"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    aria-label="Account menu"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-cream-sand text-[11px] font-semibold text-coffee">{initials(user.full_name)}</span>
                    <ChevronDown className={cx('h-3.5 w-3.5 text-ink-soft transition-transform', menuOpen && 'rotate-180')} aria-hidden="true" />
                  </button>
                  <AnimatePresence>
                    {menuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.97 }}
                        transition={{ duration: 0.15 }}
                        className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-coffee-200 bg-white p-1.5 shadow-lift"
                        role="menu"
                      >
                        <div className="border-b border-coffee-100 px-3 py-2.5">
                          <p className="truncate font-display text-sm font-semibold text-coffee">{user.full_name}</p>
                          <p className="truncate text-xs text-ink-soft">{user.email}</p>
                          {user.village && <p className="mt-0.5 truncate text-[11px] text-ink-muted">{[user.village, user.district, user.state].filter(Boolean).join(', ')}</p>}
                        </div>
                        <Link to="/dashboard" role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] text-coffee hover:bg-cream-50">
                          <LayoutDashboard className="h-4 w-4 text-coffee-500" aria-hidden="true" /> Dashboard
                        </Link>
                        <Link to="/profile" role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] text-coffee hover:bg-cream-50">
                          <Settings className="h-4 w-4 text-coffee-500" aria-hidden="true" /> Profile &amp; settings
                        </Link>
                        <Link to="/notifications" role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] text-coffee hover:bg-cream-50">
                          <Bell className="h-4 w-4 text-coffee-500" aria-hidden="true" /> Notifications
                          {unread > 0 && <span className="ml-auto rounded-full bg-clay-50 px-2 py-0.5 text-[10px] font-semibold text-clay-700">{unread} new</span>}
                        </Link>
                        <button type="button" role="menuitem" onClick={handleLogout} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] text-clay-700 hover:bg-clay-50">
                          <LogOut className="h-4 w-4" aria-hidden="true" /> Log out
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </>
            ) : (
              <>
                <Link to="/login" className="hidden rounded-full px-4 py-2.5 text-[13.5px] font-medium text-coffee transition hover:bg-cream-100 sm:inline-flex">
                  Log in
                </Link>
                <Link to="/register" className="hidden items-center rounded-full bg-coffee px-4 py-2.5 text-[13.5px] font-medium text-cream-50 shadow-soft transition hover:bg-coffee-700 sm:inline-flex">
                  Create account
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="inline-flex items-center justify-center rounded-full border border-coffee-200 bg-white p-2.5 text-coffee transition hover:bg-cream-50 lg:hidden"
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X className="h-[18px] w-[18px]" aria-hidden="true" /> : <Menu className="h-[18px] w-[18px]" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              className="fixed inset-0 top-[72px] z-40 bg-coffee-900/35 backdrop-blur-[2px] lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-x-0 top-[72px] z-50 max-h-[calc(100vh-72px)] overflow-y-auto border-b border-coffee-200 bg-white px-5 pb-6 pt-4 shadow-lift lg:hidden"
            >
              <nav className="flex flex-col" aria-label="Mobile">
                {NAV_LINKS.map((l) => (
                  <Link
                    key={l.to}
                    to={l.to}
                    className={cx(
                      'flex items-center justify-between rounded-2xl px-4 py-3 text-[15px] font-medium transition',
                      isActive(l.to) ? 'bg-cream-100 text-coffee' : 'text-ink hover:bg-cream-50',
                    )}
                  >
                    {l.label}
                    <span className="text-ink-muted" aria-hidden="true">→</span>
                  </Link>
                ))}
              </nav>

              <div className="mt-4 border-t border-coffee-100 pt-4">
                {user ? (
                  <>
                    <div className="mb-3 flex items-center gap-3 rounded-2xl bg-cream-50 p-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cream-sand text-xs font-semibold text-coffee">{initials(user.full_name)}</span>
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-semibold text-coffee">{user.full_name}</p>
                        <p className="truncate text-xs text-ink-soft">{user.email}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Link to="/dashboard" className="inline-flex items-center justify-center gap-2 rounded-full bg-coffee px-4 py-3 text-sm font-medium text-cream-50">
                        <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> Dashboard
                      </Link>
                      <Link to="/profile" className="inline-flex items-center justify-center gap-2 rounded-full border border-coffee-200 px-4 py-3 text-sm font-medium text-coffee">
                        <Settings className="h-4 w-4" aria-hidden="true" /> Profile
                      </Link>
                    </div>
                    <button type="button" onClick={handleLogout} className="mt-2 flex w-full items-center justify-center gap-2 rounded-full border border-clay/25 bg-clay-50 px-4 py-3 text-sm font-medium text-clay-700">
                      <LogOut className="h-4 w-4" aria-hidden="true" /> Log out
                    </button>
                  </>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Link to="/login" className="inline-flex items-center justify-center rounded-full border border-coffee-200 px-4 py-3 text-sm font-medium text-coffee">
                      Log in
                    </Link>
                    <Link to="/register" className="inline-flex items-center justify-center rounded-full bg-coffee px-4 py-3 text-sm font-medium text-cream-50">
                      Create account
                    </Link>
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  );
}
