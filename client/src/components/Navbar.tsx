import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  UtensilsCrossed,
  Wallet,
  ShoppingBag,
  ClipboardList,
  LogOut,
  LayoutDashboard,
  Package,
  LogIn,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { formatINR } from '../lib/api';

export function Navbar() {
  const { user, logout } = useAuth();
  const { totalCount, setIsOpen } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isActive = (path: string) =>
    location.pathname === path
      ? 'bg-amber-50 text-amber-700 font-semibold'
      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100';

  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link
            to={user?.role === 'ADMIN' ? '/admin' : '/'}
            className="flex items-center gap-2.5 text-slate-900 font-bold text-lg tracking-tight"
          >
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-sm">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <span>SpiceBox</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {user?.role === 'ADMIN' ? (
              <>
                <Link
                  to="/admin"
                  className={`px-3 py-2 rounded-lg text-sm flex items-center gap-2 transition ${isActive('/admin')}`}
                >
                  <LayoutDashboard className="w-4 h-4" />
                  Overview
                </Link>
                <Link
                  to="/admin/orders"
                  className={`px-3 py-2 rounded-lg text-sm flex items-center gap-2 transition ${isActive('/admin/orders')}`}
                >
                  <ClipboardList className="w-4 h-4" />
                  Live Orders
                </Link>
                <Link
                  to="/admin/menu"
                  className={`px-3 py-2 rounded-lg text-sm flex items-center gap-2 transition ${isActive('/admin/menu')}`}
                >
                  <Package className="w-4 h-4" />
                  Menu & Inventory
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/"
                  className={`px-3 py-2 rounded-lg text-sm flex items-center gap-2 transition ${isActive('/')}`}
                >
                  <UtensilsCrossed className="w-4 h-4" />
                  Menu
                </Link>
                {user && (
                  <>
                    <Link
                      to="/orders"
                      className={`px-3 py-2 rounded-lg text-sm flex items-center gap-2 transition ${isActive('/orders')}`}
                    >
                      <ClipboardList className="w-4 h-4" />
                      My Orders
                    </Link>
                    <Link
                      to="/wallet"
                      className={`px-3 py-2 rounded-lg text-sm flex items-center gap-2 transition ${isActive('/wallet')}`}
                    >
                      <Wallet className="w-4 h-4" />
                      Wallet
                    </Link>
                  </>
                )}
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              {user.role === 'CUSTOMER' && (
                <>
                  <Link
                    to="/wallet"
                    className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold hover:bg-emerald-100 transition"
                    title="Live Wallet Balance"
                  >
                    <Wallet className="w-4 h-4 text-emerald-600" />
                    <span>{formatINR(user.walletBalance)}</span>
                  </Link>

                  <button
                    onClick={() => setIsOpen(true)}
                    className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 transition"
                    aria-label="Open cart"
                  >
                    <ShoppingBag className="w-5 h-5" />
                    {totalCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-amber-500 text-white text-xs font-bold flex items-center justify-center">
                        {totalCount}
                      </span>
                    )}
                  </button>
                </>
              )}

              <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200">
                <div className="text-right">
                  <p className="text-xs font-semibold text-slate-900 leading-tight">{user.name}</p>
                  <p className="text-[11px] text-slate-500 leading-tight">{user.role}</p>
                </div>
                <button
                  onClick={handleLogout}
                  className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
                  title="Logout"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <Link
              to="/login"
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold transition"
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
